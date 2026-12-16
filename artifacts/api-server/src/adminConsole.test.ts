import assert from "node:assert/strict";
import { once } from "node:events";
import http from "node:http";
import test from "node:test";
import express from "express";
import {
  canChangeUserRole,
  getConfiguredAdminEmails,
  isProtectedAdminEmail,
  resolveRoleForEmail,
} from "./adminConfig";
import { registerAdminRoutes } from "./routes/adminRoutes";
import { registerPracticalOfferRoutes } from "./routes/practicalOfferRoutes";
import { escapeCsvCell, serializeCsv } from "./adminCsv";

type MockUser = {
  id: string;
  email: string | null;
  role: string;
  isAnonymous: boolean;
  userPoints: number;
  userLevel: "sentinelle" | "vdp" | "fds";
};

function createTestAdminApp() {
  const usersMap = new Map<string, MockUser>([
    [
      "primary-admin",
      {
        id: "primary-admin",
        email: "Sotyssi@proton.me",
        role: "admin",
        isAnonymous: false,
        userPoints: 100,
        userLevel: "sentinelle",
      },
    ],
    [
      "unpromoted-primary-admin",
      {
        id: "unpromoted-primary-admin",
        email: "SOTYSSI@PROTON.ME",
        role: "user",
        isAnonymous: false,
        userPoints: 0,
        userLevel: "sentinelle",
      },
    ],
    [
      "regular-user",
      {
        id: "regular-user",
        email: "citoyen@example.bf",
        role: "user",
        isAnonymous: false,
        userPoints: 20,
        userLevel: "sentinelle",
      },
    ],
    [
      "moderator-user",
      {
        id: "moderator-user",
        email: "mod@example.bf",
        role: "moderateur",
        isAnonymous: false,
        userPoints: 50,
        userLevel: "sentinelle",
      },
    ],
  ]);

  const auditEntries: Array<Record<string, unknown>> = [];
  const comments: Array<Record<string, unknown>> = [];
  const signalementsMap = new Map<string, any>([
    [
      "sig-1",
      {
        id: "sig-1",
        titre: "Lampadaire en panne avenue Kwame Nkrumah",
        description: "Zone sombre la nuit",
        categorie: "infrastructure",
        statut: "en_attente",
        isSOS: false,
        userId: "regular-user",
      },
    ],
  ]);
  const offersMap = new Map<string, any>([
    [
      "offer-1",
      {
        id: "offer-1",
        title: "Livraison eau potable secteur 15",
        description: "Disponible 7j/7",
        category: "services",
        status: "PENDING",
      },
    ],
  ]);

  let currentActorId: string | null = null;
  let revokedCountForLastCall = 0;

  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    if (currentActorId) {
      const actor = usersMap.get(currentActorId);
      (req as any).user = actor ? { ...actor, claims: { sub: actor.id } } : undefined;
      (req as any).isAuthenticated = () => Boolean(actor);
    } else {
      (req as any).user = undefined;
      (req as any).isAuthenticated = () => false;
    }
    next();
  });

  registerAdminRoutes(app, {
    storage: {
      async getUser(id: string) {
        return usersMap.get(id) as any;
      },
      async updateUserRole(userId: string, role: string) {
        const user = usersMap.get(userId);
        if (!user) return undefined;
        user.role = role;
        return user as any;
      },
      async awardPointsToUser(userId: string, points: number) {
        const user = usersMap.get(userId);
        if (!user) throw new Error("Utilisateur introuvable");
        user.userPoints += points;
        return { user: user as any, levelChanged: false, newLevel: user.userLevel };
      },
      async getActiveMobileSessions() {
        return [];
      },
      async getAdminOverview() {
        return {
          kpis: {
            totalUsers: usersMap.size,
            onlineUsers: 1,
            adminCount: 1,
            moderatorCount: 1,
            newUsersLast7Days: 2,
            totalSignalements: signalementsMap.size,
            pendingSignalements: 1,
            inProgressSignalements: 0,
            resolvedSignalements: 0,
            rejectedSignalements: 0,
            sosCount: 0,
            panicAlertsCount: 0,
            panicAlertsLast24h: 0,
            activeProtectedTrips: 0,
            totalPlaces: 10,
            totalOffers: offersMap.size,
            pendingOffers: 1,
            pendingPlaceContributions: 0,
            pendingPlaceExperienceCandidates: 0,
          },
          byStatus: [{ status: "en_attente", count: 1 }],
          byCategory: [{ category: "infrastructure", count: 1 }],
          topZones: [{ zone: "Ouagadougou", count: 1 }],
          trends: [],
        };
      },
      async getAdminUsers(filters?: { search?: string; role?: string; limit?: number; offset?: number }) {
        let list = Array.from(usersMap.values()).map((u) => ({
          id: u.id,
          email: u.email,
          firstName: u.id === "primary-admin" ? "Admin" : "Citoyen",
          lastName: u.id,
          telephone: null,
          ville: "Ouagadougou",
          role: u.role,
          isAnonymous: u.isAnonymous,
          authProvider: "email",
          userPoints: u.userPoints,
          userLevel: u.userLevel,
          createdAt: new Date("2026-01-15T10:00:00.000Z"),
          updatedAt: new Date("2026-01-15T10:00:00.000Z"),
          signalementsCount: 1,
          activeMobileSessionsCount: 0,
          isProtectedAdmin: isProtectedAdminEmail(u.email),
        }));
        if (filters?.role && filters.role !== "all") {
          list = list.filter((u) => u.role === filters.role);
        }
        if (filters?.search?.trim()) {
          const q = filters.search.trim().toLowerCase();
          list = list.filter(
            (u) =>
              (u.email ?? "").toLowerCase().includes(q) ||
              u.id.toLowerCase().includes(q),
          );
        }
        const total = list.length;
        const offset = Math.max(filters?.offset ?? 0, 0);
        const limit = Math.min(Math.max(filters?.limit ?? 50, 1), 200);
        return { users: list.slice(offset, offset + limit), total };
      },
      async getAdminSignalements(filters?: {
        search?: string;
        statut?: string;
        categorie?: string;
        isSOS?: boolean;
        limit?: number;
        offset?: number;
      }) {
        let list = Array.from(signalementsMap.values());
        if (filters?.statut && filters.statut !== "all") {
          list = list.filter((s) => s.statut === filters.statut);
        }
        if (typeof filters?.isSOS === "boolean") {
          list = list.filter((s) => Boolean(s.isSOS) === filters.isSOS);
        }
        if (filters?.search?.trim()) {
          const q = filters.search.trim().toLowerCase();
          list = list.filter((s) => String(s.titre ?? "").toLowerCase().includes(q));
        }
        const total = list.length;
        const offset = Math.max(filters?.offset ?? 0, 0);
        const limit = Math.min(Math.max(filters?.limit ?? 50, 1), 200);
        return { signalements: list.slice(offset, offset + limit), total };
      },
      async getAdminPanicAlerts() {
        return [];
      },
      async getAdminOffers() {
        return Array.from(offersMap.values());
      },
      async moderateOffer(offerId: string, status: "APPROVED" | "REJECTED" | "PENDING") {
        const offer = offersMap.get(offerId);
        if (!offer) return undefined;
        offer.status = status;
        return offer;
      },
      async getAdminAuditLogs(filters?: {
        action?: string;
        severity?: string;
        resourceType?: string;
        search?: string;
        limit?: number;
        offset?: number;
      }) {
        let list = auditEntries.map((entry, idx) => ({
          id: `audit-${idx + 1}`,
          userId: (entry.userId as string | null) ?? null,
          action: String(entry.action ?? ""),
          resourceType: (entry.resourceType as string | null) ?? null,
          resourceId: (entry.resourceId as string | null) ?? null,
          details: (entry.details as Record<string, unknown> | null) ?? null,
          ipAddress: (entry.ipAddress as string | null) ?? null,
          userAgent: (entry.userAgent as string | null) ?? null,
          severity: (entry.severity as string | null) ?? "info",
          createdAt: new Date("2026-02-01T12:00:00.000Z"),
          userEmail: "Sotyssi@proton.me",
          userName: "Admin",
        }));
        if (filters?.action && filters.action !== "all") {
          list = list.filter((l) => l.action === filters.action);
        }
        if (filters?.severity && filters.severity !== "all") {
          list = list.filter((l) => l.severity === filters.severity);
        }
        if (filters?.resourceType && filters.resourceType !== "all") {
          list = list.filter((l) => l.resourceType === filters.resourceType);
        }
        if (filters?.search?.trim()) {
          const q = filters.search.trim().toLowerCase();
          list = list.filter(
            (l) =>
              l.action.toLowerCase().includes(q) ||
              (l.userEmail ?? "").toLowerCase().includes(q) ||
              (l.resourceType ?? "").toLowerCase().includes(q),
          );
        }
        const total = list.length;
        const offset = Math.max(filters?.offset ?? 0, 0);
        const limit = Math.min(Math.max(filters?.limit ?? 50, 1), 200);
        return { logs: list.slice(offset, offset + limit) as any, total };
      },
      async getAdminModerationLogs(filters?: {
        severity?: string;
        contentType?: string;
        search?: string;
        limit?: number;
        offset?: number;
      }) {
        let list = [
          {
            id: "mod-1",
            userId: "regular-user",
            contentType: "signalement",
            content: "Texte suspect ; avec séparateur",
            severity: "blocked",
            isApproved: false,
            flaggedWords: ["spam"],
            reason: "Contenu interdit",
            suggestion: null,
            createdAt: new Date("2026-02-02T09:30:00.000Z"),
          },
          {
            id: "mod-2",
            userId: "regular-user",
            contentType: "commentaire",
            content: "Commentaire normal",
            severity: "safe",
            isApproved: true,
            flaggedWords: [],
            reason: null,
            suggestion: null,
            createdAt: new Date("2026-02-02T10:30:00.000Z"),
          },
        ];
        if (filters?.severity && filters.severity !== "all") {
          list = list.filter((l) => l.severity === filters.severity);
        }
        if (filters?.contentType && filters.contentType !== "all") {
          list = list.filter((l) => l.contentType === filters.contentType);
        }
        if (filters?.search?.trim()) {
          const q = filters.search.trim().toLowerCase();
          list = list.filter(
            (l) =>
              l.content.toLowerCase().includes(q) ||
              (l.reason ?? "").toLowerCase().includes(q),
          );
        }
        const total = list.length;
        const offset = Math.max(filters?.offset ?? 0, 0);
        const limit = Math.min(Math.max(filters?.limit ?? 50, 1), 200);
        return { logs: list.slice(offset, offset + limit) as any, total };
      },
      async getSignalement(id: string) {
        return signalementsMap.get(id);
      },
      async updateSignalementStatut(id: string, statut: string) {
        const sig = signalementsMap.get(id);
        if (!sig) return undefined;
        sig.statut = statut;
        return sig;
      },
      async deleteSignalement(id: string) {
        return signalementsMap.delete(id);
      },
      async createCommentaire(data: any) {
        const comment = { id: `comment-${comments.length + 1}`, ...data };
        comments.push(comment);
        return comment as any;
      },
      async notifySignalementOwner() {},
      async logAudit(entry: any) {
        auditEntries.push(entry);
        return { id: `audit-${auditEntries.length}`, ...entry } as any;
      },
    },
    revokeAllMobileTokensForUser: async () => {
      revokedCountForLastCall = 2;
      return revokedCountForLastCall;
    },
    getOperationsStatus: async () => ({
      places: { total: 10 },
      migration: {},
      stations: { total: 5 },
      checkedAt: new Date().toISOString(),
    }),
  });
  registerPracticalOfferRoutes(app, {
    storage: {
      async getOffers(filters?: { status?: string }) {
        return Array.from(offersMap.values()).filter(
          (offer) => !filters?.status || offer.status === filters.status,
        );
      },
      async getOffer(id: string) {
        return offersMap.get(id);
      },
      async getPracticalConfirmationSummary() {
        return {};
      },
    } as any,
    getPlaceById: async () => undefined,
    isAuthenticated: (_req, _res, next) => next(),
    mutationLimiter: (_req, _res, next) => next(),
  });

  return {
    app,
    usersMap,
    auditEntries,
    comments,
    setActor: (id: string | null) => {
      currentActorId = id;
    },
  };
}

