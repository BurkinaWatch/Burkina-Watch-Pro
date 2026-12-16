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
      async getAdminUsers() {
        return { users: [], total: usersMap.size };
      },
      async getAdminSignalements() {
        return { signalements: Array.from(signalementsMap.values()), total: signalementsMap.size };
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
      async getAdminAuditLogs() {
        return { logs: auditEntries as any, total: auditEntries.length };
      },
      async getAdminModerationLogs() {
        return { logs: [], total: 0 };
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
      body: JSON.stringify({ status: "APPROVED" }),
    });
    assert.equal(offerRes.status, 200);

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
