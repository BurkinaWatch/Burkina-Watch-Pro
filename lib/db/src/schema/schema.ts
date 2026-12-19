import { sql } from "drizzle-orm";
import { pgTable, text, varchar, timestamp, boolean, integer, decimal, jsonb, index, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema, createSelectSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const sessions = pgTable(
  "sessions",
  {
    sid: varchar("sid").primaryKey(),
    sess: jsonb("sess").notNull(),
    expire: timestamp("expire").notNull(),
  },
  (table) => [index("IDX_session_expire").on(table.expire)],
);

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  email: text("email").unique(),
  isAnonymous: boolean("is_anonymous").default(true).notNull(),
  password: text("password"),
  authProvider: text("auth_provider").default("anonymous"),
  googleId: text("google_id"),
  facebookId: text("facebook_id"),
  firstName: text("first_name"),
  lastName: text("last_name"),
  profileImageUrl: text("profile_image_url"),
  telephone: text("telephone"),
  bio: text("bio"),
  ville: text("ville"),
  metier: text("metier"),
  role: text("role").default("guest"),
  emailTrackingEnabled: boolean("email_tracking_enabled").default(false),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
  userPoints: integer("user_points").default(0).notNull(),
  userLevel: text("user_level").default("sentinelle").notNull(),
});

export const surveillanceCameras = pgTable("surveillance_cameras", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  ownerId: text("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description"),
  connectionType: text("connection_type").notNull().default("rtsp"),
  host: text("host").notNull(),
  port: integer("port").notNull(),
  username: text("username"),
  encryptedPassword: text("encrypted_password").notNull(),
  streamPath: text("stream_path"),
  status: text("status").notNull().default("unknown"),
  lastSeenAt: timestamp("last_seen_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => [
  index("surveillance_cameras_owner_created_idx").on(table.ownerId, table.createdAt),
  index("surveillance_cameras_owner_status_idx").on(table.ownerId, table.status),
]);