test("adminConfig assigns admin role to Sotyssi@proton.me case-insensitively and supports ADMIN_EMAILS", () => {
  assert.equal(isProtectedAdminEmail("Sotyssi@proton.me"), true);
  assert.equal(isProtectedAdminEmail("  sotyssi@PROTON.ME "), true);
  assert.equal(isProtectedAdminEmail("citoyen@example.bf"), false);

  assert.equal(resolveRoleForEmail("Sotyssi@proton.me", "user"), "admin");
  assert.equal(resolveRoleForEmail("citoyen@example.bf", "guest"), "user");

  const extended = getConfiguredAdminEmails("ops@burkinawatch.bf, Extra@BurkinaWatch.bf");
  assert.equal(extended.has("sotyssi@proton.me"), true);
  assert.equal(extended.has("ops@burkinawatch.bf"), true);
  assert.equal(extended.has("extra@burkinawatch.bf"), true);

  const demotionCheck = canChangeUserRole("Sotyssi@proton.me", "user");
  assert.equal(demotionCheck.allowed, false);
  const modDemotionCheck = canChangeUserRole("Sotyssi@proton.me", "moderateur");
  assert.equal(modDemotionCheck.allowed, false);
  const regularChange = canChangeUserRole("citoyen@example.bf", "moderateur");
  assert.equal(regularChange.allowed, true);
});

