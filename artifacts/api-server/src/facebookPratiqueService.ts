import crypto from "node:crypto";
import type { Request } from "express";
import { and, desc, eq } from "drizzle-orm";
import { facebookConnectedPages, type FacebookConnectedPage } from "@workspace/db";
import { db } from "./db";
import { decryptSensitiveData, encryptSensitiveData } from "./encryptionService";
import { getSessionSecret } from "./securityConfig";

type StoredEncryptedToken = Awaited<ReturnType<typeof encryptSensitiveData>>;

const GRAPH_API_VERSION = "v21.0";
const GRAPH_API_BASE = `https://graph.facebook.com/${GRAPH_API_VERSION}`;
const FACEBOOK_OAUTH_DIALOG_URL = `https://www.facebook.com/${GRAPH_API_VERSION}/dialog/oauth`;
const FACEBOOK_OAUTH_SCOPES = ["pages_show_list", "pages_read_engagement"];
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
const POSTS_CACHE_TTL_MS = 10 * 60 * 1000;
const FETCH_TIMEOUT_MS = 8_000;
const MAX_POSTS_PER_PAGE = 25;

export type FacebookPracticalItem = {
  id: string;
  title: string;
  description: string;
  sourceName: string;
  sourceUrl: string;
  publishedAt: string | null;
};

export type PublicFacebookPageSummary = {
  id: string;
  pageId: string;
  pageName: string;
  pageUrl: string | null;
  category: string | null;
  isActive: boolean;
  connectedByUserId: string | null;
  lastSyncedAt: string | null;
  lastSyncError: string | null;
  createdAt: string;
};

export type FacebookOAuthConfigStatus = {
  configured: boolean;
  appIdFormatValid: boolean;
  callbackUrl: string;
};

type SignedOAuthStatePayload = {
  userId: string;
  returnTo: string;
  nonce: string;
  exp: number;
};

type CachedPagePosts = {
  items: FacebookPracticalItem[];
  expiresAt: number;
};

const pagePostsCache = new Map<string, CachedPagePosts>();

function isMissingTableError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const record = error as { code?: unknown; cause?: { code?: unknown } };
  return record.code === "42P01" || record.cause?.code === "42P01";
}

function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("fr-FR");
}

function getRawCredentials(): { clientId: string; clientSecret: string } {
  return {
    clientId: process.env.FACEBOOK_CLIENT_ID?.trim() || "",
    clientSecret: process.env.FACEBOOK_CLIENT_SECRET?.trim() || "",
  };
}

export function isValidMetaAppIdFormat(appId: string): boolean {
  return /^\d{5,32}$/.test(appId.trim());
}

export function sanitizeReturnTo(raw: unknown, fallback = "/burkina-pratique"): string {
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return fallback;
  }
  return trimmed.slice(0, 200);
}

export function resolveFacebookCallbackUrl(req: Request): string {
  const forwardedProto = req.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const protocol = forwardedProto || req.protocol || "https";
  const forwardedHost = req.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || req.get("host");
  if (host) {
    return `${protocol}://${host}/api/auth/facebook/callback`;
  }
  const configuredBase = process.env.BASE_URL?.trim().replace(/\/+$/, "");
  if (configuredBase) {
    return `${configuredBase}/api/auth/facebook/callback`;
  }
  return "/api/auth/facebook/callback";
}

export function getFacebookOAuthConfigStatus(req: Request): FacebookOAuthConfigStatus {
  const { clientId, clientSecret } = getRawCredentials();
  return {
    configured: Boolean(clientId && clientSecret),
    appIdFormatValid: clientId ? isValidMetaAppIdFormat(clientId) : false,
    callbackUrl: resolveFacebookCallbackUrl(req),
  };
}

function signStatePayload(encodedPayload: string): string {
  return crypto
    .createHmac("sha256", getSessionSecret())
    .update(`facebook-oauth-state:${encodedPayload}`)
    .digest("base64url");
}

