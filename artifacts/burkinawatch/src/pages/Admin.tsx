import { Helmet } from "react-helmet-async";
import {
  BarChart3,
  AlertCircle,
  ClipboardCheck,
  Users,
  Cog,
  ScrollText,
  ShieldCheck,
} from "lucide-react";
import Header from "@/components/Header";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/hooks/useAuth";
import OverviewTab from "@/components/admin/OverviewTab";
import SignalementsTab from "@/components/admin/SignalementsTab";
import ModerationTab from "@/components/admin/ModerationTab";
import UsersTab from "@/components/admin/UsersTab";
import OperationsTab from "@/components/admin/OperationsTab";
import LogsTab from "@/components/admin/LogsTab";

export default function Admin() {
  const { user } = useAuth();

  return (
    <div className="min-h-screen bg-background">
      <Helmet>
        <title>Console d'administration — BurkinaWatch</title>
        <meta
          name="description"
          content="Centre de pilotage administrateur BurkinaWatch : analytique, signalements, SOS, modération, utilisateurs, opérations et journaux d'audit."
        />
      </Helmet>

      <div className="print:hidden">
        <Header showNotifications={false} />
      </div>

      <main className="mx-auto max-w-7xl px-4 py-7 sm:px-6 sm:py-9">
        <div className="mb-7 flex flex-wrap items-center justify-between gap-5 border-b border-border/80 pb-6">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-primary/15 bg-primary/10 text-primary">
                <ShieldCheck className="h-6 w-6" />
              </div>
              <div>
                <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl" data-testid="admin-console-title">
                  Console d'administration BurkinaWatch
                </h1>
                <p className="text-sm text-muted-foreground">
                  Supervision en temps réel, modération, gestion des comptes et opérations plateforme
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Badge variant="default" className="gap-1.5 px-3 py-1">
              <ShieldCheck className="h-3.5 w-3.5" />
              Administrateur
            </Badge>
            {user?.email && (
              <Badge variant="outline" className="px-3 py-1 font-mono text-xs">
                {user.email}
              </Badge>
            )}
          </div>
        </div>

        <Tabs defaultValue="overview" className="space-y-6">
          <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 rounded-xl border border-border/70 bg-muted/55 p-1.5 print:hidden">
            <TabsTrigger value="overview" className="gap-1.5" data-testid="tab-admin-overview">
              <BarChart3 className="h-4 w-4" />
              <span>Vue d'ensemble</span>
            </TabsTrigger>
            <TabsTrigger value="signalements" className="gap-1.5" data-testid="tab-admin-signalements">
              <AlertCircle className="h-4 w-4" />
              <span>Signalements & SOS</span>
            </TabsTrigger>
            <TabsTrigger value="moderation" className="gap-1.5" data-testid="tab-admin-moderation">
              <ClipboardCheck className="h-4 w-4" />
              <span>Modération</span>
            </TabsTrigger>
            <TabsTrigger value="users" className="gap-1.5" data-testid="tab-admin-users">
              <Users className="h-4 w-4" />
              <span>Utilisateurs & Rôles</span>
            </TabsTrigger>
            <TabsTrigger value="operations" className="gap-1.5" data-testid="tab-admin-operations">
              <Cog className="h-4 w-4" />
              <span>Opérations</span>
            </TabsTrigger>
            <TabsTrigger value="logs" className="gap-1.5" data-testid="tab-admin-logs">
              <ScrollText className="h-4 w-4" />
              <span>Journaux & Audit</span>
            </TabsTrigger>
          </TabsList>

          <TabsContent value="overview">
            <OverviewTab />
          </TabsContent>

          <TabsContent value="signalements">
            <SignalementsTab />
          </TabsContent>

          <TabsContent value="moderation">
            <ModerationTab />
          </TabsContent>

          <TabsContent value="users">
            <UsersTab />
          </TabsContent>

          <TabsContent value="operations">
            <OperationsTab />
          </TabsContent>

          <TabsContent value="logs">
            <LogsTab />
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}