test("/api/admin/* blocks unauthenticated (401) and non-admin (403) callers, allows admin and auto-promotes protected admin", async () => {
  const ctx = createTestAdminApp();
  const server = http.createServer(ctx.app);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");

  try {
    const address = server.address();
    assert(address && typeof address !== "string");
    const baseUrl = `http://127.0.0.1:${address.port}`;

    // Unauthenticated -> 401
    ctx.setActor(null);
    const unauthRes = await fetch(`${baseUrl}/api/admin/overview`);
    assert.equal(unauthRes.status, 401);

    // Regular user -> 403
    ctx.setActor("regular-user");
    const userRes = await fetch(`${baseUrl}/api/admin/overview`);
    assert.equal(userRes.status, 403);

    // Moderator -> 403
    ctx.setActor("moderator-user");
    const modRes = await fetch(`${baseUrl}/api/admin/overview`);
    assert.equal(modRes.status, 403);

    // Protected admin stored with role "user" -> auto-promoted & 200
    ctx.setActor("unpromoted-primary-admin");
    const autoPromotedRes = await fetch(`${baseUrl}/api/admin/overview`);
    assert.equal(autoPromotedRes.status, 200);
    assert.equal(ctx.usersMap.get("unpromoted-primary-admin")?.role, "admin");
  } finally {
    server.close();
    await once(server, "close");
  }
});