export function createFacebookOAuthState(userId: string, returnTo = "/burkina-pratique"): string {
  const payload: SignedOAuthStatePayload = {
    userId,
    returnTo: sanitizeReturnTo(returnTo),
    nonce: crypto.randomBytes(16).toString("hex"),
    exp: Date.now() + OAUTH_STATE_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = signStatePayload(encoded);
  return `${encoded}.${signature}`;
}

export function verifyFacebookOAuthState(state: string): SignedOAuthStatePayload | null {
  if (!state || typeof state !== "string") return null;
  const parts = state.split(".");
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const expectedSig = signStatePayload(encoded);
  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as Partial<SignedOAuthStatePayload>;
    if (
      typeof parsed.userId !== "string" ||
      !parsed.userId ||
      typeof parsed.exp !== "number" ||
      parsed.exp < Date.now()
    ) {
      return null;
    }
    return {
      userId: parsed.userId,
      returnTo: sanitizeReturnTo(parsed.returnTo),
      nonce: typeof parsed.nonce === "string" ? parsed.nonce : "",
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function buildFacebookAuthorizeUrl(callbackUrl: string, state: string): string {
  const { clientId } = getRawCredentials();
  if (!clientId || !isValidMetaAppIdFormat(clientId)) {
    throw new Error("FACEBOOK_CLIENT_ID est manquant ou n'a pas le format numérique attendu par Meta.");
  }

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: callbackUrl,
    state,
    response_type: "code",
    scope: FACEBOOK_OAUTH_SCOPES.join(","),
  });
  return `${FACEBOOK_OAUTH_DIALOG_URL}?${params.toString()}`;
}

async function fetchGraphJson<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": "BurkinaWatch/1.0 (facebook-page-sync)",
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });

  const body = (await response.json().catch(() => null)) as
    | (T & { error?: { message?: string; code?: number; type?: string } })
    | null;

  if (!response.ok || body?.error) {
    const metaMessage = body?.error?.message || `HTTP ${response.status}`;
    throw new Error(metaMessage);
  }

  if (!body) {
    throw new Error("Réponse vide de l'API Meta Graph.");
  }

  return body;
}

async function encryptToken(token: string): Promise<string> {
  const encrypted = await encryptSensitiveData(token);
  return JSON.stringify(encrypted);
}

async function decryptToken(encryptedJson: string): Promise<string> {
  const parsed = JSON.parse(encryptedJson) as StoredEncryptedToken;
  return decryptSensitiveData(parsed);
}

function toPublicPageSummary(page: FacebookConnectedPage): PublicFacebookPageSummary {
  return {
    id: page.id,
    pageId: page.pageId,
    pageName: page.pageName,
    pageUrl: page.pageUrl,
    category: page.category,
    isActive: page.isActive,
    connectedByUserId: page.connectedByUserId,
    lastSyncedAt: page.lastSyncedAt ? page.lastSyncedAt.toISOString() : null,
    lastSyncError: page.lastSyncError,
    createdAt: page.createdAt.toISOString(),
  };
}

export function clearFacebookPostsCache(pageId?: string): void {
  if (pageId) {
    pagePostsCache.delete(pageId);
  } else {
    pagePostsCache.clear();
  }
}

export async function listConnectedFacebookPages(): Promise<{
  pages: PublicFacebookPageSummary[];
  schemaAvailable: boolean;
}> {
  try {
    const rows = await db
      .select()
      .from(facebookConnectedPages)
      .where(eq(facebookConnectedPages.isActive, true))
      .orderBy(desc(facebookConnectedPages.updatedAt));
    return {
      pages: rows.map(toPublicPageSummary),
      schemaAvailable: true,
    };
  } catch (error) {
    if (isMissingTableError(error)) {
      return { pages: [], schemaAvailable: false };
    }
    throw error;
  }
}

