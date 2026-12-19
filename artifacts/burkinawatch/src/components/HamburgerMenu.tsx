import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Link, useLocation } from "wouter";
import { Home, MapPin, FileText, AlertCircle, Heart, Info, Scale, User, LogOut, Cross, Newspaper, Calendar, Navigation, Sparkles, Bell, Shield, Utensils, ShoppingBag, Fuel, Store, Landmark, Bus, Film, Hospital, GraduationCap, Trophy, Hotel, BookOpen, Zap, Smartphone, Building2, Camera, Clock, Compass } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/hooks/useAuth";
import { useTranslation } from "react-i18next";
import BurkinaWatchLogo from "./BurkinaWatchLogo";
import { useToast } from "@/hooks/use-toast";

interface HamburgerMenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export default function HamburgerMenu({ open, onOpenChange }: HamburgerMenuProps) {
  const [location, setLocation] = useLocation();
  const { isAuthenticated, isAdmin, user } = useAuth();
  const { t } = useTranslation();
  const { toast } = useToast();

  const handleLogout = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      window.location.href = "/";
    } catch (error) {
      window.location.href = "/";
    }
  };

  // Navigation principale - Actions principales
  const mainMenuItems = [
    { href: "/", icon: Home, label: t("nav.home"), color: "text-primary" },
    { href: "/burkina-pratique", icon: Compass, label: "Burkina Pratique", color: "text-amber-600 dark:text-amber-400" },
    { href: "/ajouter-etablissement", icon: Store, label: "Ajouter un établissement", color: "text-emerald-600 dark:text-emerald-400" },
    { href: "/carte", icon: MapPin, label: t("nav.map"), color: "text-green-600 dark:text-green-500" },
    { href: "/feed", icon: FileText, label: t("nav.feed"), color: "text-blue-600 dark:text-blue-500" },
    { href: "/sos", icon: AlertCircle, label: t("nav.sos"), color: "text-red-600 dark:text-red-500" },
    { href: "/classement", icon: Trophy, label: "Classement", color: "text-yellow-600 dark:text-yellow-500" },
  ];

  // Services & Actualités - Nouvelles fonctionnalités en avant
  const servicesItems = [
    { href: "/bulletin", icon: Newspaper, label: "Actualités", color: "text-yellow-700 dark:text-yellow-500" },
    { href: "/events", icon: Calendar, label: t("nav.events"), color: "text-purple-600 dark:text-purple-500" },
    { href: "/tracking-live", icon: Navigation, label: t("nav.tracking"), color: "text-cyan-600 dark:text-cyan-500" },
    { href: "/surveillance", icon: Camera, label: "Surveillance", color: "text-green-600 dark:text-green-500" },
    { href: "/streetview", icon: Camera, label: t("nav.streetview"), color: "text-green-600 dark:text-green-500", disabled: false },
  ];

  // Services d'urgence - Groupés logiquement
  const urgenceItems = [
    { href: "/urgences", icon: AlertCircle, label: t("nav.urgences"), color: "text-orange-600 dark:text-orange-500" },
    { href: "/pharmacies", icon: Cross, label: "Pharmacies du Faso", color: "text-red-500 dark:text-red-400" },
    { href: "/hopitaux", icon: Hospital, label: "Hôpitaux & Santé", color: "text-red-600 dark:text-red-500" },
  ];

  // Vie Quotidienne - Restaurants et Commerces
  const vieQuotidienneItems = [
    { href: "/telephonie", icon: Smartphone, label: "Agences Téléphonie", color: "text-orange-500 dark:text-orange-400" },
    { href: "/banques", icon: Landmark, label: "Banques", color: "text-blue-600 dark:text-blue-500" },
    { href: "/boutiques", icon: ShoppingBag, label: "Boutiques", color: "text-pink-600 dark:text-pink-500" },
    { href: "/cimetieres", icon: Cross, label: "Cimetières", color: "text-slate-600 dark:text-slate-500" },
    { href: "/lieux-de-culte", icon: Heart, label: "Églises & Mosquées", color: "text-emerald-600 dark:text-emerald-500" },
    { href: "/gares", icon: Bus, label: "Gares Routières", color: "text-blue-600 dark:text-blue-500" },
    { href: "/hotels", icon: Hotel, label: "Hôtels & Auberges", color: "text-indigo-600 dark:text-indigo-500" },
    { href: "/mairies-prefectures", icon: Landmark, label: "Mairies & Préfectures", color: "text-blue-600 dark:text-blue-500" },
    { href: "/marches", icon: Store, label: "Marchés", color: "text-amber-700 dark:text-amber-400" },
    { href: "/ministeres", icon: Building2, label: "Ministères", color: "text-red-600 dark:text-red-500" },
    { href: "/cine", icon: Film, label: "Programme Ciné", color: "text-pink-600 dark:text-pink-500" },
    { href: "/restaurants", icon: Utensils, label: "Marquis - Restau - Bars - Cafés", color: "text-amber-600 dark:text-amber-500" },
    { href: "/sonabel-onea", icon: Zap, label: "SONABEL & ONEA", color: "text-amber-500 dark:text-amber-400" },
    { href: "/stations", icon: Fuel, label: "Stations-Service", color: "text-red-600 dark:text-red-500" },
    { href: "/universites", icon: GraduationCap, label: "Universités & Instituts", color: "text-indigo-600 dark:text-indigo-500" },
  ];

  // Informations & Engagement
  const infoItems = [
    { href: "/guide", icon: BookOpen, label: "Guide", color: "text-green-600 dark:text-green-500" },
    { href: "/a-propos", icon: Info, label: t("nav.about"), color: "text-slate-600 dark:text-slate-400" },
    { href: "/conditions", icon: Scale, label: t("nav.conditions"), color: "text-gray-600 dark:text-gray-400" },
  ];

  const onClose = () => onOpenChange(false);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="left" className="w-80 p-0 bg-gradient-to-b from-background via-background to-muted/20">
        <div className="flex flex-col h-full">
          {/* En-tête amélioré avec icône */}
          <SheetHeader className="p-6 pb-4 border-b bg-gradient-to-r from-green-50 to-yellow-50 dark:from-green-950/20 dark:to-yellow-950/20">
            <div className="flex items-center gap-3 mb-2">
              <div className="w-12 h-12 rounded-xl shadow-md flex items-center justify-center">
                <BurkinaWatchLogo className="w-10 h-10" />
              </div>
              <div>
                <SheetTitle className="text-left">
                  <span className="text-red-600 dark:text-red-500 font-bold text-xl">{t("header.title")}</span>
                </SheetTitle>
                <p className="text-xs text-left font-medium">
                  <span className="text-red-600 dark:text-red-500">{t("header.slogan.see")}</span>{" "}
                  <span className="text-yellow-700 dark:text-yellow-400">{t("header.slogan.act")}</span>{" "}
                  <span className="text-green-700 dark:text-green-500">{t("header.slogan.protect")}</span>
                </p>
              </div>
            </div>
          </SheetHeader>

          <div className="flex-1 overflow-y-auto py-4">
            {/* Navigation principale - Design amélioré */}
            <div className="px-3 mb-4">
              <div className="flex items-center gap-2 mb-3 px-2">
                <div className="w-1 h-5 bg-gradient-to-b from-red-500 via-yellow-500 to-green-500 rounded-full"></div>
                <p className="text-xs font-bold text-foreground uppercase tracking-wider">
                  {t("nav.navigation")}
                </p>
              </div>
              <nav className="space-y-1.5">
                {mainMenuItems.map((item) => (
                  <Link key={item.href} href={item.href}>
                    <Button
                      variant="ghost"
                      className="w-full justify-start gap-3 h-11 rounded-xl hover:bg-accent/80 hover:scale-[1.02] transition-all duration-200 group relative overflow-hidden"
                      onClick={() => onOpenChange(false)}
                      data-testid={`menu-${item.label.toLowerCase()}`}
                    >
                      <div className="absolute inset-0 bg-gradient-to-r from-transparent via-primary/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                      <item.icon className={`w-5 h-5 ${item.color} group-hover:scale-110 transition-transform`} />
                      <span className="font-medium">{item.label}</span>
                    </Button>
                  </Link>
                ))}
              </nav>
            </div>

            <Separator className="my-3" />

            {/* Services & Actualités */}
            <div className="px-3 mb-4">
              <div className="flex items-center gap-2 mb-3 px-2">
                <Sparkles className="w-4 h-4 text-yellow-600 dark:text-yellow-500" />
                <p className="text-xs font-bold text-foreground uppercase tracking-wider">
                  {t("nav.services")}
                </p>
              </div>
              <nav className="space-y-1.5">
                {servicesItems.map((item) =>
                  item.disabled ? (
                    <Button
                      key={item.href}
                      variant="ghost"
                      className="w-full justify-start gap-3 h-11 rounded-xl opacity-50 cursor-not-allowed select-none"
                      onClick={() => {
                        toast({
                          title: "Fonctionnalité à venir",
                          description: "Street View sera disponible très prochainement. Restez connectés !",
                          duration: 3000,
                        });
                      }}
                      data-testid={`menu-${item.label.toLowerCase().replace(/\s+/g, '-')}`}
                    >
                      <item.icon className={`w-5 h-5 ${item.color}`} />
                      <span className="font-medium text-muted-foreground">{item.label}</span>
                      <Clock className="w-3.5 h-3.5 ml-auto text-muted-foreground/60" />
                    </Button>
                  ) : (
                    <Link key={item.href} href={item.href}>
                      <Button
                        variant="ghost"
                        className="w-full justify-start gap-3 h-11 rounded-xl hover:bg-accent/80 hover:scale-[1.02] transition-all duration-200 group relative overflow-hidden"
                        onClick={() => onOpenChange(false)}
                        data-testid={`menu-${item.label.toLowerCase().replace(/\s+/g, '-')}`}
                      >
                        <div className="absolute inset-0 bg-gradient-to-r from-transparent via-yellow-500/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                        <item.icon className={`w-5 h-5 ${item.color} group-hover:scale-110 transition-transform`} />
                        <span className="font-medium">{item.label}</span>
                      </Button>
                    </Link>
                  )
                )}
              </nav>
            </div>

            <Separator className="my-3" />

            {/* Services d'urgence */}
            <div className="px-3 mb-4">
              <div className="flex items-center gap-2 mb-3 px-2">
                <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-500" />
                <p className="text-xs font-bold text-foreground uppercase tracking-wider">
                  {t("nav.emergency")}
                </p>
              </div>
              <nav className="space-y-1.5">
                {urgenceItems.map((item) => (
                  <Link key={item.href} href={item.href}>
                    <Button
                      variant="ghost"
                      className="w-full justify-start gap-3 h-11 rounded-xl hover:bg-red-50 dark:hover:bg-red-950/20 hover:scale-[1.02] transition-all duration-200 group relative overflow-hidden"
                      onClick={() => onOpenChange(false)}
                      data-testid={`menu-${item.label.toLowerCase().replace(/\s+/g, '-')}`}
                    >
                      <div className="absolute inset-0 bg-gradient-to-r from-transparent via-red-500/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                      <item.icon className={`w-5 h-5 ${item.color} group-hover:scale-110 transition-transform`} />
                      <span className="font-medium">{item.label}</span>
                    </Button>
                  </Link>
                ))}
              </nav>
            </div>

            <Separator className="my-3" />

            {/* Vie Quotidienne */}
            <div className="px-3 mb-4">
              <div className="flex items-center gap-2 mb-3 px-2">
                <ShoppingBag className="w-4 h-4 text-pink-600 dark:text-pink-500" />
                <p className="text-xs font-bold text-foreground uppercase tracking-wider">
                  Vie Quotidienne
                </p>
              </div>
              <nav className="space-y-1.5">
                {vieQuotidienneItems.map((item) => (
                  <Link key={item.href} href={item.href}>
                    <Button
                      variant="ghost"
                      className="w-full justify-start gap-3 h-11 rounded-xl hover:bg-pink-50 dark:hover:bg-pink-950/20 hover:scale-[1.02] transition-all duration-200 group relative overflow-hidden"
                      onClick={() => onOpenChange(false)}
                      data-testid={`menu-${item.label.toLowerCase().replace(/\s+/g, '-')}`}
                    >
                      <div className="absolute inset-0 bg-gradient-to-r from-transparent via-pink-500/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                      <item.icon className={`w-5 h-5 ${item.color} group-hover:scale-110 transition-transform`} />
                      <span className="font-medium">{item.label}</span>
                    </Button>
                  </Link>
                ))}
              </nav>
            </div>

            <Separator className="my-3" />

            {/* Informations */}
            <div className="px-3 mb-4">
              <div className="flex items-center gap-2 mb-3 px-2">
                <Info className="w-4 h-4 text-blue-600 dark:text-blue-500" />
                <p className="text-xs font-bold text-foreground uppercase tracking-wider">
                  {t("nav.info")}
                </p>
              </div>
              <nav className="space-y-1.5">
                {infoItems.map((item) => (
                  <Link key={item.href} href={item.href}>
                    <Button
                      variant="ghost"
                      className="w-full justify-start gap-3 h-10 rounded-xl hover:bg-accent/60 transition-all duration-200 group"
                      onClick={() => onOpenChange(false)}
                      data-testid={`menu-${item.label.toLowerCase().replace(/\s+/g, '-')}`}
                    >
                      <item.icon className={`w-4 h-4 ${item.color} group-hover:scale-110 transition-transform`} />
                      <span className="text-sm">{item.label}</span>
                    </Button>
                  </Link>
                ))}
              </nav>
            </div>

            <Separator className="my-3" />

            <div className="px-3 mb-4">
              <div className="flex items-center gap-2 mb-3 px-2">
                <User className="w-4 h-4 text-primary" />
                <p className="text-xs font-bold text-foreground uppercase tracking-wider">
                  {isAuthenticated ? t("nav.account") : "Actions"}
                </p>
              </div>
              <nav className="space-y-1.5">
                <Link href="/contribuer">
                  <Button
                    variant="ghost"
                    className="w-full justify-start gap-3 h-11 rounded-xl transition-all duration-200 group"
                    onClick={() => onOpenChange(false)}
                    data-testid="menu-contribuer"
                  >
                    <Heart className="w-5 h-5 text-pink-600 dark:text-pink-500 group-hover:scale-110 transition-transform" />
                    <span className="font-medium">{t("nav.contribute")}</span>
                  </Button>
                </Link>
                {isAuthenticated && (
                  <>
                    {isAdmin && (
                      <Link href="/admin">
                        <Button
                          variant="ghost"
                          className="w-full justify-start gap-3 h-11 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 transition-all duration-200 group"
                          onClick={() => onOpenChange(false)}
                          data-testid="menu-administration"
                        >
                          <Shield className="w-5 h-5 group-hover:scale-110 transition-transform" />
                          <span className="font-semibold">Administration</span>
                        </Button>
                      </Link>
                    )}
                    <Link href="/profil">
                      <Button
                        variant="ghost"
                        className="w-full justify-start gap-3 h-11 rounded-xl transition-all duration-200 group"
                        onClick={() => onOpenChange(false)}
                        data-testid="menu-profil"
                      >
                        <User className="w-5 h-5 text-primary group-hover:scale-110 transition-transform" />
                        <span className="font-medium">{t("nav.profile")}</span>
                      </Button>
                    </Link>
                    <Button
                      variant="ghost"
                      className="w-full justify-start gap-3 h-11 rounded-xl text-red-600 dark:text-red-500 transition-all duration-200 group"
                      onClick={() => {
                        onOpenChange(false);
                        handleLogout();
                      }}
                      data-testid="menu-logout"
                    >
                      <LogOut className="w-5 h-5 group-hover:scale-110 transition-transform" />
                      <span className="font-medium">{t("nav.logout")}</span>
                    </Button>
                  </>
                )}
              </nav>
            </div>
          </div>

          {/* Footer redesigné */}
          <div className="p-4 border-t bg-gradient-to-r from-green-50 to-yellow-50 dark:from-green-950/20 dark:to-yellow-950/20">
            <div className="flex items-center justify-center gap-2 mb-2">
              <div className="w-2 h-2 rounded-full bg-red-500 animate-pulse"></div>
              <div className="w-2 h-2 rounded-full bg-yellow-500 animate-pulse" style={{ animationDelay: '0.2s' }}></div>
              <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" style={{ animationDelay: '0.4s' }}></div>
            </div>
            <p className="text-xs text-center font-bold text-foreground">
              Burkina Watch v1.2
            </p>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}