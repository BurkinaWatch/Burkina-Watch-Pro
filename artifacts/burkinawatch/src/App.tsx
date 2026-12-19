import { useState, useEffect, lazy, Suspense } from "react";
import { Switch, Route, Router as WouterRouter } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "@/components/ThemeProvider";
import { StealthModeProvider } from "@/components/StealthModeProvider";
import { HelmetProvider } from "react-helmet-async";
import { useAuth } from "@/hooks/useAuth";
import AuthGuard from "@/components/AuthGuard";
import AdminGuard from "@/components/AdminGuard";
import { PWAInstallPrompt } from "@/components/PWAInstallPrompt";
import { InteractiveTutorial } from "@/components/InteractiveTutorial";
import { WifiOff, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import "./i18n/config";
import { useOnlineStatus } from "./hooks/useOnlineStatus";
import { useOfflineCache } from "./hooks/useOfflineCache";
import { OnboardingProvider } from "./hooks/use-onboarding";
import { ErrorBoundary, type ErrorFallbackProps } from "@/components/error-boundary";

const Home = lazy(() => import("@/pages/Home"));
const Feed = lazy(() => import("@/pages/Feed"));
const Carte = lazy(() => import("@/pages/Carte"));
const Publier = lazy(() => import("@/pages/Publier"));
const SOS = lazy(() => import("@/pages/SOS"));
const SOSPublier = lazy(() => import("@/pages/SOSPublier"));
const SignalementDetail = lazy(() => import("@/pages/SignalementDetail"));
const Profil = lazy(() => import("@/pages/Profil"));
const ProfilPublic = lazy(() => import("@/pages/ProfilPublic"));
const APropos = lazy(() => import("@/pages/APropos"));
const Conditions = lazy(() => import("@/pages/Conditions"));
const Leaderboard = lazy(() => import("@/pages/Leaderboard"));
const TrackingLive = lazy(() => import("@/pages/TrackingLive"));
const Surveillance = lazy(() => import("@/pages/Surveillance"));
const Notifications = lazy(() => import("@/pages/Notifications"));
const Contribuer = lazy(() => import("@/pages/Contribuer"));
const PharmaciesDuFaso = lazy(() => import("@/pages/PharmaciesDuFaso"));
const Urgences = lazy(() => import("@/pages/Urgences"));
const Bulletin = lazy(() => import("@/pages/Bulletin"));
const Events = lazy(() => import("@/pages/Events"));
const StreetView = lazy(() => import("@/pages/StreetView"));
const Ouaga3D = lazy(() => import("@/pages/Ouaga3D"));
const Restaurants = lazy(() => import("@/pages/Restaurants"));
const BoutiquesMarchés = lazy(() => import("@/pages/BoutiquesMarchés"));
const Marches = lazy(() => import("@/pages/Marches"));
const Boutiques = lazy(() => import("@/pages/Boutiques"));
const Banques = lazy(() => import("@/pages/Banques"));
const Stations = lazy(() => import("@/pages/Stations"));
const LiveTrack = lazy(() => import("@/pages/LiveTrack"));
const Gares = lazy(() => import("@/pages/Gares"));
const Hopitaux = lazy(() => import("@/pages/Hopitaux"));
const Universites = lazy(() => import("@/pages/Universites"));
const Cine = lazy(() => import("@/pages/Cine"));
const Weather = lazy(() => import("@/pages/Weather"));
const Hotels = lazy(() => import("@/pages/Hotels"));
const Fiabilite = lazy(() => import("@/pages/Fiabilite"));
const Confidentialite = lazy(() => import("@/pages/Confidentialite"));
const Connexion = lazy(() => import("@/pages/Connexion"));
const NotFound = lazy(() => import("@/pages/not-found"));
const ChatBot = lazy(() => import("@/components/ChatBot"));
const StationsService = lazy(() => import("@/pages/StationsService"));
const Landing = lazy(() => import("@/pages/Landing"));
const Guide = lazy(() => import("@/pages/Guide"));
const Cimetieres = lazy(() => import("@/pages/Cimetieres"));
const SonabelOnea = lazy(() => import("@/pages/SonabelOnea"));
const MairiesPrefectures = lazy(() => import("@/pages/MairiesPrefectures"));
const Telephonie = lazy(() => import("@/pages/Telephonie"));
const Ministeres = lazy(() => import("@/pages/Ministeres"));
const LieuxDeCulte = lazy(() => import("@/pages/LieuxDeCulte"));
const BurkinaPratique = lazy(() => import("@/pages/BurkinaPratique"));
const PublierOffre = lazy(() => import("@/pages/PublierOffre"));
const Admin = lazy(() => import("@/pages/Admin"));
const AjouterEtablissement = lazy(() => import("@/pages/AjouterEtablissement"));

function PageLoader() {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-background px-4" role="status" aria-label="Chargement de la page">
      <div className="w-full max-w-4xl space-y-5">
        <div className="h-12 w-56 animate-pulse rounded-xl bg-muted" />
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="h-36 animate-pulse rounded-2xl border border-border/60 bg-card" />
          <div className="h-36 animate-pulse rounded-2xl border border-border/60 bg-card" />
        </div>
        <div className="h-48 animate-pulse rounded-2xl border border-border/60 bg-card" />
        <span className="sr-only">Chargement…</span>
      </div>
    </div>
  );
}