test("admin mutations enforce primary admin protection and record audit trail entries", async () => {
  const ctx = createTestAdminApp();
  const server = http.createServer(ctx.app);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");

  try {
    const address = server.address();
    assert(address && typeof address !== "string");
    const baseUrl = `http://127.0.0.1:${address.port}`;

    ctx.setActor("primary-admin");

    // 1. Attempt to demote Sotyssi@proton.me -> 403
    const demoteRes = await fetch(`${baseUrl}/api/admin/users/primary-admin/role`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: "user" }),
    });
    assert.equal(demoteRes.status, 403);

    // 2. Promote regular user to moderateur -> 200 + audit
    const promoteRes = await fetch(`${baseUrl}/api/admin/users/regular-user/role`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: "moderateur" }),
    });
    assert.equal(promoteRes.status, 200);
    assert.equal(ctx.usersMap.get("regular-user")?.role, "moderateur");

    // 3. Award points -> 200 + audit
    const pointsRes = await fetch(`${baseUrl}/api/admin/users/regular-user/award-points`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ points: 50, reason: "Bon signalement" }),
    });
    assert.equal(pointsRes.status, 200);
    assert.equal(ctx.usersMap.get("regular-user")?.userPoints, 70);

    // 4. Revoke mobile sessions -> 200 + audit
    const revokeRes = await fetch(
      `${baseUrl}/api/admin/users/regular-user/revoke-mobile-sessions`,
      { method: "POST" },
    );
    assert.equal(revokeRes.status, 200);
    const revokeBody = (await revokeRes.json()) as { revokedCount: number };
    assert.equal(revokeBody.revokedCount, 2);

    // 5. Official response + status update -> 201 + audit
    const respondRes = await fetch(`${baseUrl}/api/admin/signalements/sig-1/respond`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "Équipe technique dépêchée.", nextStatus: "en_cours" }),
    });
    assert.equal(respondRes.status, 201);
    assert.equal(ctx.comments.length, 1);

    // 6. Moderate practical offer -> 200 + audit
    const offerRes = await fetch(`${baseUrl}/api/admin/offers/offer-1/moderation`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "APPROVED", note: "Offre vérifiée par l’équipe." }),
    });
    assert.equal(offerRes.status, 200);
    assert.equal((await offerRes.json() as { status: string }).status, "APPROVED");
    const offerAudit = ctx.auditEntries.find((entry) => entry.action === "ADMIN_MODERATE_OFFER");
    assert(offerAudit, "offer moderation should be recorded in the audit log");
    assert.equal(offerAudit.resourceType, "offer");
    assert.equal(offerAudit.resourceId, "offer-1");
    assert.deepEqual(offerAudit.details, {
      title: "Livraison eau potable secteur 15",
      status: "APPROVED",
      note: "Offre vérifiée par l’équipe.",
    });

    // Refresh the same offer through the public practical route used by mobile.
    const refreshedOffersRes = await fetch(`${baseUrl}/api/pratique/offers`);
    assert.equal(refreshedOffersRes.status, 200);
    const refreshedOffers = await refreshedOffersRes.json() as Array<{ id: string; status: string }>;
    assert.equal(refreshedOffers.find((offer) => offer.id === "offer-1")?.status, "APPROVED");

    // 7. Delete signalement -> 200 + audit
    const deleteRes = await fetch(`${baseUrl}/api/admin/signalements/sig-1`, {
      method: "DELETE",
    });
    assert.equal(deleteRes.status, 200);

    // Verify all 6 successful mutations wrote audit logs
    const actions = ctx.auditEntries.map((entry) => entry.action);
    assert.deepEqual(actions, [
      "ADMIN_UPDATE_USER_ROLE",
      "ADMIN_AWARD_POINTS",
      "ADMIN_REVOKE_MOBILE_SESSIONS",
      "ADMIN_OFFICIAL_RESPONSE",
      "ADMIN_MODERATE_OFFER",
      "ADMIN_DELETE_SIGNALEMENT",
    ]);
  } finally {
    server.close();
    await once(server, "close");
  }
});

