import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { Link } from "wouter";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/hooks/useAuth";
import { apiRequest } from "@/lib/queryClient";

type ConnectedFacebookPage = {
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

type FacebookStatusResponse = {
  configured: boolean;
  appIdFormatValid: boolean;
  callbackUrl: string;
  schemaAvailable: boolean;
  pages: ConnectedFacebookPage[];
};

type FeedbackState = {
  kind: "success" | "warning" | "error";
  message: string;
} | null;

function formatSyncDate(value: string | null): string {
  if (!value) return "jamais synchronisée";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "date inconnue";
  return date.toLocaleString("fr-FR", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function FacebookSourcesPanel() {
  const queryClient = useQueryClient();
  const { user, isAuthenticated } = useAuth();
  const [feedback, setFeedback] = useState<FeedbackState>(null);
  const [copiedCallback, setCopiedCallback] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const fbStatus = params.get("fb_status");
    if (!fbStatus) return;

    if (fbStatus === "connected") {
      const count = Number.parseInt(params.get("fb_pages") || "0", 10);
      setFeedback({
        kind: "success",
        message:
          count > 1
            ? `${count} Pages Facebook connectées. Leurs publications apparaissent maintenant dans les recherches Burkina Pratique.`
            : "Page Facebook connectée. Ses publications apparaissent maintenant dans les recherches Burkina Pratique.",
      });
      void queryClient.invalidateQueries({ queryKey: ["/api/pratique/facebook/status"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/pratique/public-sources"] });
    } else if (fbStatus === "no_pages") {
      setFeedback({
        kind: "warning",
        message:
          "Connexion réussie, mais aucune Page Facebook gérée par ce compte n'a été autorisée. Sélectionnez au moins une Page lors de l'autorisation Meta.",
      });
    } else if (fbStatus === "error") {
      const reason = params.get("fb_reason") || "La connexion Facebook a échoué.";
      setFeedback({
        kind: "error",
        message: reason,
      });
    }

    params.delete("fb_status");
    params.delete("fb_pages");
    params.delete("fb_reason");
    const nextSearch = params.toString();
    const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}${window.location.hash}`;
    window.history.replaceState({}, "", nextUrl);
  }, [queryClient]);

  const { data: status, isLoading } = useQuery<FacebookStatusResponse>({
    queryKey: ["/api/pratique/facebook/status"],
    queryFn: async () => {
      const response = await fetch("/api/pratique/facebook/status", {
        credentials: "include",
      });
      if (!response.ok) {
        throw new Error("Impossible de charger l'état Facebook");
      }
      return response.json();
    },
    staleTime: 60 * 1000,
    retry: false,
  });

  const syncMutation = useMutation({
    mutationFn: async () => {
      const response = await apiRequest("POST", "/api/pratique/facebook/sync");
      return response.json() as Promise<{ syncedPages: number; itemCount: number }>;
    },
    onSuccess: (result) => {
      setFeedback({
        kind: "success",
        message: `Synchronisation terminée : ${result.itemCount} publication${result.itemCount > 1 ? "s" : ""} récupérée${result.itemCount > 1 ? "s" : ""} depuis ${result.syncedPages} Page${result.syncedPages > 1 ? "s" : ""}.`,
      });
      void queryClient.invalidateQueries({ queryKey: ["/api/pratique/facebook/status"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/pratique/public-sources"] });
    },
    onError: (error) => {
      setFeedback({
        kind: "error",
        message: error instanceof Error ? error.message : "Échec de la synchronisation Facebook.",
      });
    },
  });

  const disconnectMutation = useMutation({
    mutationFn: async (pageId: string) => {
      await apiRequest("DELETE", `/api/pratique/facebook/pages/${encodeURIComponent(pageId)}`);
    },
    onSuccess: () => {
      setFeedback({
        kind: "success",
        message: "Page Facebook déconnectée.",
      });
      void queryClient.invalidateQueries({ queryKey: ["/api/pratique/facebook/status"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/pratique/public-sources"] });
    },
    onError: (error) => {
      setFeedback({
        kind: "error",
        message: error instanceof Error ? error.message : "Impossible de déconnecter cette Page.",
      });
    },
  });

  const handleCopyCallback = async () => {
    if (!status?.callbackUrl || typeof navigator === "undefined" || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(status.callbackUrl);
      setCopiedCallback(true);
      setTimeout(() => setCopiedCallback(false), 2000);
    } catch {
      // Ignore clipboard permission denial
    }
  };

  const pages = status?.pages || [];
  const isPrivileged = user?.role === "admin" || user?.role === "moderator";
  const canStartOAuth = Boolean(status?.configured && status?.appIdFormatValid && status?.schemaAvailable);

  return (
    <Card className="mt-10 border-sky-900/15 bg-background/90" data-testid="facebook-sources-panel">
      <CardHeader className="pb-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-sky-700 dark:text-sky-300">
              Pages Facebook autorisées
            </p>
            <CardTitle className="mt-1 text-xl text-emerald-950 dark:text-emerald-50">
              Offres et prestations publiées sur Facebook
            </CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">
              Connectez une Page Facebook que vous administrez pour rendre ses offres de services recherchables dans Burkina Pratique.
            </p>
          </div>
          <Badge variant="outline" className="w-fit border-sky-700/20 bg-sky-50/70 text-sky-900 dark:bg-sky-950/30 dark:text-sky-200">
            {isLoading
              ? "Vérification…"
              : pages.length > 0
                ? `${pages.length} Page${pages.length > 1 ? "s" : ""} connectée${pages.length > 1 ? "s" : ""}`
                : "Aucune Page connectée"}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {feedback ? (
          <div
            role="status"
            className={`flex items-start gap-2.5 rounded-xl border p-3 text-sm ${
              feedback.kind === "success"
                ? "border-emerald-300/70 bg-emerald-50/80 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-100"
                : feedback.kind === "warning"
                  ? "border-amber-300/70 bg-amber-50/80 text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100"
                  : "border-rose-300/70 bg-rose-50/80 text-rose-950 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-100"
            }`}
            data-testid="facebook-oauth-feedback"
          >
            {feedback.kind === "success" ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
        ) : null}

        {status && status.configured && !status.appIdFormatValid ? (
          <div className="rounded-xl border border-amber-300/70 bg-amber-50/70 p-3 text-xs leading-5 text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100">
            <strong>Format d&apos;App ID invalide :</strong> le secret FACEBOOK_CLIENT_ID doit contenir uniquement les chiffres de l&apos;Identifiant de l&apos;app dans Meta for Developers (sans espace ni clé secrète).
          </div>
        ) : null}

        {status && !status.configured ? (
          <div className="rounded-xl border border-amber-300/70 bg-amber-50/70 p-3 text-xs leading-5 text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100">
            Les secrets FACEBOOK_CLIENT_ID et FACEBOOK_CLIENT_SECRET doivent être configurés sur le serveur pour activer la connexion Facebook.
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2.5">
          {isAuthenticated ? (
            <>
              <Button
                type="button"
                size="sm"
                disabled={!canStartOAuth}
                onClick={() => {
                  window.location.href = "/api/auth/facebook/start?returnTo=/burkina-pratique";
                }}
                className="gap-2 bg-sky-700 text-white hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-700"
                data-testid="button-connect-facebook-page"
              >
                <Link2 className="h-4 w-4" />
                Connecter une Page Facebook
              </Button>
              {pages.length > 0 ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={syncMutation.isPending}
                  onClick={() => syncMutation.mutate()}
                  className="gap-2"
                  data-testid="button-sync-facebook-pages"
                >
                  {syncMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <RefreshCw className="h-4 w-4" />
                  )}
                  Actualiser les publications
                </Button>
              ) : null}
            </>
          ) : (
            <Button asChild size="sm" variant="outline" className="gap-2" data-testid="button-login-for-facebook">
              <Link href="/connexion?redirect=/burkina-pratique">
                <Link2 className="h-4 w-4" />
                Se connecter pour lier une Page Facebook
              </Link>
            </Button>
          )}
        </div>

        {pages.length > 0 ? (
          <div className="grid gap-2.5 sm:grid-cols-2">
            {pages.map((page) => {
              const canDisconnect =
                isAuthenticated &&
                (isPrivileged || (page.connectedByUserId && page.connectedByUserId === user?.id));

              return (
                <div
                  key={page.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-border/70 bg-card/70 p-3"
                  data-testid={`connected-facebook-page-${page.pageId}`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-semibold">{page.pageName}</p>
                      {page.pageUrl ? (
                        <a
                          href={page.pageUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-sky-700 hover:underline dark:text-sky-300"
                          aria-label={`Ouvrir ${page.pageName} sur Facebook`}
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      ) : null}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {page.category ? `${page.category} · ` : ""}
                      Sync : {formatSyncDate(page.lastSyncedAt)}
                    </p>
                    {page.lastSyncError ? (
                      <p className="text-xs text-amber-700 dark:text-amber-300">
                        Erreur de lecture : {page.lastSyncError}
                      </p>
                    ) : null}
                  </div>
                  {canDisconnect ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={disconnectMutation.isPending}
                      onClick={() => disconnectMutation.mutate(page.pageId)}
                      aria-label={`Déconnecter ${page.pageName}`}
                      className="shrink-0 text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : null}

        {status?.callbackUrl ? (
          <div className="rounded-xl border border-border/60 bg-muted/40 p-3 text-xs text-muted-foreground">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="font-medium text-foreground">
                  URI de redirection OAuth à autoriser dans Meta for Developers
                </p>
                <p className="mt-1 break-all font-mono text-[11px]">{status.callbackUrl}</p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void handleCopyCallback()}
                className="w-fit shrink-0 gap-1.5"
              >
                {copiedCallback ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedCallback ? "Copié" : "Copier l'URI"}
              </Button>
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