function Router() {
  return (
    <Suspense fallback={<PageLoader />}>
      <Switch>
        <Route path="/" component={Home} />
        <Route path="/feed" component={Feed} />
        <Route path="/fil-actualite" component={Feed} />
        <Route path="/signalement/:id" component={SignalementDetail} />
        <Route path="/carte" component={Carte} />
        <Route path="/ajouter-etablissement">{() => <AuthGuard><AjouterEtablissement /></AuthGuard>}</Route>
        <Route path="/publier" component={Publier} />
        <Route path="/sos" component={SOS} />
        <Route path="/sos/publier" component={SOSPublier} />
        <Route path="/profil" component={Profil} />
        <Route path="/profil/:userId" component={ProfilPublic} />
        <Route path="/leaderboard" component={Leaderboard} />
        <Route path="/classement" component={Leaderboard} />
        <Route path="/tracking-live" component={TrackingLive} />
        <Route path="/surveillance">{() => <AuthGuard><Surveillance /></AuthGuard>}</Route>
        <Route path="/contribuer" component={Contribuer} />
        <Route path="/pharmacies">{() => <AuthGuard><PharmaciesDuFaso /></AuthGuard>}</Route>
        <Route path="/pharmacies-ii">{() => <AuthGuard><PharmaciesDuFaso /></AuthGuard>}</Route>
        <Route path="/pharmacies-garde">{() => <AuthGuard><PharmaciesDuFaso /></AuthGuard>}</Route>
        <Route path="/urgences">{() => <AuthGuard><Urgences /></AuthGuard>}</Route>
        <Route path="/bulletin" component={Bulletin} />
        <Route path="/events" component={Events} />
        <Route path="/streetview">{() => <AuthGuard><StreetView /></AuthGuard>}</Route>
        <Route path="/ouaga3d" component={Ouaga3D} />
        <Route path="/restaurants">{() => <AuthGuard><Restaurants /></AuthGuard>}</Route>
        <Route path="/boutiques-marches">{() => <AuthGuard><BoutiquesMarchés /></AuthGuard>}</Route>
        <Route path="/marches">{() => <AuthGuard><Marches /></AuthGuard>}</Route>
        <Route path="/boutiques">{() => <AuthGuard><Boutiques /></AuthGuard>}</Route>
        <Route path="/banques">{() => <AuthGuard><Banques /></AuthGuard>}</Route>
        <Route path="/stations">{() => <AuthGuard><Stations /></AuthGuard>}</Route>
        <Route path="/hopitaux">{() => <AuthGuard><Hopitaux /></AuthGuard>}</Route>
        <Route path="/universites">{() => <AuthGuard><Universites /></AuthGuard>}</Route>
        <Route path="/gares">{() => <AuthGuard><Gares /></AuthGuard>}</Route>
        <Route path="/cine">{() => <AuthGuard><Cine /></AuthGuard>}</Route>
        <Route path="/meteo">{() => <AuthGuard><Weather /></AuthGuard>}</Route>
        <Route path="/hotels">{() => <AuthGuard><Hotels /></AuthGuard>}</Route>
        <Route path="/cimetieres">{() => <AuthGuard><Cimetieres /></AuthGuard>}</Route>
        <Route path="/sonabel-onea">{() => <AuthGuard><SonabelOnea /></AuthGuard>}</Route>
        <Route path="/mairies-prefectures">{() => <AuthGuard><MairiesPrefectures /></AuthGuard>}</Route>
        <Route path="/telephonie">{() => <AuthGuard><Telephonie /></AuthGuard>}</Route>
        <Route path="/ministeres">{() => <AuthGuard><Ministeres /></AuthGuard>}</Route>
        <Route path="/lieux-de-culte">{() => <AuthGuard><LieuxDeCulte /></AuthGuard>}</Route>
        <Route path="/burkina-pratique" component={BurkinaPratique} />
        <Route path="/publier-offre" component={PublierOffre} />
        <Route path="/a-propos" component={APropos} />
        <Route path="/fiabilite" component={Fiabilite} />
        <Route path="/conditions" component={Conditions} />
        <Route path="/confidentialite" component={Confidentialite} />
        <Route path="/notifications" component={Notifications} />
        <Route path="/track/:shareToken" component={LiveTrack} />
        <Route path="/connexion" component={Connexion} />
        <Route path="/login" component={Connexion} />
        <Route path="/guide" component={Guide} />
        <Route path="/admin">{() => <AdminGuard><Admin /></AdminGuard>}</Route>
        <Route component={NotFound} />
      </Switch>
    </Suspense>
  );
}

