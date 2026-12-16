import { useEffect, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { fr } from "date-fns/locale";
import { Search, RefreshCw, Loader2, ShieldCheck, AlertTriangle, Download } from "lucide-react";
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
import { useToast } from "@/hooks/use-toast";
import AdminPagination from "./AdminPagination";
import {
  adminFetch,
  downloadAdminCsv,
  type AdminAuditLogItem,
  type AdminModerationLogItem,
} from "./adminTypes";

export default function LogsTab() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [view, setView] = useState<"audit" | "moderation">("audit");
  const [search, setSearch] = useState("");
  const [severity, setSeverity] = useState("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [isExporting, setIsExporting] = useState(false);

  const offset = (page - 1) * pageSize;

  const auditParams = new URLSearchParams();
  if (search.trim()) auditParams.set("search", search.trim());
  if (severity !== "all") auditParams.set("severity", severity);
  auditParams.set("limit", String(pageSize));
  auditParams.set("offset", String(offset));

  const modParams = new URLSearchParams();
  if (search.trim()) modParams.set("search", search.trim());
  if (severity !== "all") modParams.set("severity", severity);
  modParams.set("limit", String(pageSize));
  modParams.set("offset", String(offset));

  const {
    data: auditData,
    isLoading: auditLoading,
    isFetching: auditFetching,
    error: auditError,
    refetch: refetchAudit,
  } = useQuery<{ logs: AdminAuditLogItem[]; total: number }>({
    queryKey: ["/api/admin/audit-logs", search, severity, page, pageSize],
    queryFn: () => adminFetch(`/api/admin/audit-logs?${auditParams.toString()}`),
    enabled: view === "audit",
    placeholderData: keepPreviousData,
    staleTime: 10_000,
  });

  const {
    data: modData,
    isLoading: modLoading,
    isFetching: modFetching,
    error: modError,
    refetch: refetchMod,
  } = useQuery<{ logs: AdminModerationLogItem[]; total: number }>({
    queryKey: ["/api/admin/moderation-logs", search, severity, page, pageSize],
    queryFn: () => adminFetch(`/api/admin/moderation-logs?${modParams.toString()}`),
    enabled: view === "moderation",
    placeholderData: keepPreviousData,
    staleTime: 10_000,
  });

  const activeTotal = view === "audit" ? (auditData?.total ?? 0) : (modData?.total ?? 0);
  const activeTotalPages = Math.max(1, Math.ceil(activeTotal / pageSize));
  const activeDataLoaded = view === "audit" ? Boolean(auditData) : Boolean(modData);

  useEffect(() => {
    if (activeDataLoaded && page > activeTotalPages) {
      setPage(activeTotalPages);
    }
  }, [activeDataLoaded, page, activeTotalPages]);

  const handleExportCsv = async () => {
    setIsExporting(true);
    try {
      const exportParams = new URLSearchParams();
      if (search.trim()) exportParams.set("search", search.trim());
      if (severity !== "all") exportParams.set("severity", severity);
      const query = exportParams.toString();
      const dateStamp = new Date().toISOString().slice(0, 10);

      if (view === "audit") {
        await downloadAdminCsv(
          `/api/admin/audit-logs/export.csv${query ? `?${query}` : ""}`,
          `burkinawatch-journal-audit-${dateStamp}.csv`,
        );
        toast({
          title: "Export CSV téléchargé",
          description: "Le journal d'audit filtré a été exporté.",
        });
        queryClient.invalidateQueries({ queryKey: ["/api/admin/audit-logs"] });
      } else {
        await downloadAdminCsv(
          `/api/admin/moderation-logs/export.csv${query ? `?${query}` : ""}`,
          `burkinawatch-journal-moderation-${dateStamp}.csv`,
        );
        toast({
          title: "Export CSV téléchargé",
          description: "Le journal de modération filtré a été exporté.",
        });
        queryClient.invalidateQueries({ queryKey: ["/api/admin/audit-logs"] });
      }
    } catch (err) {
      toast({
        title: "Erreur d'export CSV",
        description: err instanceof Error ? err.message : "Impossible d'exporter le journal",
        variant: "destructive",
      });
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-primary" />
              Journaux d'audit & Modération
            </CardTitle>
            <CardDescription>
              Traçabilité complète des actions administratives et des décisions automatiques de modération.
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant={view === "audit" ? "default" : "outline"}
              size="sm"
              onClick={() => {
                setView("audit");
                setSeverity("all");
                setPage(1);
              }}
            >
              Audit ({auditData?.total ?? "…"})
            </Button>
            <Button
              variant={view === "moderation" ? "default" : "outline"}
              size="sm"
              onClick={() => {
                setView("moderation");
                setSeverity("all");
                setPage(1);
              }}
            >
              Modération ({modData?.total ?? "…"})
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              disabled={isExporting || activeTotal === 0}
              data-testid="button-export-logs-csv"
            >
              {isExporting ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Download className="mr-2 h-4 w-4" />
              )}
              Exporter CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={view === "audit" ? auditFetching : modFetching}
              onClick={() => (view === "audit" ? refetchAudit() : refetchMod())}
            >
              <RefreshCw
                className={`h-4 w-4 ${(view === "audit" ? auditFetching : modFetching) ? "animate-spin" : ""}`}
              />
            </Button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder={
                view === "audit"
                  ? "Rechercher par action, ressource ou email…"
                  : "Rechercher dans le contenu, la raison ou l'utilisateur…"
              }
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="pl-9"
              data-testid="input-admin-logs-search"
            />
          </div>

          <Select
            value={severity}
            onValueChange={(value) => {
              setSeverity(value);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-40">
              <SelectValue placeholder="Sévérité" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Toutes sévérités</SelectItem>
              {view === "audit" ? (
                <>
                  <SelectItem value="info">Info</SelectItem>
                  <SelectItem value="warning">Avertissement</SelectItem>
                  <SelectItem value="critical">Critique</SelectItem>
                </>
              ) : (
                <>
                  <SelectItem value="safe">Sûr</SelectItem>
                  <SelectItem value="warning">Avertissement</SelectItem>
                  <SelectItem value="blocked">Bloqué</SelectItem>
                </>
              )}
            </SelectContent>
          </Select>
        </div>
      </CardHeader>

      <CardContent>
        {view === "audit" ? (
          auditLoading ? (
            <div className="flex items-center justify-center py-10">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
              <span className="ml-2 text-sm text-muted-foreground">Chargement du journal d'audit…</span>
            </div>
          ) : auditError ? (
            <div className="flex flex-col items-center gap-2 py-8 text-destructive">
              <AlertTriangle className="h-6 w-6" />
              <p className="text-sm">{auditError instanceof Error ? auditError.message : "Erreur"}</p>
            </div>
          ) : (auditData?.logs ?? []).length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Aucune entrée d'audit trouvée.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Action</TableHead>
                    <TableHead>Acteur</TableHead>
                    <TableHead>Ressource</TableHead>
                    <TableHead>Sévérité</TableHead>
                    <TableHead>Détails</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(auditData?.logs ?? []).map((log) => (
                    <TableRow key={log.id}>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                        {formatDistanceToNow(new Date(log.createdAt), { addSuffix: true, locale: fr })}
                      </TableCell>
                      <TableCell className="font-mono text-xs font-medium">{log.action}</TableCell>
                      <TableCell className="text-xs">
                        {log.userEmail || log.userName || log.userId || "Système"}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {[log.resourceType, log.resourceId].filter(Boolean).join(" / ") || "—"}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            log.severity === "critical"
                              ? "destructive"
                              : log.severity === "warning"
                                ? "secondary"
                                : "outline"
                          }
                        >
                          {log.severity || "info"}
                        </Badge>
                      </TableCell>
                      <TableCell className="max-w-[260px] truncate font-mono text-[11px] text-muted-foreground">
                        {log.details ? JSON.stringify(log.details) : "—"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )
        ) : modLoading ? (
          <div className="flex items-center justify-center py-10">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
            <span className="ml-2 text-sm text-muted-foreground">Chargement des journaux de modération…</span>
          </div>
        ) : modError ? (
          <div className="flex flex-col items-center gap-2 py-8 text-destructive">
            <AlertTriangle className="h-6 w-6" />
            <p className="text-sm">{modError instanceof Error ? modError.message : "Erreur"}</p>
          </div>
        ) : (modData?.logs ?? []).length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Aucune entrée de modération trouvée.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Sévérité</TableHead>
                  <TableHead>Décision</TableHead>
                  <TableHead>Extrait</TableHead>
                  <TableHead>Motif</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(modData?.logs ?? []).map((log) => (
                  <TableRow key={log.id}>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                      {formatDistanceToNow(new Date(log.createdAt), { addSuffix: true, locale: fr })}
                    </TableCell>
                    <TableCell className="text-xs font-medium">{log.contentType}</TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          log.severity === "blocked"
                            ? "destructive"
                            : log.severity === "warning"
                              ? "secondary"
                              : "outline"
                        }
                      >
                        {log.severity}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant={log.isApproved ? "outline" : "destructive"}>
                        {log.isApproved ? "Autorisé" : "Bloqué"}
                      </Badge>
                    </TableCell>
                    <TableCell className="max-w-[260px] truncate text-xs">{log.content}</TableCell>
                    <TableCell className="max-w-[220px] truncate text-xs text-muted-foreground">
                      {log.reason || "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}

        {((view === "audit" && !auditLoading && !auditError && activeTotal > 0) ||
          (view === "moderation" && !modLoading && !modError && activeTotal > 0)) && (
          <AdminPagination
            page={page}
            pageSize={pageSize}
            total={activeTotal}
            onPageChange={setPage}
            onPageSizeChange={(nextSize) => {
              setPageSize(nextSize);
              setPage(1);
            }}
            isLoading={view === "audit" ? auditFetching : modFetching}
            itemLabel="entrée"
            testIdPrefix="admin-logs-pagination"
          />
        )}
      </CardContent>
    </Card>
  );
}
