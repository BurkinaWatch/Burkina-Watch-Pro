import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import {
  Users,
  AlertTriangle,
  ShieldAlert,
  Navigation,
  MapPin,
  ClipboardCheck,
  Download,
  Printer,
  RefreshCw,
  Loader2,
  CheckCircle2,
  Clock,
  Activity,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { adminFetch, downloadCsvFile, type AdminOverviewData } from "./adminTypes";

export default function OverviewTab() {
  const [days, setDays] = useState<string>("14");

  const { data, isLoading, error, refetch, isFetching } = useQuery<AdminOverviewData>({
    queryKey: ["/api/admin/overview", days],
    queryFn: () => adminFetch<AdminOverviewData>(`/api/admin/overview?days=${days}`),
    staleTime: 30_000,
  });

  const handleExportCsv = () => {
    if (!data) return;
    const rows: Array<Array<string | number>> = [
      ["Section", "Indicateur / Date", "Valeur 1", "Valeur 2", "Valeur 3", "Valeur 4"],
      ["KPI", "Utilisateurs totaux", data.kpis.totalUsers, "En ligne", data.kpis.onlineUsers, `Nouveaux 7j: ${data.kpis.newUsersLast7Days}`],
      ["KPI", "Signalements totaux", data.kpis.totalSignalements, "En attente", data.kpis.pendingSignalements, `Résolus: ${data.kpis.resolvedSignalements}`],
      ["KPI", "SOS", data.kpis.sosCount, "Alertes panique", data.kpis.panicAlertsCount, `24h: ${data.kpis.panicAlertsLast24h}`],
      ["KPI", "Trajets protégés actifs", data.kpis.activeProtectedTrips, "Lieux", data.kpis.totalPlaces, `Offres: ${data.kpis.totalOffers}`],
      ["KPI", "Modération en attente", data.kpis.pendingPlaceContributions, "Candidats lieux", data.kpis.pendingPlaceExperienceCandidates, `Offres en attente: ${data.kpis.pendingOffers}`],
      [],
      ["Tendance", "Date", "Signalements", "SOS", "Résolus", "Nouveaux utilisateurs"],
      ...data.trends.map((t) => ["Tendance", t.date, t.signalements, t.sos, t.resolved, t.users]),
      [],
      ["Catégorie", "Nom", "Total", "", "", ""],
      ...data.byCategory.map((c) => ["Catégorie", c.category, c.count, "", "", ""]),
      [],
      ["Zone", "Localisation", "Total", "", "", ""],
      ...data.topZones.map((z) => ["Zone", z.zone, z.count, "", "", ""]),
    ];

    const dateStamp = new Date().toISOString().slice(0, 10);
    downloadCsvFile(`burkinawatch-rapport-admin-${dateStamp}.csv`, rows);
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="h-7 w-7 animate-spin text-primary" />
        <span className="ml-3 text-sm text-muted-foreground">Chargement des indicateurs en temps réel…</span>
      </div>
    );
  }

  if (error || !data) {
    return (
      <Card className="border-destructive/40">
        <CardContent className="flex flex-col items-center justify-center gap-3 py-10 text-center">
          <AlertTriangle className="h-8 w-8 text-destructive" />
          <p className="text-sm font-medium text-destructive">
            {error instanceof Error ? error.message : "Impossible de charger les statistiques administrateur"}
          </p>
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            <RefreshCw className="mr-2 h-4 w-4" /> Réessayer
          </Button>
        </CardContent>
      </Card>
    );
  }

  const { kpis } = data;
  const totalModerationQueue =
    kpis.pendingPlaceContributions +
    kpis.pendingPlaceExperienceCandidates +
    kpis.pendingOffers;

  const resolutionRate =
    kpis.totalSignalements > 0
      ? Math.round((kpis.resolvedSignalements / kpis.totalSignalements) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium text-muted-foreground">Période :</span>
          <Select value={days} onValueChange={setDays}>
            <SelectTrigger className="w-36" data-testid="select-analytics-days">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="7">7 derniers jours</SelectItem>
              <SelectItem value="14">14 derniers jours</SelectItem>
              <SelectItem value="30">30 derniers jours</SelectItem>
              <SelectItem value="90">90 derniers jours</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw className={`mr-2 h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
            Actualiser
          </Button>
          <Button variant="outline" size="sm" onClick={handleExportCsv} data-testid="button-export-csv">
            <Download className="mr-2 h-4 w-4" />
            Exporter CSV
          </Button>
          <Button variant="outline" size="sm" onClick={() => window.print()} data-testid="button-print-report">
            <Printer className="mr-2 h-4 w-4" />
            Imprimer le rapport
          </Button>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">Utilisateurs</CardTitle>
            <Users className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{kpis.totalUsers}</div>
            <p className="mt-1 text-xs text-muted-foreground">
              <span className="font-medium text-emerald-600 dark:text-emerald-400">{kpis.onlineUsers} en ligne</span> · +{kpis.newUsersLast7Days} (7j)
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">Signalements</CardTitle>
            <Activity className="h-4 w-4 text-blue-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{kpis.totalSignalements}</div>
            <p className="mt-1 text-xs text-muted-foreground">
              {kpis.pendingSignalements} en attente · {kpis.inProgressSignalements} en cours
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">Taux de résolution</CardTitle>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{resolutionRate}%</div>
            <p className="mt-1 text-xs text-muted-foreground">
              {kpis.resolvedSignalements} résolus · {kpis.rejectedSignalements} rejetés
            </p>
          </CardContent>
        </Card>

        <Card className={kpis.panicAlertsLast24h > 0 ? "border-red-400/60" : undefined}>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">SOS & Panique</CardTitle>
            <ShieldAlert className="h-4 w-4 text-red-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{kpis.sosCount}</div>
            <p className="mt-1 text-xs text-muted-foreground">
              {kpis.panicAlertsCount} alertes panique ({kpis.panicAlertsLast24h} / 24h)
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">Trajets protégés</CardTitle>
            <Navigation className="h-4 w-4 text-cyan-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{kpis.activeProtectedTrips}</div>
            <p className="mt-1 text-xs text-muted-foreground">
              Actuellement suivis en direct
            </p>
          </CardContent>
        </Card>

        <Card className={totalModerationQueue > 0 ? "border-amber-400/60" : undefined}>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">À modérer</CardTitle>
            <ClipboardCheck className="h-4 w-4 text-amber-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{totalModerationQueue}</div>
            <p className="mt-1 text-xs text-muted-foreground">
              {kpis.pendingPlaceContributions} fiches · {kpis.pendingPlaceExperienceCandidates} lieux · {kpis.pendingOffers} offres
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Platform footprint strip */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card>
          <CardContent className="flex items-center justify-between py-4">
            <div className="flex items-center gap-3">
              <MapPin className="h-5 w-5 text-emerald-600" />
              <div>
                <p className="text-xs text-muted-foreground">Lieux référencés</p>
                <p className="text-lg font-semibold">{kpis.totalPlaces}</p>
              </div>
            </div>
            <Badge variant="secondary">Catalogue OSM + Local</Badge>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between py-4">
            <div className="flex items-center gap-3">
              <Clock className="h-5 w-5 text-amber-600" />
              <div>
                <p className="text-xs text-muted-foreground">Offres Burkina Pratique</p>
                <p className="text-lg font-semibold">{kpis.totalOffers}</p>
              </div>
            </div>
            <Badge variant={kpis.pendingOffers > 0 ? "destructive" : "secondary"}>
              {kpis.pendingOffers} en attente
            </Badge>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between py-4">
            <div className="flex items-center gap-3">
              <Users className="h-5 w-5 text-indigo-600" />
              <div>
                <p className="text-xs text-muted-foreground">Équipe d'administration</p>
                <p className="text-lg font-semibold">
                  {kpis.adminCount} admin · {kpis.moderatorCount} modérateurs
                </p>
              </div>
            </div>
            <Badge variant="outline">Contrôle RBAC</Badge>
          </CardContent>
        </Card>
      </div>

      {/* Trends Chart */}
      <Card>
        <CardHeader>
          <CardTitle>Tendances journalières ({days} jours)</CardTitle>
          <CardDescription>
            Évolution des signalements, résolutions, alertes SOS et nouveaux comptes
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.trends} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                <XAxis
                  dataKey="date"
                  tickFormatter={(value: string) => value.slice(5)}
                  className="text-xs"
                />
                <YAxis allowDecimals={false} className="text-xs" />
                <Tooltip />
                <Area
                  type="monotone"
                  dataKey="signalements"
                  name="Signalements"
                  stroke="#2563eb"
                  fill="#2563eb"
                  fillOpacity={0.18}
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="resolved"
                  name="Résolus"
                  stroke="#16a34a"
                  fill="#16a34a"
                  fillOpacity={0.18}
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="sos"
                  name="SOS"
                  stroke="#dc2626"
                  fill="#dc2626"
                  fillOpacity={0.15}
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="users"
                  name="Nouveaux comptes"
                  stroke="#9333ea"
                  fill="#9333ea"
                  fillOpacity={0.12}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      {/* Breakdown by Category + Top Zones */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Répartition par catégorie</CardTitle>
          </CardHeader>
          <CardContent>
            {data.byCategory.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">Aucune donnée disponible</p>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={data.byCategory.slice(0, 8)}
                    layout="vertical"
                    margin={{ top: 4, right: 20, left: 20, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                    <XAxis type="number" allowDecimals={false} className="text-xs" />
                    <YAxis dataKey="category" type="category" width={110} className="text-xs" />
                    <Tooltip />
                    <Bar dataKey="count" name="Signalements" fill="#16a34a" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Zones les plus actives</CardTitle>
          </CardHeader>
          <CardContent>
            {data.topZones.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">Aucune donnée disponible</p>
            ) : (
              <div className="space-y-3">
                {data.topZones.map((item) => (
                  <div key={item.zone} className="flex items-center justify-between border-b pb-2 last:border-b-0">
                    <span className="truncate pr-3 text-sm font-medium">{item.zone}</span>
                    <Badge variant="secondary">{item.count}</Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