test("adminCsv escapes delimiters, quotes, and formula prefixes safely", () => {
  assert.equal(escapeCsvCell("plain"), "plain");
  assert.equal(escapeCsvCell("a;b"), '"a;b"');
  assert.equal(escapeCsvCell('quote "here"'), '"quote ""here"""');
  assert.equal(escapeCsvCell("=SUM(A1:A2)"), "'=SUM(A1:A2)");
  assert.equal(escapeCsvCell("+123456"), "'+123456");
  assert.equal(escapeCsvCell(-42), "-42");

  const csv = serializeCsv([
    ["Col1", "Col2"],
    ["val;1", "=CMD()"],
  ]);
  assert.equal(csv.startsWith("\uFEFF"), true);
  assert.equal(csv, '\uFEFFCol1;Col2\n"val;1";\'=CMD()');
});

test("admin list endpoints support pagination metadata and filtered CSV exports respect active filters", async () => {
  const ctx = createTestAdminApp();
  ctx.auditEntries.push(
    {
      userId: "primary-admin",
      action: "ADMIN_UPDATE_USER_ROLE",
      resourceType: "user",
      resourceId: "regular-user",
      details: { previousRole: "user", newRole: "moderateur" },
      severity: "warning",
    },
    {
      userId: "primary-admin",
      action: "ADMIN_AWARD_POINTS",
      resourceType: "user",
      resourceId: "regular-user",
      details: { points: 50 },
      severity: "info",
    },
    {
      userId: "primary-admin",
      action: "ADMIN_DELETE_SIGNALEMENT",
      resourceType: "signalement",
      resourceId: "sig-1",
      details: { titre: "Test ; CSV" },
      severity: "warning",
    },
  );

  const server = http.createServer(ctx.app);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");

  try {
    const address = server.address();
    assert(address && typeof address !== "string");
    const baseUrl = `http://127.0.0.1:${address.port}`;

    // Unauthenticated export is blocked
    ctx.setActor(null);
    const unauthExport = await fetch(`${baseUrl}/api/admin/users/export.csv`);
    assert.equal(unauthExport.status, 401);

    ctx.setActor("primary-admin");

    // 1. Paginated users
    const usersPage2Res = await fetch(`${baseUrl}/api/admin/users?limit=2&offset=2`);
    assert.equal(usersPage2Res.status, 200);
    const usersPage2 = (await usersPage2Res.json()) as {
      users: Array<{ id: string }>;
      total: number;
      limit: number;
      offset: number;
    };
    assert.equal(usersPage2.total, 4);
    assert.equal(usersPage2.limit, 2);
    assert.equal(usersPage2.offset, 2);
    assert.equal(usersPage2.users.length, 2);

    // 2. Paginated audit logs with invalid limit/offset clamped safely
    const auditPageRes = await fetch(`${baseUrl}/api/admin/audit-logs?limit=2&offset=-5`);
    assert.equal(auditPageRes.status, 200);
    const auditPage = (await auditPageRes.json()) as {
      logs: Array<{ id: string }>;
      total: number;
      limit: number;
      offset: number;
    };
    assert.equal(auditPage.total, 3);
    assert.equal(auditPage.limit, 2);
    assert.equal(auditPage.offset, 0);
    assert.equal(auditPage.logs.length, 2);

    // 3. Filtered users CSV export (only moderateur role)
    const usersCsvRes = await fetch(`${baseUrl}/api/admin/users/export.csv?role=moderateur`);
    assert.equal(usersCsvRes.status, 200);
    assert.match(usersCsvRes.headers.get("content-type") ?? "", /text\/csv/i);
    assert.match(
      usersCsvRes.headers.get("content-disposition") ?? "",
      /burkinawatch-utilisateurs-\d{4}-\d{2}-\d{2}\.csv/,
    );
    const usersCsv = await usersCsvRes.text();
    const userLines = usersCsv.replace(/^\uFEFF/, "").split("\n");
    assert.equal(userLines.length, 2); // header + 1 moderator
    assert.match(userLines[1], /mod@example\.bf/);

    // 4. Filtered audit logs CSV export (severity=warning)
    const auditCsvRes = await fetch(`${baseUrl}/api/admin/audit-logs/export.csv?severity=warning`);
    assert.equal(auditCsvRes.status, 200);
    assert.match(
      auditCsvRes.headers.get("content-disposition") ?? "",
      /burkinawatch-journal-audit-\d{4}-\d{2}-\d{2}\.csv/,
    );
    const auditCsv = await auditCsvRes.text();
    const auditLines = auditCsv.replace(/^\uFEFF/, "").split("\n");
    assert.equal(auditLines.length, 3); // header + 2 warning entries
    assert.match(auditCsv, /ADMIN_UPDATE_USER_ROLE/);
    assert.match(auditCsv, /ADMIN_DELETE_SIGNALEMENT/);
    assert.doesNotMatch(auditCsv, /ADMIN_AWARD_POINTS/);

    // 5. Filtered moderation logs CSV export (severity=blocked)
    const modCsvRes = await fetch(
      `${baseUrl}/api/admin/moderation-logs/export.csv?severity=blocked`,
    );
    assert.equal(modCsvRes.status, 200);
    assert.match(
      modCsvRes.headers.get("content-disposition") ?? "",
      /burkinawatch-journal-moderation-\d{4}-\d{2}-\d{2}\.csv/,
    );
    const modCsv = await modCsvRes.text();
    const modLines = modCsv.replace(/^\uFEFF/, "").split("\n");
    assert.equal(modLines.length, 2); // header + 1 blocked entry
    assert.match(modCsv, /"Texte suspect ; avec séparateur"/);
  } finally {
    server.close();
    await once(server, "close");
  }
});
