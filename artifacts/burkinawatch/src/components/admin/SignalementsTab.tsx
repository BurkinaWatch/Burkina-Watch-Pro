import { useEffect, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { fr } from "date-fns/locale";
import {
  Search,
  Trash2,
  MessageSquare,
  ShieldAlert,
  Loader2,
  AlertTriangle,
  MapPin,
  RefreshCw,
} from "lucide-react";
import type { Signalement } from "@shared/schema";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import CategoryBadge from "@/components/CategoryBadge";
import StatutBadge from "@/components/StatutBadge";
import VerificationBadge from "@/components/VerificationBadge";
import { useToast } from "@/hooks/use-toast";
import AdminPagination from "./AdminPagination";
import { adminFetch, type AdminPanicAlertItem } from "./adminTypes";

export default function SignalementsTab() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [statutFilter, setStatutFilter] = useState("all");
  const [sosFilter, setSosFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const [respondTarget, setRespondTarget] = useState<Signalement | null>(null);
  const [responseMessage, setResponseMessage] = useState("");
  const [responseNextStatus, setResponseNextStatus] = useState<string>("keep");
  const [deleteTarget, setDeleteTarget] = useState<Signalement | null>(null);

  const offset = (page - 1) * pageSize;
  const queryParams = new URLSearchParams();
  if (search.trim()) queryParams.set("search", search.trim());
  if (statutFilter !== "all") queryParams.set("statut", statutFilter);
  if (sosFilter === "sos") queryParams.set("isSOS", "true");
  if (sosFilter === "normal") queryParams.set("isSOS", "false");
  queryParams.set("limit", String(pageSize));
  queryParams.set("offset", String(offset));

  const {
    data: sigData,
    isLoading: sigLoading,
    isFetching: sigFetching,
    error: sigError,
    refetch: refetchSig,
  } = useQuery<{ signalements: Signalement[]; total: number }>({
    queryKey: ["/api/admin/signalements", search, statutFilter, sosFilter, page, pageSize],
    queryFn: () => adminFetch(`/api/admin/signalements?${queryParams.toString()}`),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });

  const totalSignalements = sigData?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalSignalements / pageSize));

  useEffect(() => {
    if (sigData && page > totalPages) {
      setPage(totalPages);
    }
  }, [sigData, page, totalPages]);

  const {
    data: panicData,
    isLoading: panicLoading,
    refetch: refetchPanic,
  } = useQuery<{ alerts: AdminPanicAlertItem[] }>({
    queryKey: ["/api/admin/panic-alerts"],
    queryFn: () => adminFetch("/api/admin/panic-alerts?limit=30"),
    staleTime: 15_000,
  });

  const updateStatusMutation = useMutation({
    mutationFn: ({ id, statut }: { id: string; statut: string }) =>
      adminFetch(`/api/admin/signalements/${id}/statut`, {
        method: "PATCH",
        body: JSON.stringify({ statut }),
      }),
    onSuccess: () => {
      toast({ title: "Statut mis à jour", description: "Le citoyen a été notifié et l'action a été auditée." });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/signalements"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/overview"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/audit-logs"] });
    },
    onError: (err: Error) => {
      toast({ title: "Erreur", description: err.message, variant: "destructive" });
    },
  });

  const respondMutation = useMutation({
    mutationFn: ({ id, message, nextStatus }: { id: string; message: string; nextStatus?: string }) =>
      adminFetch(`/api/admin/signalements/${id}/respond`, {
        method: "POST",
        body: JSON.stringify({
          message,
          ...(nextStatus && nextStatus !== "keep" ? { nextStatus } : {}),
        }),
      }),
    onSuccess: () => {
      toast({ title: "Réponse officielle publiée", description: "L'auteur du signalement a été notifié." });
      setRespondTarget(null);
      setResponseMessage("");
      setResponseNextStatus("keep");
      queryClient.invalidateQueries({ queryKey: ["/api/admin/signalements"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/overview"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/audit-logs"] });
    },
    onError: (err: Error) => {
      toast({ title: "Erreur", description: err.message, variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      adminFetch(`/api/admin/signalements/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast({ title: "Signalement supprimé", description: "La suppression a été enregistrée dans le journal d'audit." });
      setDeleteTarget(null);
      queryClient.invalidateQueries({ queryKey: ["/api/admin/signalements"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/overview"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/audit-logs"] });
    },
    onError: (err: Error) => {
      toast({ title: "Erreur", description: err.message, variant: "destructive" });
    },
  });

  const signalements = sigData?.signalements ?? [];
  const panicAlerts = panicData?.alerts ?? [];

  return (
    <div className="space-y-6">
      {/* Signalements Management */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>Gestion des signalements & SOS ({sigData?.total ?? 0})</CardTitle>
              <CardDescription>
                Filtrez, changez le statut, publiez une réponse officielle ou supprimez un signalement.
              </CardDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                refetchSig();
                refetchPanic();
              }}
              disabled={sigFetching}
            >
              <RefreshCw className={`mr-2 h-4 w-4 ${sigFetching ? "animate-spin" : ""}`} /> Actualiser
            </Button>
          </div>

          <div className="mt-4 flex flex-wrap gap-3">
            <div className="relative min-w-[220px] flex-1">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Rechercher par titre, description ou zone…"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="pl-9"
                data-testid="input-admin-signalements-search"
              />
            </div>

            <Select
              value={statutFilter}
              onValueChange={(value) => {
                setStatutFilter(value);
                setPage(1);
              }}
            >
              <SelectTrigger className="w-40">
                <SelectValue placeholder="Statut" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tous statuts</SelectItem>
                <SelectItem value="en_attente">En attente</SelectItem>
                <SelectItem value="en_cours">En cours</SelectItem>
                <SelectItem value="resolu">Résolu</SelectItem>
                <SelectItem value="rejete">Rejeté</SelectItem>
              </SelectContent>
            </Select>

            <Select
              value={sosFilter}
              onValueChange={(value) => {
                setSosFilter(value);
                setPage(1);
              }}
            >
              <SelectTrigger className="w-40">
                <SelectValue placeholder="Type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tous types</SelectItem>
                <SelectItem value="sos">SOS uniquement</SelectItem>
                <SelectItem value="normal">Signalements standards</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>

        <CardContent>
          {sigLoading ? (
            <div className="flex items-center justify-center py-10">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
              <span className="ml-2 text-sm text-muted-foreground">Chargement des signalements…</span>
            </div>
          ) : sigError ? (
            <div className="flex flex-col items-center gap-2 py-8 text-center text-destructive">
              <AlertTriangle className="h-6 w-6" />
              <p className="text-sm">{sigError instanceof Error ? sigError.message : "Erreur de chargement"}</p>
            </div>
          ) : signalements.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Aucun signalement ne correspond aux filtres sélectionnés.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Titre</TableHead>
                    <TableHead>Catégorie</TableHead>
                    <TableHead>Zone</TableHead>
                    <TableHead>Statut</TableHead>
                    <TableHead>Vérification</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {signalements.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className="max-w-[240px]">
                        <div className="flex items-center gap-2">
                          {item.isSOS && (
                            <Badge variant="destructive" className="text-[10px]">SOS</Badge>
                          )}
                          <span className="truncate font-medium" title={item.titre}>{item.titre}</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <CategoryBadge categorie={item.categorie as any} />
                      </TableCell>
                      <TableCell className="max-w-[160px] truncate text-xs text-muted-foreground">
                        {item.localisation || "Non spécifiée"}
                      </TableCell>
                      <TableCell>
                        <Select
                          value={item.statut || "en_attente"}
                          onValueChange={(value) =>
                            updateStatusMutation.mutate({ id: item.id, statut: value })
                          }
                          disabled={updateStatusMutation.isPending}
                        >
                          <SelectTrigger className="h-8 w-32 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="en_attente">En attente</SelectItem>
                            <SelectItem value="en_cours">En cours</SelectItem>
                            <SelectItem value="resolu">Résolu</SelectItem>
                            <SelectItem value="rejete">Rejeté</SelectItem>
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell>
                        <VerificationBadge
                          mode={item.verificationMode}
                          status={item.verificationStatus}
                          score={item.reliabilityScore}
                        />
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                        {item.createdAt
                          ? formatDistanceToNow(new Date(item.createdAt), { addSuffix: true, locale: fr })
                          : "—"}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setRespondTarget(item);
                              setResponseMessage("");
                              setResponseNextStatus("keep");
                            }}
                            data-testid={`button-respond-${item.id}`}
                          >
                            <MessageSquare className="mr-1.5 h-3.5 w-3.5" />
                            Répondre
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="text-destructive hover:text-destructive"
                            onClick={() => setDeleteTarget(item)}
                            title="Supprimer"
                            data-testid={`button-delete-${item.id}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}

          {!sigLoading && !sigError && totalSignalements > 0 && (
            <AdminPagination
              page={page}
              pageSize={pageSize}
              total={totalSignalements}
              onPageChange={setPage}
              onPageSizeChange={(nextSize) => {
                setPageSize(nextSize);
                setPage(1);
              }}
              isLoading={sigFetching}
              itemLabel="signalement"
              testIdPrefix="admin-signalements-pagination"
            />
          )}
        </CardContent>
      </Card>

      {/* Panic Alerts Section */}
      <Card className="border-red-200 dark:border-red-900/40">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-red-700 dark:text-red-400">
            <ShieldAlert className="h-5 w-5" />
            Alertes Panique récentes ({panicAlerts.length})
          </CardTitle>
          <CardDescription>
            Suivi des déclenchements d'alerte d'urgence avec position GPS et contacts avertis.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {panicLoading ? (
            <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Chargement des alertes panique…
            </div>
          ) : panicAlerts.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Aucune alerte panique enregistrée.
            </p>
          ) : (
            <div className="space-y-3">
              {panicAlerts.map((alert) => (
                <div
                  key={alert.id}
                  className="flex flex-col justify-between gap-2 rounded-lg border border-red-200/70 bg-red-50/40 p-3 dark:border-red-900/40 dark:bg-red-950/15 sm:flex-row sm:items-center"
                >
                  <div className="space-y-1">
                    <p className="text-sm font-semibold">
                      {alert.userName || alert.userEmail || alert.userPhone || alert.userId}
                    </p>
                    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <MapPin className="h-3.5 w-3.5" />
                      {alert.address || `${alert.latitude}, ${alert.longitude}`}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">
                      {alert.sentTo.length} contact(s) averti(s)
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      {formatDistanceToNow(new Date(alert.createdAt), { addSuffix: true, locale: fr })}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Official Response Dialog */}
      <Dialog open={!!respondTarget} onOpenChange={(open) => !open && setRespondTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Réponse officielle BurkinaWatch</DialogTitle>
            <DialogDescription>
              Signalement : {respondTarget?.titre}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium">Message officiel</label>
              <Textarea
                rows={4}
                placeholder="Ex. : Votre signalement a été transmis aux services compétents..."
                value={responseMessage}
                onChange={(e) => setResponseMessage(e.target.value)}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium">Changer le statut (optionnel)</label>
              <Select value={responseNextStatus} onValueChange={setResponseNextStatus}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="keep">Conserver le statut actuel</SelectItem>
                  <SelectItem value="en_attente">En attente</SelectItem>
                  <SelectItem value="en_cours">En cours</SelectItem>
                  <SelectItem value="resolu">Résolu</SelectItem>
                  <SelectItem value="rejete">Rejeté</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRespondTarget(null)}>Annuler</Button>
            <Button
              disabled={respondMutation.isPending || responseMessage.trim().length < 2}
              onClick={() => {
                if (!respondTarget) return;
                respondMutation.mutate({
                  id: respondTarget.id,
                  message: responseMessage.trim(),
                  nextStatus: responseNextStatus,
                });
              }}
            >
              {respondMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Publier la réponse
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Supprimer ce signalement ?</DialogTitle>
            <DialogDescription>
              Cette action est irréversible et sera enregistrée dans le journal d'audit.
              Signalement : « {deleteTarget?.titre} »
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>Annuler</Button>
            <Button
              variant="destructive"
              disabled={deleteMutation.isPending}
              onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
            >
              {deleteMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Supprimer définitivement
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