export const cameraAgents = pgTable("camera_agents", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  ownerId: text("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  status: text("status").notNull().default("pending"),
  version: text("version"),
  enrollmentHash: text("enrollment_hash").notNull(),
  enrollmentExpiresAt: timestamp("enrollment_expires_at").notNull(),
  enrollmentUsedAt: timestamp("enrollment_used_at"),
  credentialHash: text("credential_hash"),
  enrolledAt: timestamp("enrolled_at"),
  lastSeenAt: timestamp("last_seen_at"),
  revokedAt: timestamp("revoked_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => [
  index("camera_agents_owner_status_idx").on(table.ownerId, table.status),
  index("camera_agents_owner_last_seen_idx").on(table.ownerId, table.lastSeenAt),
]);

export const agentCameraBindings = pgTable("agent_camera_bindings", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  ownerId: text("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  agentId: text("agent_id").notNull().references(() => cameraAgents.id, { onDelete: "cascade" }),
  cameraId: text("camera_id").notNull().references(() => surveillanceCameras.id, { onDelete: "cascade" }),
  status: text("status").notNull().default("active"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  uniqueIndex("agent_camera_bindings_agent_camera_idx").on(table.agentId, table.cameraId),
  index("agent_camera_bindings_owner_idx").on(table.ownerId),
  index("agent_camera_bindings_camera_idx").on(table.cameraId),
]);

export const agentMediaSessions = pgTable("agent_media_sessions", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  ownerId: text("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  agentId: text("agent_id").notNull().references(() => cameraAgents.id, { onDelete: "cascade" }),
  cameraId: text("camera_id").notNull().references(() => surveillanceCameras.id, { onDelete: "cascade" }),
  streamId: text("stream_id").notNull(),
  pathName: text("path_name").notNull(),
  credentialHash: text("credential_hash").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  lastPublishedAt: timestamp("last_published_at"),
  revokedAt: timestamp("revoked_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  uniqueIndex("agent_media_sessions_path_idx").on(table.pathName),
  index("agent_media_sessions_agent_camera_idx").on(table.agentId, table.cameraId),
  index("agent_media_sessions_expires_idx").on(table.expiresAt),
]);

export const magicLinks = pgTable("magic_links", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  token: text("token").notNull().unique(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const otpCodes = pgTable("otp_codes", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  identifier: text("identifier").notNull(),
  type: text("type").notNull(),
  code: text("code").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  verified: boolean("verified").default(false).notNull(),
  attempts: integer("attempts").default(0).notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => ({
  identifierTypeIdx: index("otp_codes_identifier_type_idx").on(table.identifier, table.type),
}));

export const insertOtpCodeSchema = createInsertSchema(otpCodes).omit({
  id: true,
  verified: true,
  attempts: true,
  createdAt: true,
});

export type InsertOtpCode = z.infer<typeof insertOtpCodeSchema>;
export type OtpCode = typeof otpCodes.$inferSelect;

export const signalements = pgTable("signalements", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  titre: text("titre").notNull(),
  description: text("description").notNull(),
  categorie: text("categorie").notNull(),
  latitude: decimal("latitude", { precision: 10, scale: 7 }).notNull(),
  longitude: decimal("longitude", { precision: 10, scale: 7 }).notNull(),
  localisation: text("localisation"),
  placeId: text("place_id").references(() => places.id, { onDelete: "set null" }),
  contributionType: text("contribution_type"),
  photo: text("photo"), // Base64 encoded (deprecated - use medias)
  video: text("video"), // Base64 encoded or URL (deprecated - use medias)
  medias: text("medias").array(), // Array of base64 encoded images/videos
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  isAnonymous: boolean("is_anonymous").default(false),
  isSOS: boolean("is_sos").default(false),
  niveauUrgence: text("niveau_urgence"),
  statut: text("statut").default("en_attente"),
  likes: integer("likes").default(0),
  commentairesCount: integer("commentaires_count").default(0),
  sharesCount: integer("shares_count").default(0),
  reliabilityScore: integer("reliability_score"),
  verificationStatus: text("verification_status").notNull().default("pending"),
  verificationMode: text("verification_mode").notNull().default("pending"),
  signalType: text("signal_type"),
  sourceType: text("source_type"),
  sourceName: text("source_name"),
  expiresAt: timestamp("expires_at"),
  freshnessExpiresAt: timestamp("freshness_expires_at"),
  moderationStatus: text("moderation_status").notNull().default("not_applicable"),
  moderationNote: text("moderation_note"),
  moderatedAt: timestamp("moderated_at"),
  moderatedBy: text("moderated_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [
  index("signalements_user_id_idx").on(table.userId),
  index("signalements_created_at_idx").on(table.createdAt),
  index("signalements_statut_idx").on(table.statut),
  index("signalements_place_id_idx").on(table.placeId),
  index("signalements_signal_type_idx").on(table.signalType),
  index("signalements_expires_at_idx").on(table.expiresAt),
  index("signalements_moderation_status_idx").on(table.moderationStatus),
]);

export const commentaires = pgTable("commentaires", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  signalementId: text("signalement_id").notNull().references(() => signalements.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  contenu: text("contenu").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [
  index("commentaires_signalement_id_idx").on(table.signalementId),
  index("commentaires_user_id_idx").on(table.userId),
]);

export const trackingSessions = pgTable("tracking_sessions", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  startTime: timestamp("started_at").notNull().defaultNow(),
  endTime: timestamp("ended_at"),
  isActive: boolean("is_active").notNull().default(true),
  isPanicMode: boolean("is_panic_mode").default(false),
  shareToken: text("share_token"),
  protectionStatus: text("protection_status").notNull().default("active"),
  destinationLabel: text("destination_label"),
  destinationPlaceId: text("destination_place_id").references(() => places.id, { onDelete: "set null" }),
  destinationLatitude: decimal("destination_latitude", { precision: 10, scale: 7 }),
  destinationLongitude: decimal("destination_longitude", { precision: 10, scale: 7 }),
  sharedContactIds: text("shared_contact_ids").array(),
  arrivalConfirmedAt: timestamp("arrival_confirmed_at"),
}, (table) => [
  index("tracking_sessions_user_id_active_idx").on(table.userId, table.isActive),
  index("tracking_sessions_protection_status_idx").on(table.protectionStatus),
]);

export const onlineSessions = pgTable("online_sessions", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  connectedAt: timestamp("connected_at").notNull().defaultNow(),
  disconnectedAt: timestamp("disconnected_at"),
}, (table) => [
  index("online_sessions_user_id_idx").on(table.userId),
]);

export const locationPoints = pgTable("location_points", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  sessionId: text("session_id").references(() => trackingSessions.id, { onDelete: "cascade" }).notNull(),
  userId: text("user_id").references(() => users.id, { onDelete: "cascade" }).notNull(),
  latitude: decimal("latitude", { precision: 10, scale: 7 }).notNull(),
  longitude: decimal("longitude", { precision: 10, scale: 7 }).notNull(),
  accuracy: decimal("accuracy", { precision: 10, scale: 2 }),
  timestamp: timestamp("timestamp").defaultNow().notNull(),
});

export const notifications = pgTable("notifications", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  type: text("type").notNull(), // "urgence", "resolu", "info", "comment", "like"
  title: text("title").notNull(),
  description: text("description").notNull(),
  signalementId: text("signalement_id").references(() => signalements.id, { onDelete: "cascade" }),
  read: boolean("read").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  index("notifications_user_id_read_idx").on(table.userId, table.read),
  index("notifications_user_id_created_at_idx").on(table.userId, table.createdAt),
]);

export const emergencyContacts = pgTable("emergency_contacts", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  phone: text("phone").notNull(),
  email: text("email"),
  isPrimary: boolean("is_primary").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const panicAlerts = pgTable("panic_alerts", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  latitude: text("latitude").notNull(),
  longitude: text("longitude").notNull(),
  address: text("address"),
  sentTo: text("sent_to").array().notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const signalementLikes = pgTable("signalement_likes", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  signalementId: text("signalement_id").notNull().references(() => signalements.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => ({
  uniqueUserSignalement: uniqueIndex("signalement_likes_user_signalement_idx").on(table.userId, table.signalementId),
}));

export const chatMessages = pgTable("chat_messages", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  sessionId: text("session_id").notNull(),
  userId: text("user_id").references(() => users.id, { onDelete: "cascade" }),
  role: text("role").notNull(), // "user" | "assistant"
  content: text("content").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => ({
  sessionIdIdx: index("chat_messages_session_id_idx").on(table.sessionId),
  userIdIdx: index("chat_messages_user_id_idx").on(table.userId),
}));

export const chatHistory = pgTable("chat_history", {
  id: text("id").primaryKey(),
  sessionId: text("session_id").notNull(),
  role: text("role").notNull(),
  content: text("content").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const moderationLogs = pgTable("moderation_logs", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: text("user_id").notNull(),
  contentType: text("content_type").notNull(), // signalement, commentaire, sos
  content: text("content").notNull(),
  severity: text("severity").notNull(), // safe, warning, blocked
  isApproved: boolean("is_approved").notNull(),
  flaggedWords: text("flagged_words").array(),
  reason: text("reason"),
  suggestion: text("suggestion"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const auditLogs = pgTable("audit_logs", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: text("user_id").references(() => users.id, { onDelete: "cascade" }),
  action: text("action").notNull(), // "CREATE_SIGNALEMENT", "UPDATE_STATUS", "DELETE", "LOGIN", "LOGOUT", "ADMIN_ACTION", etc.
  resourceType: text("resource_type"), // "signalement", "user", "comment", etc.
  resourceId: text("resource_id"),
  details: jsonb("details"), // Informations supplémentaires (IP, user-agent, etc.)
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  severity: text("severity").default("info"), // "info", "warning", "critical"
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => ({
  userIdIdx: index("audit_logs_user_id_idx").on(table.userId),
  actionIdx: index("audit_logs_action_idx").on(table.action),
  createdAtIdx: index("audit_logs_created_at_idx").on(table.createdAt),
}));

export const refreshTokens = pgTable("refresh_tokens", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  revokedAt: timestamp("revoked_at"),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
}, (table) => ({
  tokenIdx: index("refresh_tokens_token_idx").on(table.token),
  userIdIdx: index("refresh_tokens_user_id_idx").on(table.userId),
}));

export const pushSubscriptions = pgTable("push_subscriptions", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: text("user_id").references(() => users.id, { onDelete: "cascade" }),
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  latitude: decimal("latitude", { precision: 10, scale: 7 }),
  longitude: decimal("longitude", { precision: 10, scale: 7 }),
  radiusKm: integer("radius_km").default(5),
  alertCategories: text("alert_categories").array(),
  isActive: boolean("is_active").default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => ({
  userIdIdx: index("push_subscriptions_user_id_idx").on(table.userId),
  locationIdx: index("push_subscriptions_location_idx").on(table.latitude, table.longitude),
}));

export const insertPushSubscriptionSchema = createInsertSchema(pushSubscriptions).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertPushSubscription = z.infer<typeof insertPushSubscriptionSchema>;
export type PushSubscription = typeof pushSubscriptions.$inferSelect;


export const upsertUserSchema = createInsertSchema(users).omit({
  createdAt: true,
  updatedAt: true,
  role: true,
});

export const updateUserProfileSchema = createInsertSchema(users).omit({
  id: true,
  email: true,
  createdAt: true,
  updatedAt: true,
  role: true,
}).partial();

export const insertSignalementSchema = createInsertSchema(signalements, {
  latitude: z.union([z.string(), z.number()]).transform(val => String(val)),
  longitude: z.union([z.string(), z.number()]).transform(val => String(val)),
  medias: z.array(z.string()).optional(),
  localisation: z.string().optional(),
  niveauUrgence: z.string().optional(),
  placeId: z.string().min(1).optional().nullable(),
  contributionType: z.enum(["place_correction", "place_media"]).optional().nullable(),
}).omit({
  id: true,
  createdAt: true,
  likes: true,
  commentairesCount: true,
  sharesCount: true,
  reliabilityScore: true,
  verificationStatus: true,
  verificationMode: true,
  moderationStatus: true,
  moderationNote: true,
  moderatedAt: true,
  moderatedBy: true,
  statut: true,
  photo: true,
  video: true,
});

export const updateSignalementSchema = createInsertSchema(signalements, {
  latitude: z.union([z.string(), z.number()]).transform(val => String(val)).optional(),
  longitude: z.union([z.string(), z.number()]).transform(val => String(val)).optional(),
  localisation: z.string().optional(),
  niveauUrgence: z.string().optional(),
  statut: z.enum(["en_attente", "en_cours", "resolu", "rejete"]).optional(),
  medias: z.array(z.string()).optional(),
}).omit({
  id: true,
  createdAt: true,
  likes: true,
  commentairesCount: true,
  sharesCount: true,
  reliabilityScore: true,
  verificationStatus: true,
  verificationMode: true,
  moderationStatus: true,
  moderationNote: true,
  moderatedAt: true,
  moderatedBy: true,
  userId: true,
  isAnonymous: true,
  isSOS: true,
  photo: true,
  video: true,
}).partial();

export const insertCommentaireSchema = createInsertSchema(commentaires).omit({
  id: true,
  createdAt: true,
});

export const insertTrackingSessionSchema = createInsertSchema(trackingSessions).omit({
  id: true,
  startTime: true,
  isActive: true,
});

export const insertOnlineSessionSchema = createInsertSchema(onlineSessions).omit({
  id: true,
  connectedAt: true,
  disconnectedAt: true,
});

export const insertLocationPointSchema = createInsertSchema(locationPoints, {
  latitude: z.union([z.string(), z.number()]).transform(val => String(val)),
  longitude: z.union([z.string(), z.number()]).transform(val => String(val)),
  accuracy: z.union([z.string(), z.number()]).transform(val => String(val)).optional(),
}).omit({
  id: true,
  timestamp: true,
});

export const insertNotificationSchema = createInsertSchema(notifications).omit({
  id: true,
  createdAt: true,
});

export const insertEmergencyContactSchema = createInsertSchema(emergencyContacts).omit({
  id: true,
  createdAt: true,
});

export const insertPanicAlertSchema = createInsertSchema(panicAlerts).omit({
  id: true,
  createdAt: true,
});

export const insertSignalementLikeSchema = createInsertSchema(signalementLikes).omit({
  id: true,
  createdAt: true,
});

export const insertChatMessageSchema = createInsertSchema(chatMessages).omit({
  id: true,
  createdAt: true,
});

export const insertAuditLogSchema = createInsertSchema(auditLogs).omit({
  id: true,
  createdAt: true,
});

export const selectNotificationSchema = createSelectSchema(notifications);
export const selectEmergencyContactSchema = createSelectSchema(emergencyContacts);
export const selectPanicAlertSchema = createSelectSchema(panicAlerts);
export const selectSignalementLikeSchema = createSelectSchema(signalementLikes);
export const selectChatMessageSchema = createSelectSchema(chatMessages);
export const selectAuditLogSchema = createSelectSchema(auditLogs);


export type UpsertUser = z.infer<typeof upsertUserSchema>;
export type UpdateUserProfile = z.infer<typeof updateUserProfileSchema>;
export type User = typeof users.$inferSelect;
export type SurveillanceCamera = typeof surveillanceCameras.$inferSelect;
export type InsertSurveillanceCamera = typeof surveillanceCameras.$inferInsert;
export type UpdateSurveillanceCamera = Partial<
  Omit<InsertSurveillanceCamera, "id" | "ownerId" | "createdAt">
>;
export type SurveillanceCameraSummary = Omit<
  SurveillanceCamera,
  "username" | "encryptedPassword"
>;
export type CameraAgent = typeof cameraAgents.$inferSelect;
export type AgentCameraBinding = typeof agentCameraBindings.$inferSelect;
export type AgentMediaSession = typeof agentMediaSessions.$inferSelect;
export type InsertSignalement = z.infer<typeof insertSignalementSchema>;
export type UpdateSignalement = z.infer<typeof updateSignalementSchema>;
export type Signalement = typeof signalements.$inferSelect;
export type InsertCommentaire = z.infer<typeof insertCommentaireSchema>;
export type Commentaire = typeof commentaires.$inferSelect;
export type InsertTrackingSession = z.infer<typeof insertTrackingSessionSchema>;
export type TrackingSession = typeof trackingSessions.$inferSelect;
export type InsertOnlineSession = z.infer<typeof insertOnlineSessionSchema>;
export type OnlineSession = typeof onlineSessions.$inferSelect;
export type InsertLocationPoint = z.infer<typeof insertLocationPointSchema>;
export type LocationPoint = typeof locationPoints.$inferSelect;
export type InsertNotification = z.infer<typeof insertNotificationSchema>;
export type Notification = typeof notifications.$inferSelect;
export type InsertEmergencyContact = z.infer<typeof insertEmergencyContactSchema>;
export type EmergencyContact = typeof emergencyContacts.$inferSelect;
export type InsertPanicAlert = z.infer<typeof insertPanicAlertSchema>;
export type PanicAlert = typeof panicAlerts.$inferSelect;
export type InsertSignalementLike = z.infer<typeof insertSignalementLikeSchema>;
export type SignalementLike = typeof signalementLikes.$inferSelect;
export type InsertChatMessage = z.infer<typeof insertChatMessageSchema>;
export type ChatMessage = typeof chatMessages.$inferSelect;
export type InsertAuditLog = z.infer<typeof insertAuditLogSchema>;
export type AuditLog = typeof auditLogs.$inferSelect;


export type SignalementWithAuthor = Signalement & {
  auteurFirstName?: string | null;
  auteurLastName?: string | null;
};

export type TrackingSessionWithTrajectory = TrackingSession & {
  trajectoryUrl: string | null;
  pointCount: number;
};

export const categories = ["urgence", "securite", "sante", "environnement", "corruption", "infrastructure", "personne_recherchee"] as const;
export const statuts = ["en_attente", "en_cours", "resolu", "rejete"] as const;
export const niveauxUrgence = ["faible", "moyen", "critique"] as const;

export type Categorie = typeof categories[number];
export type Statut = typeof statuts[number];
export type NiveauUrgence = typeof niveauxUrgence[number];

// ============================================
// VIRTUAL TOURS / STREETVIEW - Contributions citoyennes
// ============================================

// Statuts des tours virtuels
export const virtualTourStatuses = ["en_traitement", "disponible", "signale"] as const;
export type VirtualTourStatus = typeof virtualTourStatuses[number];

// Tours virtuels (séries de photos d'un lieu)
export const virtualTours = pgTable("virtual_tours", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  description: text("description"),
  quartier: text("quartier"),
  latitude: decimal("latitude", { precision: 10, scale: 7 }).notNull(),
  longitude: decimal("longitude", { precision: 10, scale: 7 }).notNull(),
  photoCount: integer("photo_count").notNull().default(0),
  coverPhotoId: text("cover_photo_id"),
  isPublished: boolean("is_published").notNull().default(true),
  status: text("status").notNull().default("disponible"), // en_traitement, disponible, signale
  viewCount: integer("view_count").notNull().default(0),
  reportCount: integer("report_count").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// StreetView Points - photos capturées anonymement
export const streetviewPoints = pgTable("streetview_points", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  tourId: text("tour_id").references(() => virtualTours.id, { onDelete: "cascade" }),
  latitude: decimal("latitude", { precision: 10, scale: 7 }).notNull(),
  longitude: decimal("longitude", { precision: 10, scale: 7 }).notNull(),
  imageData: text("image_data").notNull(),
  thumbnailData: text("thumbnail_data"),
  heading: decimal("heading", { precision: 5, scale: 2 }),
  pitch: decimal("pitch", { precision: 5, scale: 2 }),
  orderIndex: integer("order_index").default(0),
  capturedAt: timestamp("captured_at").notNull().defaultNow(),
  deviceInfo: text("device_info"),
});

export const insertVirtualTourSchema = createInsertSchema(virtualTours).omit({
  id: true,
  photoCount: true,
  viewCount: true,
  createdAt: true,
  updatedAt: true,
});

export const insertStreetviewPointSchema = createInsertSchema(streetviewPoints).omit({
  id: true,
  capturedAt: true,
});

export type InsertVirtualTour = z.infer<typeof insertVirtualTourSchema>;
export type VirtualTour = typeof virtualTours.$inferSelect;
export type InsertStreetviewPoint = z.infer<typeof insertStreetviewPointSchema>;
export type StreetviewPoint = typeof streetviewPoints.$inferSelect;

export type VirtualTourWithPhotos = VirtualTour & {
  photos: StreetviewPoint[];
};

// ============================================
// STREETVIEW CONTRIBUTIONS - Phase 3
// ============================================

export const streetviewContributionStatuses = [
  "DRAFT",
  "UPLOADING",
  "UPLOADED",
  "VALIDATING",
  "QUEUED",
  "PROCESSING",
  "WAITING_FOR_RECONSTRUCTION",
  "WAITING_FOR_GPU",
  // Kept for backwards compatibility with contributions created before Phase 14.
  "WAITING_FOR_3D",
  "UPLOAD_FAILED",
  "VALIDATION_FAILED",
  "PROCESSING_FAILED",
] as const;
export type StreetviewContributionStatus = typeof streetviewContributionStatuses[number];

export const streetviewJobStatuses = ["QUEUED", "PROCESSING", "COMPLETED", "FAILED"] as const;
export type StreetviewJobStatus = typeof streetviewJobStatuses[number];

export const streetviewContributionMediaTypes = ["video/mp4", "video/webm", "video/quicktime"] as const;
export type StreetviewContributionMediaType = typeof streetviewContributionMediaTypes[number];

export const streetviewScenePublicationStatuses = ["DRAFT", "QUALITY_REVIEW", "PUBLISHED", "REJECTED"] as const;
export type StreetviewScenePublicationStatus = typeof streetviewScenePublicationStatuses[number];

export const streetviewSceneArtifactKinds = [
  "source",
  "keyframes",
  "sfm",
  "mvs",
  "gaussian_splat",
  "web_export",
] as const;
export type StreetviewSceneArtifactKind = typeof streetviewSceneArtifactKinds[number];

// Video metadata is kept out of the binary database payload. The actual video
// lives in the configured StreetView storage adapter.
export const streetviewContributions = pgTable("streetview_contributions", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  description: text("description"),
  city: text("city").notNull(),
  quartier: text("quartier"),
  latitude: decimal("latitude", { precision: 10, scale: 7 }).notNull(),
  longitude: decimal("longitude", { precision: 10, scale: 7 }).notNull(),
  status: text("status").notNull().default("DRAFT"),
  progress: integer("progress").notNull().default(0),
  statusMessage: text("status_message"),
  errorCode: text("error_code"),
  originalFileName: text("original_file_name"),
  mediaType: text("media_type"),
  storageKey: text("storage_key"),
  thumbnailKey: text("thumbnail_key"),
  fileSizeBytes: integer("file_size_bytes"),
  durationMs: integer("duration_ms"),
  width: integer("width"),
  height: integer("height"),
  orientation: text("orientation"),
  capturedAt: timestamp("captured_at"),
  locationAccuracyM: decimal("location_accuracy_m", { precision: 10, scale: 2 }),
  altitudeM: decimal("altitude_m", { precision: 10, scale: 2 }),
  locationSource: text("location_source"),
  locationCapturedAt: timestamp("location_captured_at"),
  temporalVersion: text("temporal_version"),
  qualityMetrics: jsonb("quality_metrics"),
  clientMetadata: jsonb("client_metadata"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  uploadedAt: timestamp("uploaded_at"),
  processedAt: timestamp("processed_at"),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => [
  index("streetview_contributions_user_created_idx").on(table.userId, table.createdAt),
  index("streetview_contributions_status_idx").on(table.status),
  index("streetview_contributions_location_idx").on(table.latitude, table.longitude),
]);

export const streetviewProcessingJobs = pgTable("streetview_processing_jobs", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  contributionId: text("contribution_id").notNull().references(() => streetviewContributions.id, { onDelete: "cascade" }),
  type: text("type").notNull().default("PREPARE_CONTRIBUTION"),
  status: text("status").notNull().default("QUEUED"),
  progress: integer("progress").notNull().default(0),
  attempts: integer("attempts").notNull().default(0),
  maxAttempts: integer("max_attempts").notNull().default(3),
  errorCode: text("error_code"),
  errorMessage: text("error_message"),
  availableAt: timestamp("available_at").notNull().defaultNow(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
  lockedAt: timestamp("locked_at"),
  leaseUntil: timestamp("lease_until"),
  lockedBy: text("locked_by"),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => [
  index("streetview_jobs_contribution_idx").on(table.contributionId, table.createdAt),
  index("streetview_jobs_status_idx").on(table.status, table.availableAt),
]);

// A scene row is created only after a real reconstruction artifact exists.
// Intermediate files remain in the configured object storage, never in PostgreSQL.
export const streetviewScenes = pgTable("streetview_scenes", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  contributionId: text("contribution_id").notNull().references(() => streetviewContributions.id, { onDelete: "cascade" }),
  reconstructionEngine: text("reconstruction_engine").notNull(),
  engineVersion: text("engine_version").notNull(),
  sourceCaptureId: text("source_capture_id").notNull(),
  boundingBox: jsonb("bounding_box"),
  coordinateReference: text("coordinate_reference"),
  qualityMetrics: jsonb("quality_metrics"),
  temporalVersion: text("temporal_version"),
  publicationStatus: text("publication_status").notNull().default("DRAFT"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  publishedAt: timestamp("published_at"),
}, (table) => [
  index("streetview_scenes_contribution_idx").on(table.contributionId, table.createdAt),
  index("streetview_scenes_publication_idx").on(table.publicationStatus, table.createdAt),
]);

export const streetviewSceneArtifacts = pgTable("streetview_scene_artifacts", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  sceneId: text("scene_id").notNull().references(() => streetviewScenes.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  storageKey: text("storage_key").notNull(),
  contentType: text("content_type"),
  byteSize: integer("byte_size"),
  metadata: jsonb("metadata"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  index("streetview_scene_artifacts_scene_idx").on(table.sceneId, table.kind),
]);

export const insertStreetviewContributionSchema = createInsertSchema(streetviewContributions).omit({
  id: true,
  status: true,
  progress: true,
  statusMessage: true,
  errorCode: true,
  storageKey: true,
  thumbnailKey: true,
  fileSizeBytes: true,
  uploadedAt: true,
  processedAt: true,
  createdAt: true,
  updatedAt: true,
});

export const insertStreetviewProcessingJobSchema = createInsertSchema(streetviewProcessingJobs).omit({
  id: true,
  status: true,
  progress: true,
  attempts: true,
  maxAttempts: true,
  errorCode: true,
  errorMessage: true,
  availableAt: true,
  createdAt: true,
  startedAt: true,
  completedAt: true,
  lockedAt: true,
  leaseUntil: true,
  lockedBy: true,
  updatedAt: true,
});

export type InsertStreetviewContribution = z.infer<typeof insertStreetviewContributionSchema>;
export type StreetviewContribution = typeof streetviewContributions.$inferSelect;
export type InsertStreetviewProcessingJob = z.infer<typeof insertStreetviewProcessingJobSchema>;
export type StreetviewProcessingJob = typeof streetviewProcessingJobs.$inferSelect;
export type StreetviewScene = typeof streetviewScenes.$inferSelect;
export type StreetviewSceneArtifact = typeof streetviewSceneArtifacts.$inferSelect;

// ============================================
// OUAGA EN 3D - Modèles de données
// ============================================

// Sources d'images disponibles
export const imageSourceProviders = ["mapillary", "openstreetcam", "wikimedia", "citizen"] as const;
export type ImageSourceProvider = typeof imageSourceProviders[number];

// Statuts des jobs de reconstruction
export const reconstructionJobStatuses = ["pending", "processing", "completed", "failed"] as const;
export type ReconstructionJobStatus = typeof reconstructionJobStatuses[number];

// Niveaux de détail (LOD) pour les tuiles 3D
export const lodLevels = [0, 1, 2, 3] as const;
export type LodLevel = typeof lodLevels[number];

// Table des assets images collectés
export const ouaga3dImageAssets = pgTable("ouaga3d_image_assets", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  source: text("source").notNull(), // mapillary, openstreetcam, wikimedia, citizen
  sourceAssetId: text("source_asset_id").notNull(), // ID original de la source
  latitude: decimal("latitude", { precision: 10, scale: 7 }).notNull(),
  longitude: decimal("longitude", { precision: 10, scale: 7 }).notNull(),
  altitude: decimal("altitude", { precision: 10, scale: 2 }),
  heading: decimal("heading", { precision: 5, scale: 2 }), // Orientation 0-360
  pitch: decimal("pitch", { precision: 5, scale: 2 }),
  captureDate: timestamp("capture_date"),
  license: text("license"), // CC-BY-SA, public domain, etc.
  imageUrl: text("image_url"), // URL de l'image originale
  thumbnailUrl: text("thumbnail_url"),
  providerMeta: jsonb("provider_meta"), // Métadonnées spécifiques au provider
  usedInSceneId: text("used_in_scene_id"), // Référence à la scène 3D
  addedAt: timestamp("added_at").notNull().defaultNow(),
}, (table) => ({
  sourceAssetIdx: uniqueIndex("ouaga3d_source_asset_idx").on(table.source, table.sourceAssetId),
  locationIdx: index("ouaga3d_location_idx").on(table.latitude, table.longitude),
  sourceIdx: index("ouaga3d_source_idx").on(table.source),
}));

// Table des tuiles de scènes 3D
export const ouaga3dSceneTiles = pgTable("ouaga3d_scene_tiles", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  quadkey: text("quadkey").notNull(), // Clé de tuile géographique
  lodLevel: integer("lod_level").notNull().default(0), // 0=haute résolution, 3=basse
  tileUrl: text("tile_url"), // URL du fichier 3D (glTF, 3D Tiles)
  boundingBox: jsonb("bounding_box"), // {minLat, maxLat, minLng, maxLng}
  vertexCount: integer("vertex_count"), // Nombre de sommets pour stats
  textureCount: integer("texture_count"),
  status: text("status").notNull().default("pending"), // pending, processing, completed, failed
  imageAssetIds: text("image_asset_ids").array(), // Images utilisées
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => ({
  quadkeyLodIdx: uniqueIndex("ouaga3d_quadkey_lod_idx").on(table.quadkey, table.lodLevel),
  statusIdx: index("ouaga3d_scene_status_idx").on(table.status),
}));

// Table des jobs de reconstruction 3D
export const ouaga3dReconstructionJobs = pgTable("ouaga3d_reconstruction_jobs", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  jobDate: timestamp("job_date").notNull().defaultNow(),
  status: text("status").notNull().default("pending"),
  quadkey: text("quadkey"), // Zone ciblée
  imagesProcessed: integer("images_processed").default(0),
  imagesTotal: integer("images_total").default(0),
  tilesGenerated: integer("tiles_generated").default(0),
  errorMessage: text("error_message"),
  statsJson: jsonb("stats_json"), // Statistiques détaillées
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => ({
  statusIdx: index("ouaga3d_job_status_idx").on(table.status),
  jobDateIdx: index("ouaga3d_job_date_idx").on(table.jobDate),
}));

// Table de suivi de la couverture géographique
export const ouaga3dCoverage = pgTable("ouaga3d_coverage", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  quadkey: text("quadkey").notNull().unique(),
  centerLat: decimal("center_lat", { precision: 10, scale: 7 }).notNull(),
  centerLng: decimal("center_lng", { precision: 10, scale: 7 }).notNull(),
  imageCount: integer("image_count").notNull().default(0),
  lastUpdated: timestamp("last_updated").notNull().defaultNow(),
  hasSceneTile: boolean("has_scene_tile").notNull().default(false),
  coveragePercent: integer("coverage_percent").default(0), // 0-100
});

// Table pour le suivi des exécutions du scheduler
export const ouaga3dSchedulerRuns = pgTable("ouaga3d_scheduler_runs", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  runDate: timestamp("run_date").notNull().defaultNow(),
  provider: text("provider").notNull(), // mapillary, openstreetcam, etc.
  imagesFound: integer("images_found").default(0),
  imagesAdded: integer("images_added").default(0),
  imagesDuplicate: integer("images_duplicate").default(0),
  success: boolean("success").notNull().default(false),
  errorMessage: text("error_message"),
  durationMs: integer("duration_ms"),
});

// Schemas d'insertion
export const insertOuaga3dImageAssetSchema = createInsertSchema(ouaga3dImageAssets).omit({
  id: true,
  addedAt: true,
});

export const insertOuaga3dSceneTileSchema = createInsertSchema(ouaga3dSceneTiles).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertOuaga3dReconstructionJobSchema = createInsertSchema(ouaga3dReconstructionJobs).omit({
  id: true,
  createdAt: true,
});

export const insertOuaga3dCoverageSchema = createInsertSchema(ouaga3dCoverage).omit({
  id: true,
});

export const insertOuaga3dSchedulerRunSchema = createInsertSchema(ouaga3dSchedulerRuns).omit({
  id: true,
});

// Types
export type InsertOuaga3dImageAsset = z.infer<typeof insertOuaga3dImageAssetSchema>;
export type Ouaga3dImageAsset = typeof ouaga3dImageAssets.$inferSelect;
export type InsertOuaga3dSceneTile = z.infer<typeof insertOuaga3dSceneTileSchema>;
export type Ouaga3dSceneTile = typeof ouaga3dSceneTiles.$inferSelect;
export type InsertOuaga3dReconstructionJob = z.infer<typeof insertOuaga3dReconstructionJobSchema>;
export type Ouaga3dReconstructionJob = typeof ouaga3dReconstructionJobs.$inferSelect;
export type InsertOuaga3dCoverage = z.infer<typeof insertOuaga3dCoverageSchema>;
export type Ouaga3dCoverage = typeof ouaga3dCoverage.$inferSelect;
export type InsertOuaga3dSchedulerRun = z.infer<typeof insertOuaga3dSchedulerRunSchema>;
export type Ouaga3dSchedulerRun = typeof ouaga3dSchedulerRuns.$inferSelect;

// Type pour les statistiques de couverture
export type Ouaga3dStats = {
  totalImages: number;
  totalScenes: number;
  coveragePercent: number;
  lastUpdate: string | null;
  imagesBySource: Record<string, number>;
  jobsCompleted: number;
  jobsPending: number;
};

// ============================================================================
// SYSTÈME DE LIEUX VÉRIFIÉS (OpenStreetMap + Crowdsourced Verification)
// ============================================================================

// Table des lieux (pharmacies, restaurants, stations-service, marchés, boutiques)
export const places = pgTable("places", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  osmId: text("osm_id").notNull(), // OpenStreetMap ID
  osmType: text("osm_type").notNull(), // node, way, relation
  placeType: text("place_type").notNull(), // pharmacy, restaurant, fuel, marketplace, shop
  name: text("name").notNull(),
  latitude: decimal("latitude", { precision: 10, scale: 7 }).notNull(),
  longitude: decimal("longitude", { precision: 10, scale: 7 }).notNull(),
  address: text("address"),
  quartier: text("quartier"),
  ville: text("ville"),
  region: text("region"),
  telephone: text("telephone"),
  email: text("email"),
  website: text("website"),
  horaires: text("horaires"),
  imageUrl: text("image_url"), // URL de l'image (source externe ou stockée)
  tags: jsonb("tags"), // All OSM tags for this place
  // Nouveaux champs pour la migration OSM
  source: text("source").notNull().default("OSM"), // OSM, COMMUNAUTE, OFFICIEL
  confidenceScore: decimal("confidence_score", { precision: 3, scale: 2 }).notNull().default("0.5"), // 0.0 - 1.0
  confirmations: integer("confirmations").notNull().default(0),
  reports: integer("reports").notNull().default(0),
  verificationStatus: text("verification_status").notNull().default("pending"), // pending, verified, needs_review
  lastSyncedAt: timestamp("last_synced_at").notNull().defaultNow(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => ({
  osmIdTypeIdx: uniqueIndex("places_osm_id_type_idx").on(table.osmId, table.osmType),
  placeTypeIdx: index("places_place_type_idx").on(table.placeType),
  villeIdx: index("places_ville_idx").on(table.ville),
  regionIdx: index("places_region_idx").on(table.region),
  verificationStatusIdx: index("places_verification_status_idx").on(table.verificationStatus),
  sourceIdx: index("places_source_idx").on(table.source),
  communityMapIdx: index("places_community_map_idx").on(table.source, table.latitude, table.longitude),
}));

// Table des vérifications de lieux (confirmations et signalements)
export const placeVerifications = pgTable("place_verifications", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  placeId: text("place_id").notNull().references(() => places.id, { onDelete: "cascade" }),
  userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
  action: text("action").notNull(), // confirm, report
  comment: text("comment"),
  ipAddress: text("ip_address"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => ({
  placeIdIdx: index("place_verifications_place_id_idx").on(table.placeId),
  userIdIdx: index("place_verifications_user_id_idx").on(table.userId),
  ipIdx: index("place_verifications_ip_idx").on(table.ipAddress),
}));

export const communityPlaceSubmissionStatuses = [
  "PENDING",
  "NEEDS_INFO",
  "REJECTED",
  "PUBLISHED",
] as const;

export const communityPlaceSubmissions = pgTable("community_place_submissions", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
  isOwner: boolean("is_owner").notNull().default(false),
  placeType: text("place_type").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  address: text("address"),
  ville: text("ville"),
  quartier: text("quartier"),
  region: text("region"),
  latitude: decimal("latitude", { precision: 10, scale: 7 }),
  longitude: decimal("longitude", { precision: 10, scale: 7 }),
  telephone: text("telephone"),
  whatsapp: text("whatsapp"),
  facebookUrl: text("facebook_url"),
  website: text("website"),
  email: text("email"),
  imageUrl: text("image_url"),
  horaires: text("horaires"),
  services: text("services"),
  practicalInfo: text("practical_info"),
  status: text("status").notNull().default("PENDING"),
  reviewNote: text("review_note"),
  reviewedBy: text("reviewed_by").references(() => users.id, { onDelete: "set null" }),
  reviewedAt: timestamp("reviewed_at"),
  publishedPlaceId: text("published_place_id").references(() => places.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => [
  index("community_place_submissions_status_created_idx").on(table.status, table.createdAt),
  index("community_place_submissions_user_created_idx").on(table.userId, table.createdAt),
  index("community_place_submissions_place_name_idx").on(table.placeType, table.ville, table.name),
]);

// Offres concrètes publiées par une source identifiable. Une offre n'est jamais
// transformée automatiquement en lieu : placeId est uniquement une association.
export const offers = pgTable("offers", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  title: text("title").notNull(),
  description: text("description").notNull(),
  category: text("category").notNull(),
  placeId: text("place_id").references(() => places.id, { onDelete: "set null" }),
  sourceUserId: text("source_user_id").references(() => users.id, { onDelete: "set null" }),
  sourceType: text("source_type").notNull().default("USER"),
  sourceName: text("source_name"),
  price: integer("price"),
  currency: text("currency").notNull().default("XOF"),
  zone: text("zone"),
  publishedAt: timestamp("published_at").defaultNow(),
  startsAt: timestamp("starts_at"),
  endsAt: timestamp("ends_at"),
  availability: text("availability"),
  phone: text("phone"),
  whatsapp: text("whatsapp"),
  sourceUrl: text("source_url"),
  mediaUrl: text("media_url"),
  collectedAt: timestamp("collected_at").defaultNow(),
  status: text("status").notNull().default("PENDING"),
  confidenceScore: decimal("confidence_score", { precision: 3, scale: 2 }).notNull().default("0.50"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  index("offers_category_idx").on(table.category),
  index("offers_place_id_idx").on(table.placeId),
  index("offers_status_idx").on(table.status),
  index("offers_ends_at_idx").on(table.endsAt),
  index("offers_source_type_idx").on(table.sourceType),
]);

// Une action citoyenne est une indication de contexte, jamais une vérité
// automatique. Les contradictions sont agrégées et affichées comme "À confirmer".
export const practicalConfirmations = pgTable("practical_confirmations", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  offerId: text("offer_id").references(() => offers.id, { onDelete: "cascade" }),
  signalementId: text("signalement_id").references(() => signalements.id, { onDelete: "cascade" }),
  action: text("action").notNull(),
  comment: text("comment"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  uniqueIndex("practical_confirmations_offer_user_action_idx").on(table.offerId, table.userId, table.action),
  uniqueIndex("practical_confirmations_signalement_user_action_idx").on(table.signalementId, table.userId, table.action),
  index("practical_confirmations_offer_id_idx").on(table.offerId),
  index("practical_confirmations_signalement_id_idx").on(table.signalementId),
]);

// Schemas d'insertion pour les lieux
export const insertPlaceSchema = createInsertSchema(places, {
  latitude: z.union([z.string(), z.number()]).transform(val => String(val)),
  longitude: z.union([z.string(), z.number()]).transform(val => String(val)),
}).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  confirmations: true,
  reports: true,
  verificationStatus: true,
});

export const insertPlaceVerificationSchema = createInsertSchema(placeVerifications).omit({
  id: true,
  createdAt: true,
});

export const insertCommunityPlaceSubmissionSchema = createInsertSchema(communityPlaceSubmissions).omit({
  id: true,
  userId: true,
  status: true,
  reviewNote: true,
  reviewedBy: true,
  reviewedAt: true,
  publishedPlaceId: true,
  createdAt: true,
  updatedAt: true,
});

export const insertOfferSchema = createInsertSchema(offers, {
  title: z.string().min(3).max(160),
  description: z.string().min(3).max(4000),
  category: z.string().min(2).max(80),
  price: z.union([z.number().int().nonnegative(), z.string().regex(/^\d+$/)]).optional().nullable(),
  sourceType: z.enum(["INTERNAL", "OFFICIAL", "EXTERNAL", "RSS", "USER"]).optional(),
  status: z.enum(["ACTIVE", "EXPIRED", "CANCELLED", "PENDING", "UNVERIFIED"]).optional(),
  sourceUrl: z.string().url().optional().nullable(),
  startsAt: z.coerce.date().optional().nullable(),
  endsAt: z.coerce.date().optional().nullable(),
}).omit({
  id: true,
  sourceUserId: true,
  publishedAt: true,
  collectedAt: true,
  confidenceScore: true,
  createdAt: true,
  updatedAt: true,
});

export const insertPracticalConfirmationSchema = createInsertSchema(practicalConfirmations, {
  action: z.enum(["confirm", "report", "contest"]),
}).omit({
  id: true,
  userId: true,
  createdAt: true,
});

// Types pour les lieux
export type InsertPlace = z.infer<typeof insertPlaceSchema>;
export type Place = typeof places.$inferSelect;
export type InsertPlaceVerification = z.infer<typeof insertPlaceVerificationSchema>;
export type PlaceVerification = typeof placeVerifications.$inferSelect;
export type InsertCommunityPlaceSubmission = z.infer<typeof insertCommunityPlaceSubmissionSchema>;
export type CommunityPlaceSubmission = typeof communityPlaceSubmissions.$inferSelect;
export type InsertOffer = z.infer<typeof insertOfferSchema>;
export type Offer = typeof offers.$inferSelect;
export type InsertPracticalConfirmation = z.infer<typeof insertPracticalConfirmationSchema>;
export type PracticalConfirmation = typeof practicalConfirmations.$inferSelect;

// Enum pour les types de lieux
export const PlaceTypes = {
  PHARMACY: "pharmacy",
  RESTAURANT: "restaurant",
  FUEL: "fuel",
  MARKETPLACE: "marketplace",
  SHOP: "shop",
} as const;

export type PlaceType = typeof PlaceTypes[keyof typeof PlaceTypes];

// Enum pour les statuts de vérification
export const VerificationStatuses = {
  PENDING: "pending",
  VERIFIED: "verified",
  NEEDS_REVIEW: "needs_review",
} as const;

export type VerificationStatus = typeof VerificationStatuses[keyof typeof VerificationStatuses];

// Enum pour les sources de données
export const DataSources = {
  OSM: "OSM",
  COMMUNAUTE: "COMMUNAUTE", 
  OFFICIEL: "OFFICIEL",
} as const;

export type DataSource = typeof DataSources[keyof typeof DataSources];

export const offerStatuses = ["ACTIVE", "EXPIRED", "CANCELLED", "PENDING", "UNVERIFIED"] as const;
export type OfferStatus = typeof offerStatuses[number];

export const offerSourceTypes = ["INTERNAL", "OFFICIAL", "EXTERNAL", "RSS", "USER"] as const;
export type OfferSourceType = typeof offerSourceTypes[number];

export const practicalConfirmationActions = ["confirm", "report", "contest"] as const;
export type PracticalConfirmationAction = typeof practicalConfirmationActions[number];

export const signalTypes = [
  "route_bloquee",
  "travaux",
  "inondation",
  "embouteillage",
  "acces_difficile",
  "etablissement_ferme",
  "service_indisponible",
  "information_contestee",
  "mobile_money_retrait",
  "mobile_money_depot",
  "mobile_money_liquidite",
  "autre",
] as const;
export type SignalType = typeof signalTypes[number];

// Push Notifications - Preferences (nouvelle table pour préférences utilisateur)
export const notificationPreferences = pgTable("notification_preferences", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }).unique(),
  securityAlerts: boolean("security_alerts").default(true).notNull(),
  weatherAlerts: boolean("weather_alerts").default(true).notNull(),
  pharmacyUpdates: boolean("pharmacy_updates").default(false).notNull(),
  generalNews: boolean("general_news").default(false).notNull(),
  radiusKm: integer("radius_km").default(50),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const insertNotificationPreferencesSchema = createInsertSchema(notificationPreferences).omit({
  id: true,
  updatedAt: true,
});

export type InsertNotificationPreferences = z.infer<typeof insertNotificationPreferencesSchema>;
export type NotificationPreferences = typeof notificationPreferences.$inferSelect;

// ============================================================================
// EXPÉRIENCE DU LIEU — présence opt-in et contributions modérées
// ============================================================================

export const placeExperienceVisitStatuses = [
  "observing",
  "eligible",
  "checked_in",
  "deferred",
  "closed",
] as const;
export type PlaceExperienceVisitStatus = typeof placeExperienceVisitStatuses[number];

export const placeExperiencePerceptions = ["SAFE", "UNCERTAIN", "UNSAFE"] as const;
export type PlaceExperiencePerception = typeof placeExperiencePerceptions[number];

export const placeExperienceCandidateStatuses = [
  "PENDING",
  "APPROVED",
  "REJECTED",
  "DUPLICATE",
] as const;
export type PlaceExperienceCandidateStatus = typeof placeExperienceCandidateStatuses[number];

export const placeExperienceConsents = pgTable("place_experience_consents", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }).unique(),
  enabled: boolean("enabled").notNull().default(false),
  locationPermissionGranted: boolean("location_permission_granted").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => [
  index("place_experience_consents_user_idx").on(table.userId),
]);

export const placeExperienceSettings = pgTable("place_experience_settings", {
  id: text("id").primaryKey().default("default"),
  enabled: boolean("enabled").notNull().default(true),
  dwellThresholdSeconds: integer("dwell_threshold_seconds").notNull().default(900),
  radiusMeters: integer("radius_meters").notNull().default(75),
  maxSpeedMps: decimal("max_speed_mps", { precision: 6, scale: 2 }).notNull().default("2.00"),
  minAccuracyMeters: integer("min_accuracy_meters").notNull().default(100),
  maxObservationGapSeconds: integer("max_observation_gap_seconds").notNull().default(600),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const placeExperienceCandidates = pgTable("place_experience_candidates", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  associatedPlaceId: text("associated_place_id").references(() => places.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  category: text("category").notNull(),
  description: text("description"),
  latitude: decimal("latitude", { precision: 10, scale: 7 }).notNull(),
  longitude: decimal("longitude", { precision: 10, scale: 7 }).notNull(),
  mediaUrl: text("media_url"),
  source: text("source").notNull().default("PLACE_EXPERIENCE"),
  status: text("status").notNull().default("PENDING"),
  moderationNote: text("moderation_note"),
  moderatedAt: timestamp("moderated_at"),
  moderatedBy: text("moderated_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => [
  index("place_experience_candidates_user_idx").on(table.userId, table.createdAt),
  index("place_experience_candidates_status_idx").on(table.status, table.createdAt),
  index("place_experience_candidates_location_idx").on(table.latitude, table.longitude),
]);

export const placeExperienceVisits = pgTable("place_experience_visits", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  placeId: text("place_id").references(() => places.id, { onDelete: "set null" }),
  candidateId: text("candidate_id").references(() => placeExperienceCandidates.id, { onDelete: "set null" }),
  startedAt: timestamp("started_at").notNull(),
  lastSeenAt: timestamp("last_seen_at").notNull(),
  estimatedDurationSeconds: integer("estimated_duration_seconds").notNull().default(0),
  lastLatitude: decimal("last_latitude", { precision: 10, scale: 7 }),
  lastLongitude: decimal("last_longitude", { precision: 10, scale: 7 }),
  lastAccuracyMeters: decimal("last_accuracy_meters", { precision: 8, scale: 2 }),
  lastSpeedMps: decimal("last_speed_mps", { precision: 8, scale: 2 }),
  status: text("status").notNull().default("observing"),
  checkInTriggeredAt: timestamp("check_in_triggered_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => [
  index("place_experience_visits_user_status_idx").on(table.userId, table.status),
  index("place_experience_visits_user_place_idx").on(table.userId, table.placeId),
  index("place_experience_visits_last_seen_idx").on(table.lastSeenAt),
  uniqueIndex("place_experience_visits_active_user_place_idx")
    .on(table.userId, table.placeId)
    .where(sql`${table.status} in ('observing', 'eligible')`),
]);

export const placeExperiences = pgTable("place_experiences", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  visitId: text("visit_id").references(() => placeExperienceVisits.id, { onDelete: "set null" }),
  userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
  placeId: text("place_id").references(() => places.id, { onDelete: "set null" }),
  candidateId: text("candidate_id").references(() => placeExperienceCandidates.id, { onDelete: "set null" }),
  perception: text("perception").notNull(),
  reasonCodes: text("reason_codes").array(),
  comment: text("comment"),
  processingStatus: text("processing_status").notNull().default("recorded"),
  anonymizedAt: timestamp("anonymized_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  uniqueIndex("place_experiences_visit_user_idx").on(table.visitId, table.userId),
  index("place_experiences_place_idx").on(table.placeId, table.createdAt),
  index("place_experiences_user_idx").on(table.userId, table.createdAt),
]);

export const insertPlaceExperienceConsentSchema = createInsertSchema(placeExperienceConsents).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertPlaceExperienceCandidateSchema = createInsertSchema(placeExperienceCandidates, {
  name: z.string().trim().min(2).max(160),
  category: z.string().trim().min(2).max(80),
  description: z.string().trim().max(1000).optional().nullable(),
  latitude: z.coerce.number().finite().min(-90).max(90).transform((value) => String(value)),
  longitude: z.coerce.number().finite().min(-180).max(180).transform((value) => String(value)),
  mediaUrl: z.string().url().max(2000).optional().nullable(),
}).omit({
  id: true,
  source: true,
  status: true,
  moderationNote: true,
  moderatedAt: true,
  moderatedBy: true,
  createdAt: true,
  updatedAt: true,
});

export const insertPlaceExperienceVisitSchema = createInsertSchema(placeExperienceVisits).omit({
  id: true,
  estimatedDurationSeconds: true,
  status: true,
  checkInTriggeredAt: true,
  createdAt: true,
  updatedAt: true,
});

export const insertPlaceExperienceSchema = createInsertSchema(placeExperiences, {
  perception: z.enum(placeExperiencePerceptions),
  reasonCodes: z.array(z.string().trim().min(1).max(50)).max(8).optional().nullable(),
  comment: z.string().trim().max(1000).optional().nullable(),
}).omit({
  id: true,
  userId: true,
  processingStatus: true,
  anonymizedAt: true,
  createdAt: true,
});

export type InsertPlaceExperienceConsent = z.infer<typeof insertPlaceExperienceConsentSchema>;
export type PlaceExperienceConsent = typeof placeExperienceConsents.$inferSelect;
export type InsertPlaceExperienceCandidate = z.infer<typeof insertPlaceExperienceCandidateSchema>;
export type PlaceExperienceCandidate = typeof placeExperienceCandidates.$inferSelect;
export type InsertPlaceExperienceVisit = z.infer<typeof insertPlaceExperienceVisitSchema>;
export type PlaceExperienceVisit = typeof placeExperienceVisits.$inferSelect;
export type InsertPlaceExperience = z.infer<typeof insertPlaceExperienceSchema>;
export type PlaceExperience = typeof placeExperiences.$inferSelect;

// ============================================
// PAGES FACEBOOK CONNECTÉES (BURKINA PRATIQUE)
// ============================================
export const facebookConnectedPages = pgTable("facebook_connected_pages", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  pageId: text("page_id").notNull().unique(),
  pageName: text("page_name").notNull(),
  pageUrl: text("page_url"),
  category: text("category"),
  metaUserId: text("meta_user_id"),
  encryptedAccessToken: text("encrypted_access_token").notNull(),
  connectedByUserId: text("connected_by_user_id").references(() => users.id, { onDelete: "set null" }),
  isActive: boolean("is_active").notNull().default(true),
  lastSyncedAt: timestamp("last_synced_at"),
  lastSyncError: text("last_sync_error"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => [
  index("facebook_connected_pages_active_idx").on(table.isActive, table.updatedAt),
  index("facebook_connected_pages_user_idx").on(table.connectedByUserId),
  index("facebook_connected_pages_meta_user_idx").on(table.metaUserId),
]);

export type FacebookConnectedPage = typeof facebookConnectedPages.$inferSelect;
export type InsertFacebookConnectedPage = typeof facebookConnectedPages.$inferInsert;