function OfflineIndicator() {
  const [isOffline, setIsOffline] = useState(!navigator.onLine);

  useEffect(() => {
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  if (!isOffline) return null;

  return (
    <div className="fixed bottom-20 left-1/2 transform -translate-x-1/2 z-50 animate-in fade-in slide-in-from-bottom-2">
      <Badge variant="destructive" className="flex items-center gap-2 px-3 py-1 shadow-lg whitespace-nowrap">
        <WifiOff className="w-4 h-4" />
        <span>Mode hors-ligne - Données mises en cache</span>
      </Badge>
    </div>
  );
}

function AppContent() {
  const { isAuthenticated } = useAuth();
  useOnlineStatus(isAuthenticated);
  useOfflineCache();

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;

    const handleSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'PUSH_RECEIVED') {
        import('@/lib/notificationSound').then(({ playAlertSound }) => {
          playAlertSound();
        });
      }
    };

    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleSwMessage);
    };
  }, []);

  return (
    <>
      <Toaster />
      <OfflineIndicator />
      <Router />
      <Suspense fallback={<AppLoadingState />}>
        <ChatBot />
      </Suspense>
      <PWAInstallPrompt />
      <InteractiveTutorial />
    </>
  );
}

function AppLoadingState() {
  return (
    <div className="flex min-h-[60vh] w-full items-center justify-center bg-background p-6" role="status" aria-label="Chargement de BurkinaWatch">
      <div className="flex items-center gap-3 rounded-xl border border-border/80 bg-card px-5 py-4 text-sm text-muted-foreground shadow-sm">
        <Loader2 className="h-5 w-5 animate-spin text-primary" aria-hidden="true" />
        <span>Chargement de BurkinaWatch…</span>
      </div>
    </div>
  );
}

function AppErrorFallback({ error, resetError }: ErrorFallbackProps) {
  return (
    <div className="flex min-h-[60vh] w-full items-center justify-center bg-background p-6">
      <div className="max-w-md rounded-2xl border border-border/80 bg-card p-6 text-center shadow-md">
        <h1 className="font-display text-xl font-semibold text-foreground">La page n’a pas pu être chargée</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Réessayez. Si le problème persiste, rechargez le site.
        </p>
        {import.meta.env.DEV ? (
          <pre className="mt-3 max-h-32 overflow-auto rounded bg-muted p-3 text-left text-xs text-muted-foreground">
            {error.message}
          </pre>
        ) : null}
        <button
          type="button"
          onClick={resetError}
          className="mt-4 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
        >
          Réessayer
        </button>
      </div>
    </div>
  );
}

function App() {
  return (
    <HelmetProvider>
      <QueryClientProvider client={queryClient}>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <ThemeProvider>
            <StealthModeProvider>
              <TooltipProvider>
                <OnboardingProvider>
                  <ErrorBoundary FallbackComponent={AppErrorFallback}>
                    <AppContent />
                  </ErrorBoundary>
                </OnboardingProvider>
              </TooltipProvider>
            </StealthModeProvider>
          </ThemeProvider>
        </WouterRouter>
      </QueryClientProvider>
    </HelmetProvider>
  );
}

export default App;
