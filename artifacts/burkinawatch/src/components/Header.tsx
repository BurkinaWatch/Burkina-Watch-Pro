import { Button } from "@/components/ui/button";
import { Moon, Sun, Menu, Bell, LogIn, User, EyeOff, Eye, ShieldCheck } from "lucide-react";
import { useTheme } from "./ThemeProvider";
import { useStealthMode } from "./StealthModeProvider";
import { useAuth } from "@/hooks/useAuth";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import HamburgerMenu from "./HamburgerMenu";
import LanguageSelector from "./LanguageSelector";
import BurkinaWatchLogo from "./BurkinaWatchLogo";
import { Link, useLocation } from "wouter";
import { useState, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { playNotificationSound } from "@/lib/notificationSound";
import { OfflineIndicator } from "./OfflineIndicator";

interface HeaderProps {
  onMenuClick?: () => void;
  showNotifications?: boolean;
  showLogout?: boolean;
}

function UnreadBadge() {
  const prevCountRef = useRef<number>(0);
  const { data } = useQuery<{ count: number }>({
    queryKey: ["/api/notifications/unread-count"],
    refetchInterval: 30000,
  });

  useEffect(() => {
    if (data && data.count > prevCountRef.current && prevCountRef.current !== 0) {
      playNotificationSound();
    }
    if (data) {
      prevCountRef.current = data.count;
    }
  }, [data]);

  if (!data || data.count === 0) return null;

  return (
    <span className="absolute -top-1 -right-1 bg-red-500 text-white text-xs rounded-full w-5 h-5 flex items-center justify-center animate-pulse">
      {data.count > 9 ? '9+' : data.count}
    </span>
  );
}

export default function Header({ onMenuClick, showNotifications = true, showLogout = true }: HeaderProps) {
  const { theme, setTheme } = useTheme();
  const { isStealthMode, toggleStealthMode } = useStealthMode();
  const { isAuthenticated, isAdmin, user } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [location, setLocation] = useLocation();
  const { t } = useTranslation();

  const handleNotificationClick = () => {
    if (location === "/notifications") {
      setLocation("/");
    } else {
      setLocation("/notifications");
    }
  };

  const handleLogin = () => {
    setLocation("/connexion");
  };

  const getInitials = () => {
    if (!user) return "U";
    const first = user.firstName?.[0] || "";
    const last = user.lastName?.[0] || "";
    return (first + last).toUpperCase() || "U";
  };

  return (
    <>
      <HamburgerMenu open={menuOpen} onOpenChange={setMenuOpen} />
      <header className="sticky top-0 z-40 w-full border-b border-border/80 bg-background/95 shadow-[0_1px_8px_hsl(150_20%_20%_/_0.04)] backdrop-blur supports-[backdrop-filter]:bg-background/90">
        <div className="mx-auto flex min-h-[4.25rem] max-w-[1440px] items-center justify-between gap-2 px-2 sm:gap-3 sm:px-5 md:px-7">
          <div className="flex min-w-0 items-center gap-1.5 sm:gap-3">
            <Button
              size="sm"
              onClick={() => setMenuOpen(true)}
              className="group relative min-h-10 shrink-0 border border-secondary/50 bg-primary text-primary-foreground shadow-sm transition-[transform,background-color,box-shadow] duration-200 hover:bg-primary/90 hover:shadow-md active:scale-[0.98]"
              data-testid="button-hamburger-menu"
              aria-label="Ouvrir le menu"
              title="Ouvrir le menu"
            >
              <Menu className="h-5 w-5 drop-shadow-md" />
              <span className="hidden text-xs font-semibold sm:inline">Menu</span>
            </Button>
            <Link href="/">
              <button
                aria-label={t("header.title")}
                className="flex min-w-0 cursor-pointer items-center gap-2 rounded-md text-left transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                <BurkinaWatchLogo size={36} />
                <div className="flex flex-col min-w-0">
                  <h1 className="max-w-[7.5rem] truncate whitespace-nowrap font-display text-sm font-extrabold tracking-tight text-destructive sm:max-w-none sm:text-base md:text-xl">{t("header.title")}</h1>
                  <p className="hidden truncate text-[10px] font-semibold leading-tight sm:block sm:text-xs md:text-sm">
                    <span className="text-destructive">{t("header.slogan.see")}</span>
                    <span className="hidden sm:inline"> </span>
                    <span className="text-secondary">{t("header.slogan.act")}</span>
                    <span className="hidden sm:inline"> </span>
                    <span className="text-primary">{t("header.slogan.protect")}</span>
                  </p>
                </div>
              </button>
            </Link>
          </div>

        <div className="flex shrink-0 items-center gap-0 sm:gap-2">
          <OfflineIndicator />
          {isAuthenticated ? (
            <>
              {isAdmin && (
                <Link href="/admin">
                  <Button
                    variant={location === "/admin" ? "default" : "outline"}
                    size="sm"
                    className="gap-1.5"
                    data-testid="button-admin-link"
                    title="Console d'administration"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span className="hidden md:inline text-xs font-semibold">Administration</span>
                  </Button>
                </Link>
              )}
              {showNotifications && (
                <Button
                  variant="ghost"
                  size="icon"
                  data-testid="button-notifications"
                  className="relative h-9 w-9 rounded-full p-0 sm:h-10 sm:w-10"
                  onClick={handleNotificationClick}
                  aria-label="Ouvrir les notifications"
                >
                  <Bell className="w-5 h-5" />
                  <UnreadBadge />
                </Button>
              )}
              <Link href="/profil">
                <Button variant="ghost" size="icon" className="h-9 w-9 sm:h-10 sm:w-10" data-testid="button-profile-link" aria-label="Ouvrir mon profil">
                  <Avatar className="w-8 h-8">
                    <AvatarImage src={user?.profileImageUrl || ""} style={{ objectFit: "cover" }} />
                    <AvatarFallback className="text-xs">{getInitials()}</AvatarFallback>
                  </Avatar>
                </Button>
              </Link>
            </>
          ) : (
            <Button
              size="sm"
              variant="ghost"
              onClick={handleLogin}
              data-testid="button-login"
              aria-label="Se connecter"
              title="Se connecter"
            >
              <LogIn className="w-4 h-4" />
              <span className="hidden text-xs sm:inline">Connexion</span>
            </Button>
          )}
          <LanguageSelector />
          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9 sm:h-10 sm:w-10"
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            data-testid="button-theme-toggle"
            aria-label={theme === "dark" ? "Passer au mode clair" : "Passer au mode sombre"}
            title={theme === "dark" ? "Passer au mode clair" : "Passer au mode sombre"}
          >
            {theme === "dark" ? (
              <Sun className="w-5 h-5" />
            ) : (
              <Moon className="w-5 h-5" />
            )}
          </Button>

        </div>
      </div>
    </header>
    </>
  );
}