export async function exchangeFacebookCodeAndSavePages(params: {
  code: string;
  callbackUrl: string;
  userId: string;
}): Promise<{ connectedPages: PublicFacebookPageSummary[] }> {
  const { clientId, clientSecret } = getRawCredentials();
  if (!clientId || !clientSecret) {
    throw new Error("Les identifiants Facebook (FACEBOOK_CLIENT_ID / FACEBOOK_CLIENT_SECRET) ne sont pas configurés.");
  }

  // 1. Exchange authorization code for short-lived user access token
  const tokenParams = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: params.callbackUrl,
    code: params.code,
  });
  const shortLived = await fetchGraphJson<{ access_token?: string }>(
    `${GRAPH_API_BASE}/oauth/access_token?${tokenParams.toString()}`,
  );
  if (!shortLived.access_token) {
    throw new Error("Meta n'a pas renvoyé de jeton d'accès utilisateur.");
  }

  // 2. Exchange for long-lived user token (best-effort fallback to short-lived if Meta rejects exchange)
  let userToken = shortLived.access_token;
  try {
    const longLivedParams = new URLSearchParams({
      grant_type: "fb_exchange_token",
      client_id: clientId,
      client_secret: clientSecret,
      fb_exchange_token: shortLived.access_token,
    });
    const longLived = await fetchGraphJson<{ access_token?: string }>(
      `${GRAPH_API_BASE}/oauth/access_token?${longLivedParams.toString()}`,
    );
    if (longLived.access_token) {
      userToken = longLived.access_token;
    }
  } catch (exchangeError) {
    console.warn(
      "[FACEBOOK OAUTH] Échec de l'échange en jeton longue durée, poursuite avec le jeton initial:",
      exchangeError instanceof Error ? exchangeError.message : "erreur inconnue",
    );
  }

  // 3. List Facebook Pages managed by the authenticated user
  const pagesParams = new URLSearchParams({
    fields: "id,name,category,link,access_token",
    limit: "50",
    access_token: userToken,
  });
  const metaUserParams = new URLSearchParams({
    fields: "id",
    access_token: userToken,
  });
  const metaUser = await fetchGraphJson<{ id?: string | number }>(
    `${GRAPH_API_BASE}/me?${metaUserParams.toString()}`,
  );
  const metaUserId = String(metaUser.id ?? "").trim();
  if (!/^\d{1,32}$/.test(metaUserId)) {
    throw new Error("Meta n'a pas renvoyé un identifiant utilisateur valide.");
  }

  const accountsResponse = await fetchGraphJson<{
    data?: Array<{
      id?: string;
      name?: string;
      category?: string;
      link?: string;
      access_token?: string;
    }>;
  }>(`${GRAPH_API_BASE}/me/accounts?${pagesParams.toString()}`);

  const discoveredPages = (accountsResponse.data || []).filter(
    (page): page is { id: string; name: string; category?: string; link?: string; access_token: string } =>
      Boolean(page?.id && page?.name && page?.access_token),
  );

  const savedPages: PublicFacebookPageSummary[] = [];
  const now = new Date();

  for (const page of discoveredPages) {
    const encryptedAccessToken = await encryptToken(page.access_token);
    const pageUrl = page.link?.trim() || `https://www.facebook.com/${page.id}`;

    const [upserted] = await db
      .insert(facebookConnectedPages)
      .values({
        pageId: page.id,
        pageName: page.name.trim(),
        pageUrl,
        category: page.category?.trim() || null,
        metaUserId,
        encryptedAccessToken,
        connectedByUserId: params.userId,
        isActive: true,
        lastSyncedAt: null,
        lastSyncError: null,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: facebookConnectedPages.pageId,
        set: {
          pageName: page.name.trim(),
          pageUrl,
          category: page.category?.trim() || null,
          metaUserId,
          encryptedAccessToken,
          connectedByUserId: params.userId,
          isActive: true,
          lastSyncError: null,
          updatedAt: now,
        },
      })
      .returning();

    if (upserted) {
      savedPages.push(toPublicPageSummary(upserted));
      clearFacebookPostsCache(page.id);
    }
  }

  return { connectedPages: savedPages };
}

export async function removeConnectedFacebookPagesForMetaUser(
  metaUserId: string,
): Promise<string[]> {
  const removed = await db
    .delete(facebookConnectedPages)
    .where(eq(facebookConnectedPages.metaUserId, metaUserId))
    .returning({ pageId: facebookConnectedPages.pageId });

  for (const page of removed) {
    clearFacebookPostsCache(page.pageId);
  }

  return removed.map((page) => page.pageId);
}

export async function disconnectFacebookPage(params: {
  pageId: string;
  userId: string;
  userRole?: string;
}): Promise<{ deleted: boolean; forbidden?: boolean }> {
  const [existing] = await db
    .select()
    .from(facebookConnectedPages)
    .where(and(eq(facebookConnectedPages.pageId, params.pageId), eq(facebookConnectedPages.isActive, true)))
    .limit(1);

  if (!existing) {
    return { deleted: false };
  }

  const isPrivileged = params.userRole === "admin" || params.userRole === "moderator";
  if (!isPrivileged && existing.connectedByUserId && existing.connectedByUserId !== params.userId) {
    return { deleted: false, forbidden: true };
  }

  await db
    .delete(facebookConnectedPages)
    .where(eq(facebookConnectedPages.id, existing.id));

  clearFacebookPostsCache(existing.pageId);
  return { deleted: true };
}

