import { Link } from "wouter";
import { ShieldAlert, Lock, ArrowLeft, LogIn, Loader2 } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import Header from "@/components/Header";

interface AdminGuardProps {
  children: React.ReactNode;
}

export default function AdminGuard({ children }: AdminGuardProps) {
  const { isAuthenticated, isAdmin, isLoading, user } = useAuth();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background" data-testid="loading-admin-auth">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground">Vérification des autorisations administrateur…</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-background">
        <Header showNotifications={false} />
        <div className="mx-auto flex max-w-lg flex-col items-center px-4 py-20 text-center">
          <div className="mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400">
            <Lock className="h-8 w-8" />
          </div>
          <h1 className="text-2xl font-bold text-foreground" data-testid="admin-auth-required-title">
            Connexion administrateur requise
          </h1>
          <p className="mt-3 text-sm text-muted-foreground">
            Connectez-vous avec votre compte administrateur BurkinaWatch pour accéder à la console de pilotage.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link href="/connexion">
              <Button data-testid="button-admin-login">
                <LogIn className="mr-2 h-4 w-4" />
                Se connecter
              </Button>
            </Link>
            <Link href="/">
              <Button variant="outline">
                <ArrowLeft className="mr-2 h-4 w-4" />
                Retour à l'accueil
              </Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-background">
        <Header showNotifications={false} />
        <div className="mx-auto flex max-w-lg flex-col items-center px-4 py-20 text-center">
          <div className="mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-400">
            <ShieldAlert className="h-8 w-8" />
          </div>
          <h1 className="text-2xl font-bold text-foreground" data-testid="admin-forbidden-title">
            Accès refusé (403)
          </h1>
          <p className="mt-3 text-sm text-muted-foreground">
            Cet espace est strictement réservé aux administrateurs de BurkinaWatch. Le compte connecté
            {user?.email ? ` (${user.email})` : ""} ne dispose pas des droits nécessaires.
          </p>
          <div className="mt-6">
            <Link href="/">
              <Button variant="outline" data-testid="button-admin-back-home">
                <ArrowLeft className="mr-2 h-4 w-4" />
                Retour à l'accueil
              </Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
