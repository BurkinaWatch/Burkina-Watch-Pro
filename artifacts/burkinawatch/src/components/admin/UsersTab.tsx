import { useEffect, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Search,
  Award,
  Smartphone,
  Shield,
  Lock,
  Loader2,
  AlertTriangle,
  RefreshCw,
  Download,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { useToast } from "@/hooks/use-toast";
import AdminPagination from "./AdminPagination";
import { adminFetch, downloadAdminCsv, type AdminUserItem } from "./adminTypes";

export default function UsersTab() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [isExporting, setIsExporting] = useState(false);

  const [pointsTarget, setPointsTarget] = useState<AdminUserItem | null>(null);
  const [pointsValue, setPointsValue] = useState("50");
  const [pointsReason, setPointsReason] = useState("");

  const [revokeTarget, setRevokeTarget] = useState<AdminUserItem | null>(null);

  const offset = (page - 1) * pageSize;
  const params = new URLSearchParams();
  if (search.trim()) params.set("search", search.trim());
  if (roleFilter !== "all") params.set("role", roleFilter);
  params.set("limit", String(pageSize));
  params.set("offset", String(offset));

  const { data, isLoading, isFetching, error, refetch } = useQuery<{
    users: AdminUserItem[];
    total: number;
  }>({
    queryKey: ["/api/admin/users", search, roleFilter, page, pageSize],
    queryFn: () => adminFetch(`/api/admin/users?${params.toString()}`),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });

  const totalUsers = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalUsers / pageSize));

  useEffect(() => {
    if (data && page > totalPages) {
      setPage(totalPages);
    }
  }, [data, page, totalPages]);

  const handleExportCsv = async () => {
    setIsExporting(true);
    try {
      const exportParams = new URLSearchParams();
      if (search.trim()) exportParams.set("search", search.trim());
      if (roleFilter !== "all") exportParams.set("role", roleFilter);
      const query = exportParams.toString();
      const dateStamp = new Date().toISOString().slice(0, 10);
      await downloadAdminCsv(
        `/api/admin/users/export.csv${query ? `?${query}` : ""}`,
        `burkinawatch-utilisateurs-${dateStamp}.csv`,
      );
      toast({
        title: "Export CSV téléchargé",
        description: "La liste filtrée des utilisateurs a été exportée.",
      });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/audit-logs"] });
    } catch (err) {
      toast({
        title: "Erreur d'export CSV",
        description: err instanceof Error ? err.message : "Impossible d'exporter les utilisateurs",
        variant: "destructive",
      });
    } finally {
      setIsExporting(false);
    }
  };

  const updateRoleMutation = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: string }) =>
      adminFetch(`/api/admin/users/${userId}/role`, {
        method: "PATCH",
        body: JSON.stringify({ role }),
      }),
    onSuccess: () => {
      toast({ title: "Rôle mis à jour", description: "Le changement de rôle a été enregistré dans l'audit." });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/overview"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/audit-logs"] });
    },
    onError: (err: Error) => {
      toast({ title: "Modification refusée", description: err.message, variant: "destructive" });
    },
  });

  const awardPointsMutation = useMutation({
    mutationFn: ({ userId, points, reason }: { userId: string; points: number; reason?: string }) =>
      adminFetch(`/api/admin/users/${userId}/award-points`, {
        method: "POST",
        body: JSON.stringify({ points, reason }),
      }),
    onSuccess: () => {
      toast({ title: "Points attribués", description: "Le score citoyen a été mis à jour." });
      setPointsTarget(null);
      setPointsValue("50");
      setPointsReason("");
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/audit-logs"] });
    },
    onError: (err: Error) => {
      toast({ title: "Erreur", description: err.message, variant: "destructive" });
    },
  });

  const revokeSessionsMutation = useMutation({
    mutationFn: (userId: string) =>
      adminFetch<{ revokedCount: number; message: string }>(
        `/api/admin/users/${userId}/revoke-mobile-sessions`,
        { method: "POST" },
      ),
    onSuccess: (res) => {
      toast({ title: "Sessions mobiles révoquées", description: res.message });
      setRevokeTarget(null);
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/audit-logs"] });
    },
    onError: (err: Error) => {
      toast({ title: "Erreur", description: err.message, variant: "destructive" });
    },
  });

  const usersList = data?.users ?? [];

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>Utilisateurs & Rôles ({data?.total ?? 0})</CardTitle>
              <CardDescription>
                Gérez les rôles (citoyen, modérateur, administrateur), attribuez des points et révoquez les sessions mobiles.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={handleExportCsv}
                disabled={isExporting || totalUsers === 0}
                data-testid="button-export-users-csv"
              >
                {isExporting ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Download className="mr-2 h-4 w-4" />
                )}
                Exporter CSV
              </Button>
              <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
                <RefreshCw className={`mr-2 h-4 w-4 ${isFetching ? "animate-spin" : ""}`} /> Actualiser
              </Button>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-3">
            <div className="relative min-w-[220px] flex-1">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Rechercher par email, nom, téléphone ou ville…"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="pl-9"
                data-testid="input-admin-users-search"
              />
            </div>

            <Select
              value={roleFilter}
              onValueChange={(value) => {
                setRoleFilter(value);
                setPage(1);
              }}
            >
              <SelectTrigger className="w-44">
                <SelectValue placeholder="Filtrer par rôle" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tous les rôles</SelectItem>
                <SelectItem value="admin">Administrateurs</SelectItem>
                <SelectItem value="moderateur">Modérateurs</SelectItem>
                <SelectItem value="user">Utilisateurs</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>

        <CardContent>
          {isLoading ? (
            <div className="flex items-center justify-center py-10">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
              <span className="ml-2 text-sm text-muted-foreground">Chargement des comptes…</span>
            </div>
          ) : error ? (
            <div className="flex flex-col items-center gap-2 py-8 text-center text-destructive">
              <AlertTriangle className="h-6 w-6" />
              <p className="text-sm">{error instanceof Error ? error.message : "Erreur de chargement"}</p>
            </div>
          ) : usersList.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Aucun utilisateur trouvé.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Compte</TableHead>
                    <TableHead>Rôle</TableHead>
                    <TableHead>Points / Niveau</TableHead>
                    <TableHead>Signalements</TableHead>
                    <TableHead>Sessions mobiles</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {usersList.map((u) => {
                    const displayName =
                      [u.firstName, u.lastName].filter(Boolean).join(" ") ||
                      u.email ||
                      u.telephone ||
                      u.id;
                    const normalizedRole =
                      u.role === "admin"
                        ? "admin"
                        : u.role === "moderateur" || u.role === "moderator"
                          ? "moderateur"
                          : "user";

                    return (
                      <TableRow key={u.id}>
                        <TableCell>
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-1.5 font-medium">
                              <span>{displayName}</span>
                              {u.isProtectedAdmin && (
                                <Badge variant="default" className="gap-1 text-[10px]">
                                  <Lock className="h-3 w-3" /> Principal
                                </Badge>
                              )}
                            </div>
                            <p className="text-xs text-muted-foreground">
                              {u.email || u.telephone || u.id}
                              {u.ville ? ` · ${u.ville}` : ""}
                            </p>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Select
                            value={normalizedRole}
                            onValueChange={(nextRole) =>
                              updateRoleMutation.mutate({ userId: u.id, role: nextRole })
                            }
                            disabled={u.isProtectedAdmin || updateRoleMutation.isPending}
                          >
                            <SelectTrigger className="h-8 w-36 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="user">Utilisateur</SelectItem>
                              <SelectItem value="moderateur">Modérateur</SelectItem>
                              <SelectItem value="admin">Administrateur</SelectItem>
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell>
                          <div className="text-sm font-medium">{u.userPoints} pts</div>
                          <div className="text-xs capitalize text-muted-foreground">{u.userLevel}</div>
                        </TableCell>
                        <TableCell>{u.signalementsCount}</TableCell>
                        <TableCell>
                          <Badge variant={u.activeMobileSessionsCount > 0 ? "secondary" : "outline"}>
                            {u.activeMobileSessionsCount} active(s)
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-1.5">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setPointsTarget(u);
                                setPointsValue("50");
                                setPointsReason("");
                              }}
                              data-testid={`button-award-points-${u.id}`}
                            >
                              <Award className="mr-1.5 h-3.5 w-3.5" />
                              Points
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={u.activeMobileSessionsCount === 0}
                              onClick={() => setRevokeTarget(u)}
                              title="Révoquer les sessions mobiles"
                              data-testid={`button-revoke-sessions-${u.id}`}
                            >
                              <Smartphone className="mr-1.5 h-3.5 w-3.5" />
                              Révoquer
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}

          {!isLoading && !error && totalUsers > 0 && (
            <AdminPagination
              page={page}
              pageSize={pageSize}
              total={totalUsers}
              onPageChange={setPage}
              onPageSizeChange={(nextSize) => {
                setPageSize(nextSize);
                setPage(1);
              }}
              isLoading={isFetching}
              itemLabel="utilisateur"
              testIdPrefix="admin-users-pagination"
            />
          )}
        </CardContent>
      </Card>

      {/* Award points dialog */}
      <Dialog open={!!pointsTarget} onOpenChange={(open) => !open && setPointsTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Attribuer des points citoyens</DialogTitle>
            <DialogDescription>
              Compte : {pointsTarget?.email || pointsTarget?.id}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium">Nombre de points (1 à 1000)</label>
              <Input
                type="number"
                min={1}
                max={1000}
                value={pointsValue}
                onChange={(e) => setPointsValue(e.target.value)}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium">Motif (enregistré dans l'audit)</label>
              <Input
                placeholder="Ex. : Contribution vérifiée de haute qualité"
                value={pointsReason}
                onChange={(e) => setPointsReason(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPointsTarget(null)}>Annuler</Button>
            <Button
              disabled={awardPointsMutation.isPending}
              onClick={() => {
                if (!pointsTarget) return;
                awardPointsMutation.mutate({
                  userId: pointsTarget.id,
                  points: Number(pointsValue),
                  reason: pointsReason.trim() || undefined,
                });
              }}
            >
              {awardPointsMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Attribuer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Revoke mobile sessions dialog */}
      <Dialog open={!!revokeTarget} onOpenChange={(open) => !open && setRevokeTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Shield className="h-5 w-5 text-amber-600" />
              Révoquer toutes les sessions mobiles ?
            </DialogTitle>
            <DialogDescription>
              Toutes les sessions mobiles actives de {revokeTarget?.email || revokeTarget?.id} seront invalidées immédiatement. L'utilisateur devra se reconnecter via OTP.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRevokeTarget(null)}>Annuler</Button>
            <Button
              variant="destructive"
              disabled={revokeSessionsMutation.isPending}
              onClick={() => revokeTarget && revokeSessionsMutation.mutate(revokeTarget.id)}
            >
              {revokeSessionsMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Révoquer les sessions
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
