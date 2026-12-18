import { Helmet } from "react-helmet-async";
import Header from "@/components/Header";
import BottomNav from "@/components/BottomNav";
import EmergencyPanel from "@/components/EmergencyPanel";
import SignalementCard from "@/components/SignalementCard";
import FilterChips from "@/components/FilterChips";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Categorie, Signalement } from "@shared/schema";
import { ArrowLeft } from "lucide-react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";

export default function Feed() {
  const [filter, setFilter] = useState<Categorie | "tous">("tous");

  const { data: signalements = [], isLoading } = useQuery<Signalement[]>({
    queryKey: ["/api/signalements", filter],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (filter !== "tous") {
        params.append("categorie", filter);
      }
      const response = await fetch(`/api/signalements?${params}`);
      if (!response.ok) throw new Error("Erreur lors du chargement");
      return response.json();
    },
    staleTime: 30 * 1000,
    gcTime: 5 * 60 * 1000,
    refetchInterval: 60 * 1000,
  });

  const filteredReports = filter === "tous" 
    ? signalements 
    : signalements.filter(r => r.categorie === filter);

  const sosReports = signalements.filter(r => r.isSOS);
  const popularReports = [...signalements].sort((a, b) => (b.likes || 0) - (a.likes || 0));

  return (
    <div className="min-h-screen bg-background pb-24">
      <Helmet>
        <title>Fil d'Actualite - Burkina Watch</title>
      </Helmet>
      <Header />

      <main className="mx-auto max-w-7xl px-4 py-7 sm:px-6 sm:py-9">
        <Link href="/">
          <Button variant="ghost" className="mb-4" data-testid="button-back-home">
            <ArrowLeft className="w-4 h-4 mr-2" />
            Accueil
          </Button>
        </Link>
        <div className="mb-6">
          <h1 className="mb-2 font-display text-3xl font-bold tracking-tight sm:text-4xl">Fil d'actualité</h1>
          <p className="max-w-2xl text-muted-foreground">
            Suivez les signalements de la communauté en temps réel
          </p>
        </div>

        <Tabs defaultValue="recents" className="w-full">
          <TabsList className="mb-6 h-auto w-full justify-start gap-1 rounded-xl bg-muted/70 p-1 sm:w-auto">
            <TabsTrigger value="recents" data-testid="tab-recent">Récents</TabsTrigger>
            <TabsTrigger value="populaires" data-testid="tab-popular">Populaires</TabsTrigger>
            <TabsTrigger value="sos" data-testid="tab-sos">SOS</TabsTrigger>
          </TabsList>

          <div className="mb-6">
            <FilterChips onFilterChange={setFilter} />
          </div>

          {isLoading ? (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3" role="status" aria-label="Chargement des signalements">
              {[0, 1, 2].map((item) => (
                <div key={item} className="overflow-hidden rounded-2xl border border-border/70 bg-card p-4 shadow-sm">
                  <div className="h-4 w-2/5 animate-pulse rounded bg-muted" />
                  <div className="mt-4 h-24 animate-pulse rounded-xl bg-muted/70" />
                  <div className="mt-4 space-y-2">
                    <div className="h-3 w-full animate-pulse rounded bg-muted" />
                    <div className="h-3 w-3/4 animate-pulse rounded bg-muted" />
                  </div>
                </div>
              ))}
              <span className="sr-only">Chargement des signalements…</span>
            </div>
          ) : (
            <>
              <TabsContent value="recents" className="mt-0">
                <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
                  {filteredReports.map((report) => (
                    <SignalementCard 
                      key={report.id} 
                      {...report}
                      createdAt={new Date(report.createdAt!)}
                      medias={report.medias}
                    />
                  ))}
                </div>
                {filteredReports.length === 0 && (
                  <div className="rounded-2xl border border-dashed border-border bg-card/70 px-5 py-12 text-center">
                    <p className="font-semibold text-foreground">Aucun signalement dans cette catégorie</p>
                    <p className="mt-1 text-sm text-muted-foreground">Essayez une autre catégorie ou revenez plus tard.</p>
                  </div>
                )}
              </TabsContent>

              <TabsContent value="populaires" className="mt-0">
                <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
                  {popularReports.map((report) => (
                    <SignalementCard 
                      key={report.id} 
                      {...report}
                      createdAt={new Date(report.createdAt!)}
                      medias={report.medias}
                    />
                  ))}
                </div>
              </TabsContent>

              <TabsContent value="sos" className="mt-0">
                <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
                  {sosReports.map((report) => (
                    <SignalementCard 
                      key={report.id} 
                      {...report}
                      createdAt={new Date(report.createdAt!)}
                      medias={report.medias}
                    />
                  ))}
                </div>
                {sosReports.length === 0 && (
                  <div className="rounded-2xl border border-dashed border-border bg-card/70 px-5 py-12 text-center">
                    <p className="font-semibold text-foreground">Aucune alerte SOS active</p>
                    <p className="mt-1 text-sm text-muted-foreground">Les alertes urgentes apparaîtront ici dès leur publication.</p>
                  </div>
                )}
              </TabsContent>
            </>
          )}
        </Tabs>
      </main>

      <EmergencyPanel />
      <BottomNav />
    </div>
  );
}