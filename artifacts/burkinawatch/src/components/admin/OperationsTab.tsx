import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  MapPin,
  Fuel,
  Database,
  Box,
  Newspaper,
  RefreshCw,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Play,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { adminFetch } from "./adminTypes";

interface OperationsStatus {
  places: { total?: number; byType?: Record<string, number> } | null;
  migration: Record<string, unknown> | null;
  stations: { total?: number; lastUpdated?: string } | null;
  checkedAt: string;
}

interface OperationAction {
  key: string;
  title: string;
  description: string;
  endpoint: string;
  icon: typeof MapPin;
  badge: string;
}

const OPERATIONS: OperationAction[] = [
  {
    key: "places-sync",
    title: "Synchroniser les lieux OSM",
    description: "Lance la synchronisation complète des pharmacies, hôpitaux, banques, restaurants et gares depuis OpenStreetMap.",
    endpoint: "/api/places/sync",
    icon: MapPin,
    badge: "Arrière-plan",
  },
  {
    key: "stations-refresh",
    title: "Actualiser les stations-service",
    description: "Rafraîchit l'horodatage et les statistiques du catalogue des stations-service BurkinaWatch.",
    endpoint: "/api/stations/refresh",
    icon: Fuel,
    badge: "Rapide",
  },
  {
    key: "stations-sync-extended",
    title: "Synchronisation étendue des stations",
    description: "Lance une synchronisation étendue des stations-service depuis OpenStreetMap / Overpass.",
    endpoint: "/api/stations/sync-extended",
    icon: Fuel,
    badge: "Arrière-plan",
  },
  {
    key: "places-migrate",
    title: "Migrer les lieux statiques",
    description: "Synchronise les catalogues statiques vérifiés vers la table unifiée des lieux en base de données.",
    endpoint: "/api/places/migrate",
    icon: Database,
    badge: "Base de données",
  },
  {
    key: "ouaga3d-ingestion",
    title: "Ingestion Ouaga3D",
    description: "Déclenche manuellement le pipeline d'ingestion et de couverture 3D pour Ouagadougou.",
    endpoint: "/api/ouaga3d/trigger-ingestion",
    icon: Box,
    badge: "Ouaga3D",
  },
  {
    key: "bulletin-refresh",
    title: "Rafraîchir le Bulletin Citoyen",
    description: "Vide le cache RSS et recharge immédiatement les derniers articles du Bulletin Citoyen.",
    endpoint: "/api/bulletin-citoyen/refresh",
    icon: Newspaper,
    badge: "RSS",
  },
];

export default function OperationsTab() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [results, setResults] = useState<Record<string, { ok: boolean; message: string; at: string }>>({});
  const [runningKey, setRunningKey] = useState<string | null>(null);

  const { data: status, isLoading, refetch } = useQuery<OperationsStatus>({
    queryKey: ["/api/admin/operations/status"],
    queryFn: () => adminFetch<OperationsStatus>("/api/admin/operations/status"),
    staleTime: 20_000,
  });

  const triggerOperation = useMutation({
    mutationFn: async (op: OperationAction) => {
      setRunningKey(op.key);
      const data = await adminFetch<Record<string, unknown>>(op.endpoint, { method: "POST" });
      return { op, data };
    },
    onSuccess: ({ op, data }) => {
      const message =
        typeof data?.message === "string"
          ? data.message
          : "Opération déclenchée avec succès.";
      setResults((prev) => ({
        ...prev,
        [op.key]: { ok: true, message, at: new Date().toLocaleTimeString("fr-FR") },
      }));
      toast({ title: op.title, description: message });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/operations/status"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/audit-logs"] });
    },
    onError: (err: Error, op) => {
      setResults((prev) => ({
        ...prev,
        [op.key]: { ok: false, message: err.message, at: new Date().toLocaleTimeString("fr-FR") },
      }));
      toast({ title: `Échec : ${op.title}`, description: err.message, variant: "destructive" });
    },
    onSettled: () => {
      setRunningKey(null);
    },
  });

  return (
    <div className="space-y-6">
      {/* Live Status Summary */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <div>
            <CardTitle>État des catalogues & synchronisations</CardTitle>
            <CardDescription>
              Toutes les opérations ci-dessous sont réservées aux administrateurs et journalisées dans l'audit.
            </CardDescription>
          </div>
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            <RefreshCw className="mr-2 h-4 w-4" /> Vérifier l'état
          </Button>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Chargement de l'état système…
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">Lieux en base</p>
                <p className="mt-1 text-xl font-bold">{status?.places?.total ?? "—"}</p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">Stations-service catalogue</p>
                <p className="mt-1 text-xl font-bold">{status?.stations?.total ?? "—"}</p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">Dernière vérification</p>
                <p className="mt-1 text-sm font-medium">
                  {status?.checkedAt ? new Date(status.checkedAt).toLocaleString("fr-FR") : "—"}
                </p>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Action Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {OPERATIONS.map((op) => {
          const Icon = op.icon;
          const isRunning = runningKey === op.key;
          const lastResult = results[op.key];

          return (
            <Card key={op.key} className="flex flex-col justify-between">
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Icon className="h-5 w-5 text-primary" />
                    <CardTitle className="text-base">{op.title}</CardTitle>
                  </div>
                  <Badge variant="outline">{op.badge}</Badge>
                </div>
                <CardDescription className="pt-1 text-xs leading-relaxed">
                  {op.description}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {lastResult && (
                  <div
                    className={`flex items-start gap-2 rounded-md border p-2.5 text-xs ${
                      lastResult.ok
                        ? "border-emerald-200 bg-emerald-50/60 text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200"
                        : "border-red-200 bg-red-50/60 text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200"
                    }`}
                  >
                    {lastResult.ok ? (
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
                    ) : (
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
                    )}
                    <div>
                      <p>{lastResult.message}</p>
                      <p className="mt-0.5 opacity-75">À {lastResult.at}</p>
                    </div>
                  </div>
                )}

                <Button
                  className="w-full"
                  size="sm"
                  disabled={triggerOperation.isPending}
                  onClick={() => triggerOperation.mutate(op)}
                  data-testid={`button-op-${op.key}`}
                >
                  {isRunning ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <Play className="mr-2 h-4 w-4" />
                  )}
                  Exécuter
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
