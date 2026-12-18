import { Button } from "@/components/ui/button";
import { Home, Map, Plus, AlertCircle, User } from "lucide-react";
import { Link, useLocation } from "wouter";
import { useAuth } from "@/hooks/useAuth";
import { OnboardingTip } from "@/components/OnboardingTip";

export default function BottomNav() {
  const [location] = useLocation();
  const { isAuthenticated } = useAuth();

  const navItems = [
    { icon: Home, label: "Accueil", path: "/", testId: "nav-home", color: "from-emerald-400 to-emerald-600", tipId: "nav-home", tip: "Tableau de bord principal" },
    { icon: Map, label: "Carte", path: "/carte", testId: "nav-map", color: "from-blue-400 to-blue-600", tipId: "nav-map", tip: "Carte interactive des alertes" },
    { icon: Plus, label: "Dénoncer", path: "/publier", testId: "nav-publish", highlight: true, color: "from-red-500 via-orange-400 to-yellow-400", tipId: "nav-publish", tip: "Signalez un incident" },
    { icon: AlertCircle, label: "SOS", path: "/fil-actualite", testId: "nav-sos", color: "from-red-500 to-red-600", tipId: "nav-sos", tip: "Fil des signalements" },
    { icon: User, label: "Profil", path: "/profil", testId: "nav-profile", color: "from-purple-400 to-purple-600", tipId: "nav-profile", tip: "Vos paramètres et contacts" },
  ];

  return (
    <nav 
       className={`fixed bottom-0 left-0 right-0 z-40 border-t border-border/80 shadow-[0_-8px_28px_hsl(150_20%_20%_/_0.06)] ${!isAuthenticated ? 'md:hidden' : ''}`}
      style={{
        background: "hsl(var(--background) / 0.97)",
        backdropFilter: "blur(18px)"
      }}
      data-testid="bottom-nav"
    >
        <div className="mx-auto relative flex min-h-[4.65rem] max-w-screen-xl items-center justify-around gap-1 px-2 pb-[env(safe-area-inset-bottom)] sm:px-4">
        {navItems.map((item, index) => {
          const Icon = item.icon;
          const isActive = location === item.path;
          
          return (
            <OnboardingTip 
              key={item.path} 
              id={item.tipId} 
              content={item.tip} 
              side="top"
              delay={500 + index * 800}
            >
              <Link href={item.path}>
                <Button
                variant="ghost"
                size="sm"
                className={`
                  group relative flex h-auto min-h-12 min-w-[3.5rem] flex-col items-center justify-center gap-1 rounded-xl px-3 py-2
                  transition-all duration-200 ease-out
                  ${item.highlight 
                    ? "text-destructive"
                    : isActive
                      ? "text-primary"
                      : "text-muted-foreground hover:text-foreground active:scale-[0.96]"
                  }
                `}
                data-testid={item.testId}
                aria-current={isActive ? "page" : undefined}
              >
                <div className={`
                  relative flex items-center justify-center transition-colors duration-200
                  ${item.highlight 
                     ? "rounded-2xl border border-destructive/20 bg-destructive/10 p-2"
                    : isActive
                       ? "rounded-2xl bg-primary/10 p-2"
                      : "p-2"
                  }
                  ${!item.highlight && !isActive ? "rounded-full group-hover:bg-muted" : ""}
                `}>
                  <Icon 
                    className={`
                      relative z-10 transition-colors duration-200
                      ${item.highlight 
                        ? "h-5 w-5 text-destructive"
                        : isActive
                          ? "h-5 w-5 text-primary"
                          : "h-5 w-5 text-muted-foreground group-hover:text-foreground"
                      }
                    `} 
                    strokeWidth={item.highlight || isActive ? 2.25 : 1.9}
                  />
                </div>
                
                {/* Label */}
                <span className={`
                  relative z-10 text-[10px] font-semibold tracking-wide transition-colors duration-200 sm:text-xs
                  ${isActive || item.highlight 
                    ? item.highlight ? "text-destructive" : "text-primary"
                    : "text-muted-foreground group-hover:text-foreground"
                  }
                `}>
                  {item.label}
                </span>
                
                {/* Active indicator bar */}
                {isActive && !item.highlight && (
                  <span className={`
                    absolute bottom-1 left-1/2 h-0.5 -translate-x-1/2 rounded-full bg-primary transition-all duration-200
                    ${isActive ? "w-6" : "w-0"}
                  `} />
                )}
              </Button>
              </Link>
            </OnboardingTip>
          );
        })}
      </div>
    </nav>
  );
}
