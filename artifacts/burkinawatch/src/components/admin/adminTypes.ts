export interface AdminOverviewData {
  kpis: {
    totalUsers: number;
    onlineUsers: number;
    adminCount: number;
    moderatorCount: number;
    newUsersLast7Days: number;
    totalSignalements: number;
    pendingSignalements: number;
    inProgressSignalements: number;
    resolvedSignalements: number;
    rejectedSignalements: number;
    sosCount: number;
    panicAlertsCount: number;
    panicAlertsLast24h: number;
    activeProtectedTrips: number;
    totalPlaces: number;
    totalOffers: number;
    pendingOffers: number;
    pendingPlaceContributions: number;
    pendingPlaceExperienceCandidates: number;
  };
  byStatus: Array<{ status: string; count: number }>;
  byCategory: Array<{ category: string; count: number }>;
  topZones: Array<{ zone: string; count: number }>;
  trends: Array<{
    date: string;
    signalements: number;
    sos: number;
    resolved: number;
    users: number;
  }>;
}

export interface AdminUserItem {
  id: string;
  email: string | null;
  firstName: string | null;
  lastName: string | null;
  telephone: string | null;
  ville: string | null;
  role: string | null;
  isAnonymous: boolean;
  authProvider: string | null;
  userPoints: number;
  userLevel: string;
  createdAt: string | null;
  updatedAt: string | null;
  signalementsCount: number;
  activeMobileSessionsCount: number;
  isProtectedAdmin: boolean;
}

export interface AdminPanicAlertItem {
  id: string;
  userId: string;
  latitude: string;
  longitude: string;
  address: string | null;
  sentTo: string[];
  createdAt: string;
  userEmail: string | null;
  userPhone: string | null;
  userName: string | null;
}

export interface AdminOfferItem {
  id: string;
  title: string;
  description: string;
  category: string;
  zone: string | null;
  price: number | null;
  currency: string;
  sourceType: string;
  sourceName: string | null;
  status: string;
  createdAt: string;
}

export interface PlaceExperienceCandidateItem {
  id: string;
  name: string;
  category: string;
  description: string | null;
  latitude: string;
  longitude: string;
  status: string;
  moderationNote: string | null;
  createdAt: string;
}

export interface AdminAuditLogItem {
  id: string;
  userId: string | null;
  action: string;
  resourceType: string | null;
  resourceId: string | null;
  details: Record<string, unknown> | null;
  ipAddress: string | null;
  userAgent: string | null;
  severity: string | null;
  createdAt: string;
  userEmail: string | null;
  userName: string | null;
}

export interface AdminModerationLogItem {
  id: string;
  userId: string;
  contentType: string;
  content: string;
  severity: string;
  isApproved: boolean;
  flaggedWords: string[] | null;
  reason: string | null;
  suggestion: string | null;
  createdAt: string;
}

export async function adminFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    credentials: "include",
    cache: "no-store",
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const message =
      body?.error ||
      body?.message ||
      `Erreur HTTP ${response.status}`;
    throw new Error(message);
  }

  return response.json() as Promise<T>;
}

export async function downloadAdminCsv(url: string, fallbackFilename: string): Promise<void> {
  const response = await fetch(url, {
    credentials: "include",
  });

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const message =
      body?.error ||
      body?.message ||
      `Erreur HTTP ${response.status}`;
    throw new Error(message);
  }

  const disposition = response.headers.get("content-disposition") ?? "";
  const filenameMatch = disposition.match(/filename="([^"]+)"/i);
  const filename = filenameMatch?.[1] || fallbackFilename;

  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(objectUrl);
}

export function downloadCsvFile(filename: string, rows: Array<Array<string | number | null | undefined>>) {
  const escapeCell = (value: string | number | null | undefined) => {
    const str = value == null ? "" : String(value);
    if (/[",\n;]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const csvContent = "\uFEFF" + rows.map((row) => row.map(escapeCell).join(";")).join("\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