function summarizePostTitle(rawText: string, pageName: string): string {
  const firstLine = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0);
  if (!firstLine) return `Publication de ${pageName}`;
  if (firstLine.length <= 92) return firstLine;
  return `${firstLine.slice(0, 89).trimEnd()}…`;
}

function summarizePostDescription(rawText: string): string {
  const compact = rawText.replace(/\s+/g, " ").trim();
  if (compact.length <= 420) return compact;
  return `${compact.slice(0, 417).trimEnd()}…`;
}

async function fetchPostsForPage(page: FacebookConnectedPage): Promise<FacebookPracticalItem[]> {
  const cached = pagePostsCache.get(page.pageId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.items;
  }

  const token = await decryptToken(page.encryptedAccessToken);
  const params = new URLSearchParams({
    fields: "id,message,story,created_time,permalink_url",
    limit: String(MAX_POSTS_PER_PAGE),
    access_token: token,
  });

  try {
    const response = await fetchGraphJson<{
      data?: Array<{
        id?: string;
        message?: string;
        story?: string;
        created_time?: string;
        permalink_url?: string;
      }>;
    }>(`${GRAPH_API_BASE}/${encodeURIComponent(page.pageId)}/posts?${params.toString()}`);

    const items: FacebookPracticalItem[] = (response.data || []).flatMap((post) => {
      const content = (post.message || post.story || "").trim();
      if (!post.id || !content) return [];

      return [{
        id: `fb-${page.pageId}-${post.id}`,
        title: summarizePostTitle(content, page.pageName),
        description: summarizePostDescription(content),
        sourceName: `Facebook · ${page.pageName}`,
        sourceUrl: post.permalink_url?.trim() || page.pageUrl || `https://www.facebook.com/${post.id}`,
        publishedAt: post.created_time || null,
      }];
    });

    pagePostsCache.set(page.pageId, {
      items,
      expiresAt: Date.now() + POSTS_CACHE_TTL_MS,
    });

    void db
      .update(facebookConnectedPages)
      .set({
        lastSyncedAt: new Date(),
        lastSyncError: null,
        updatedAt: new Date(),
      })
      .where(eq(facebookConnectedPages.id, page.id))
      .catch(() => undefined);

    return items;
  } catch (error) {
    const reason = error instanceof Error ? error.message.slice(0, 240) : "Synchronisation impossible";
    void db
      .update(facebookConnectedPages)
      .set({
        lastSyncError: reason,
        updatedAt: new Date(),
      })
      .where(eq(facebookConnectedPages.id, page.id))
      .catch(() => undefined);
    throw error;
  }
}

export async function fetchConnectedFacebookPagePosts(search = ""): Promise<{
  items: FacebookPracticalItem[];
  sources: Array<{ name: string; url: string; status: "ok" | "unavailable" }>;
}> {
  let pages: FacebookConnectedPage[] = [];
  try {
    pages = await db
      .select()
      .from(facebookConnectedPages)
      .where(eq(facebookConnectedPages.isActive, true))
      .orderBy(desc(facebookConnectedPages.updatedAt))
      .limit(10);
  } catch (error) {
    if (isMissingTableError(error)) {
      return { items: [], sources: [] };
    }
    throw error;
  }

  if (!pages.length) {
    return { items: [], sources: [] };
  }

  const results = await Promise.allSettled(pages.map((page) => fetchPostsForPage(page)));
  const allItems = results.flatMap((result) => (result.status === "fulfilled" ? result.value : []));

  const terms = normalizeSearchText(search)
    .split(/\s+/)
    .filter((term) => term.length > 1);
  const matches = (value: string) =>
    !terms.length || terms.every((term) => normalizeSearchText(value).includes(term));

  const filteredItems = allItems
    .filter((item) => matches([item.title, item.description, item.sourceName].join(" ")))
    .sort((a, b) => {
      const aTime = a.publishedAt ? new Date(a.publishedAt).getTime() : 0;
      const bTime = b.publishedAt ? new Date(b.publishedAt).getTime() : 0;
      return bTime - aTime;
    });

  return {
    items: filteredItems,
    sources: pages.map((page, index) => ({
      name: `Facebook · ${page.pageName}`,
      url: page.pageUrl || `https://www.facebook.com/${page.pageId}`,
      status: results[index]?.status === "fulfilled" ? "ok" : "unavailable",
    })),
  };
}
