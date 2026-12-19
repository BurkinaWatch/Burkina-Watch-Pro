import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MapPin, Phone, Clock, Globe, Mail, ExternalLink, Locate, Activity, ShieldCheck, UtensilsCrossed, Star, DollarSign, Share2, MessageCircle, Camera, Pencil, AlertTriangle, ShoppingBag, CheckCircle2, XCircle } from "lucide-react";
import type { Place } from "@shared/schema";
import { SourceBadge } from "./SourceBadge";
import { LocationValidator } from "./LocationValidator";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { getCurrentMobileMoneyStatus, getFreshnessClasses, getPlaceFreshness } from "@/lib/placeFreshness";
import { PlacePracticalContext } from "./PlacePracticalContext";
import { ProtectTripDialog } from "./ProtectTripDialog";
import { RouteWithContextButton } from "./RouteWithContextButton";

interface PlaceWithDistance extends Place {
  distance?: number;
  placeContributions?: Array<{
    id: string;
    contributionType?: string | null;
    description: string;
    medias?: string[] | null;
    createdAt?: string | Date | null;
    moderationStatus?: string | null;
  }>;
  placeContributionSummary?: {
    approved?: number;
    pending?: number;
    needsInfo?: number;
    rejected?: number;
  };
}

interface PlaceCardProps {
  place: PlaceWithDistance;
  showPracticalContext?: boolean;
}

const PLACE_TYPE_LABELS: Record<string, string> = {
  pharmacy: "Pharmacie",
  restaurant: "Restaurant",
  fuel: "Station-service",
  marketplace: "Marché",
  shop: "Boutique",
  hotel: "Hôtel",
  bank: "Banque",
  hospital: "Établissement de santé",
  clinic: "Clinique",
  university: "Université",
  professional_service: "Entreprise ou service",
  other: "Autre établissement",
};

const PLACE_TYPE_COLORS: Record<string, string> = {
  pharmacy: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400",
  restaurant: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400",
  fuel: "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400",
  marketplace: "bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-400",
  shop: "bg-pink-100 text-pink-800 dark:bg-pink-900/30 dark:text-pink-400",
};

export function PlaceCard({ place, showPracticalContext = true }: PlaceCardProps) {
  const { toast } = useToast();
  const { user } = useAuth();
  const typeLabel = PLACE_TYPE_LABELS[place.placeType] || place.placeType;
  const typeColor = PLACE_TYPE_COLORS[place.placeType] || "bg-muted text-muted-foreground";
  
  const tags = (place.tags || {}) as Record<string, string>;
  
  // Extraire les noms si place.name est vide (souvent le cas dans les tags OSM)
  const displayName = place.name || tags.name || tags["name:fr"] || tags["name:en"] || tags.operator || tags.brand || tags.owner || tags.ref || "Établissement sans nom";
  
  // Liste des plats vendus (si disponible dans les tags)
  const plats = tags.plats || tags.menu || tags.dishes || tags.cuisine;
  
  // Extraire les spécialités et services pour l'affichage enrichi
  const specialites = tags.specialites || tags.cuisine || tags.speciality;
  const services = tags.services || (place.placeType === "hospital" ? "Urgences, Consultations, Hospitalisation" : null);

  // Données Google Places
  const rating = tags.rating ? parseFloat(tags.rating) : null;
  const ratingCount = tags.ratingCount ? parseInt(tags.ratingCount) : null;
  const priceLevel = tags.priceLevel || null;
  const description = tags.description || null;

  // Nom de l'établissement pour la source si c'est une donnée enrichie
  const sourceName = place.source?.startsWith("PUBLIC:")
    ? place.source.slice("PUBLIC:".length)
    : place.source && place.source !== "OSM" && place.source !== "Fallback" && place.source !== "OpenStreetMap"
      ? place.source
      : "DATABASE";

  const imageUrl = place.imageUrl || tags.photoUrl || tags.image || tags.photo || tags["image:url"] || null;
  const website = place.website || tags.website || tags["contact:website"] || tags.sourceUrl || null;
  const email = place.email || tags.email || tags["contact:email"] || null;
  const phone = place.telephone || tags.phone || tags["contact:phone"] || tags["phone:mobile"] || null;
  const whatsappPhone = tags.whatsapp || phone;
  const facebookUrl = tags.facebookUrl || tags.facebook || tags["contact:facebook"] || null;
  const openingHours = place.horaires || tags.opening_hours || tags["service_times"] || null;
  const brand = tags.brand || tags.operator || null;
  const freshness = getPlaceFreshness(place);
  const mobileMoneyStatus = getCurrentMobileMoneyStatus(tags);
  const budget = tags.budget || tags.price || tags.priceRange || null;
  const listedServices = tags.services || tags.service || null;
  const listedProducts = tags.products || tags.product || null;
  const isPublicSource = place.source?.startsWith("PUBLIC:");
  const sourceLabel = isPublicSource ? place.source.slice("PUBLIC:".length) : null;
  const approvedContributions = place.placeContributions || [];
  const approvedContributionMedia = approvedContributions.flatMap((contribution) =>
    contribution.contributionType === "place_media" && Array.isArray(contribution.medias)
      ? contribution.medias.filter((media): media is string => typeof media === "string" && media !== "[MEDIA_DATA]")
      : [],
  );
  const legacyCitizenMedia = Array.isArray(tags.citizenMedia)
    ? tags.citizenMedia.filter((media): media is string => typeof media === "string")
    : [];
  const citizenMedia = [...legacyCitizenMedia, ...approvedContributionMedia];
  const mediaGallery = [imageUrl, ...citizenMedia].filter((media, index, all): media is string => Boolean(media) && all.indexOf(media) === index);
  const approvedCorrections = approvedContributions.filter(
    (contribution) => contribution.contributionType === "place_correction",
  );
  const pendingContributionCount =
    (place.placeContributionSummary?.pending || 0) + (place.placeContributionSummary?.needsInfo || 0);

  const cleanPhone = whatsappPhone ? String(whatsappPhone).replace(/[^\d+]/g, "") : null;

  const openLocation = () => {
    const url = `https://www.google.com/maps?q=${place.latitude},${place.longitude}`;
    window.open(url, "_blank");
  };

  const sharePlace = async () => {
    const mapsUrl = `https://www.google.com/maps?q=${place.latitude},${place.longitude}`;
    const shareData = { title: displayName, text: `${displayName} — ${place.address || "Burkina Faso"}`, url: mapsUrl };
    try {
      if (navigator.share) {
        await navigator.share(shareData);
      } else {
        await navigator.clipboard.writeText(mapsUrl);
        toast({ title: "Lien copié", description: "Le lien de la carte a été copié." });
      }
    } catch {
      // Annuler le partage natif ne doit pas afficher une erreur.
    }
  };

  const openContribution = (kind: "correction" | "photo") => {
    const params = new URLSearchParams({
      contribution: kind,
      placeId: place.id,
      placeName: displayName,
    });
    window.location.assign(`/publier?${params.toString()}`);
  };

  return (
    <Card data-testid={`card-place-${place.id}`} className="overflow-hidden">
      {mediaGallery.length > 0 && (
        <div className="relative h-40 w-full overflow-hidden bg-muted">
          {mediaGallery[0].match(/\.(mp4|webm|mov)(\?|$)/i) ? (
            <video src={mediaGallery[0]} className="w-full h-full object-cover" controls muted />
          ) : (
            <img
              src={mediaGallery[0]}
              alt={place.name}
              className="w-full h-full object-cover"
              onError={(e) => {
                (e.target as HTMLImageElement).style.display = "none";
              }}
            />
          )}
          {mediaGallery.length > 1 && (
            <div className="absolute bottom-2 left-2 right-2 flex gap-1.5 overflow-x-auto">
              {mediaGallery.slice(1, 4).map((media) => (
                <img key={media} src={media} alt="" className="h-10 w-10 rounded border border-white/80 object-cover" loading="lazy" />
              ))}
            </div>
          )}
        </div>
      )}
      
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <CardTitle className="text-base font-semibold leading-tight" data-testid={`text-place-name-${place.id}`}>
            {displayName}
          </CardTitle>
          <Badge className={`text-xs ${typeColor}`} variant="secondary">
            {typeLabel}
          </Badge>
        </div>
        {brand && (
          <p className="text-xs text-muted-foreground">{brand}</p>
        )}
        {(rating || priceLevel) && (
          <div className="flex items-center gap-3 mt-1">
            {rating && (
              <div className="flex items-center gap-1">
                <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                <span className="text-sm font-medium">{rating.toFixed(1)}</span>
                {ratingCount && (
                  <span className="text-xs text-muted-foreground">({ratingCount})</span>
                )}
              </div>
            )}
            {priceLevel && (
              <Badge variant="outline" className="text-xs py-0 h-5">
                <DollarSign className="w-3 h-3 mr-1" />
                {priceLevel}
              </Badge>
            )}
          </div>
        )}
        {description && (
          <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{description}</p>
        )}
        {tags.practicalInfo && (
          <p className="text-xs text-muted-foreground">{String(tags.practicalInfo)}</p>
        )}
        <div className="mt-2">
          <SourceBadge 
            source={sourceName}
            confidenceScore={place.confidenceScore}
            verificationStatus={place.verificationStatus}
            confirmations={place.confirmations}
            reports={place.reports}
            size="sm"
          />
          {typeof tags.provenance === "string" && (
            <p className="mt-1 text-[11px] text-muted-foreground">
              Origine : {tags.provenance}
            </p>
          )}
        </div>
        <div className={`mt-2 rounded-md border px-2.5 py-1.5 text-xs ${getFreshnessClasses(freshness.tone)}`}>
          <div className="flex items-center gap-1.5 font-medium">
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-current opacity-70" />
            <span>{freshness.label}</span>
          </div>
          <p className="mt-0.5 opacity-85">{freshness.detail}</p>
            {freshness.checkedAt && (
              <p className="mt-0.5 opacity-75">
                Mise à jour : {freshness.checkedAt.toLocaleDateString("fr-FR")}
              </p>
            )}
        </div>
      </CardHeader>
      
      <CardContent className="space-y-3">
        {place.distance !== undefined && (
          <div className="bg-primary/10 border border-primary/20 rounded-md p-2 flex items-center gap-2">
            <Locate className="h-4 w-4 text-primary" />
            <span className="text-sm font-semibold text-primary">
              {place.distance < 1 
                ? `${Math.round(place.distance * 1000)} m` 
                : `${place.distance.toFixed(1)} km`}
            </span>
            <span className="text-xs text-muted-foreground">de vous</span>
          </div>
        )}
        <button
          onClick={openLocation}
          className="flex items-start gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors w-full text-left group"
          data-testid={`button-location-${place.id}`}
        >
          <MapPin className="w-4 h-4 flex-shrink-0 mt-0.5 text-primary" />
          <span className="group-hover:underline" data-testid={`text-place-location-${place.id}`}>
            {place.address || [place.quartier, place.ville, place.region].filter(Boolean).join(", ") || "Voir sur la carte"}
          </span>
        </button>
        
        {openingHours && (
          <div className="flex items-start gap-2 text-sm text-muted-foreground">
            <Clock className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <span className="break-words">{openingHours}</span>
          </div>
        )}

        {budget && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <DollarSign className="w-4 h-4 flex-shrink-0 text-primary/70" />
            <span>Budget indiqué : {String(budget)}</span>
          </div>
        )}

        {listedServices && (
          <div className="flex items-start gap-2 text-sm text-muted-foreground">
            <ShieldCheck className="w-4 h-4 flex-shrink-0 text-primary/70" />
            <span>{String(listedServices)}</span>
          </div>
        )}

        {listedProducts && (
          <div className="flex items-start gap-2 text-sm text-muted-foreground">
            <ShoppingBag className="w-4 h-4 flex-shrink-0 text-primary/70" />
            <span className="text-xs line-clamp-2">Produits : {String(listedProducts)}</span>
          </div>
        )}

        {mobileMoneyStatus && (
          <div className={`flex items-start gap-2 rounded-md border p-2 text-xs ${
            mobileMoneyStatus.tone === "available"
              ? "border-green-200 bg-green-50 text-green-800 dark:border-green-900 dark:bg-green-950/30 dark:text-green-300"
              : mobileMoneyStatus.tone === "closed"
                ? "border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300"
                : "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300"
          }`}>
            {mobileMoneyStatus.tone === "available" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : mobileMoneyStatus.tone === "closed" ? (
              <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>{mobileMoneyStatus.label}</span>
          </div>
        )}

        {specialites && (
          <div className="flex items-start gap-2 text-sm text-muted-foreground">
            <Activity className="w-4 h-4 flex-shrink-0 mt-0.5 text-primary/70" />
            <div className="flex flex-wrap gap-1">
              {String(specialites).split(/[,;]/).map((s, i) => (
                <Badge key={i} variant="outline" className="text-[10px] py-0 h-4 bg-primary/5 border-primary/20">
                  {s.trim()}
                </Badge>
              ))}
            </div>
          </div>
        )}

        {services && (
          <div className="flex items-start gap-2 text-sm text-muted-foreground">
            <ShieldCheck className="w-4 h-4 flex-shrink-0 mt-0.5 text-primary/70" />
            <span className="text-xs line-clamp-2 italic">{String(services)}</span>
          </div>
        )}

        {showPracticalContext && (
          <PlacePracticalContext placeId={place.id} freshness={freshness} />
        )}

        {plats && (
          <div className="flex items-start gap-2 text-sm text-muted-foreground">
            <UtensilsCrossed className="w-4 h-4 flex-shrink-0 mt-0.5 text-primary/70" />
            <div className="flex flex-col gap-1">
              <span className="text-xs font-semibold">Au menu :</span>
              <span className="text-xs line-clamp-2">{String(plats)}</span>
            </div>
          </div>
        )}
        
        {phone && (
          <div className="flex items-center gap-2 text-sm">
            <Phone className="w-4 h-4 flex-shrink-0 text-muted-foreground" />
            <a 
              href={`tel:${phone.replace(/\s/g, '')}`} 
              className="text-primary hover:underline"
              data-testid={`link-phone-${place.id}`}
            >
              {phone}
            </a>
          </div>
        )}

        {cleanPhone && (
          <a
            href={`https://wa.me/${cleanPhone.replace(/^\+/, "")}?text=${encodeURIComponent(`Bonjour, je souhaite vérifier les informations de ${displayName}.`)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2 text-sm text-green-700 hover:underline dark:text-green-400"
          >
            <MessageCircle className="w-4 h-4 flex-shrink-0" />
            WhatsApp
          </a>
        )}

        {facebookUrl && /^https:\/\//i.test(String(facebookUrl)) && (
          <a
            href={String(facebookUrl)}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2 text-sm text-primary hover:underline"
          >
            <ExternalLink className="w-4 h-4 flex-shrink-0" />
            Page Facebook
          </a>
        )}
        
        {email && (
          <div className="flex items-center gap-2 text-sm">
            <Mail className="w-4 h-4 flex-shrink-0 text-muted-foreground" />
            <a 
              href={`mailto:${email}`} 
              className="text-primary hover:underline truncate"
              data-testid={`link-email-${place.id}`}
            >
              {email}
            </a>
          </div>
        )}
        
        {website && (
          <div className="flex items-center gap-2 text-sm">
            <Globe className="w-4 h-4 flex-shrink-0 text-muted-foreground" />
            <a 
              href={website.startsWith('http') ? website : `https://${website}`} 
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary hover:underline truncate"
              data-testid={`link-website-${place.id}`}
            >
              {sourceLabel ? `Voir la boutique ${sourceLabel}` : website.replace(/^https?:\/\//, '').replace(/\/$/, '')}
            </a>
          </div>
        )}

        {citizenMedia.length > 0 && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Camera className="w-4 h-4 flex-shrink-0 text-primary/70" />
            <span>
              {approvedContributionMedia.length > 0 ? "Média citoyen validé" : "Média citoyen historique"} · {citizenMedia.length} média{citizenMedia.length > 1 ? "s" : ""}
            </span>
          </div>
        )}

        {approvedCorrections.length > 0 && (
          <div className="rounded-md border border-emerald-200 bg-emerald-50/60 p-3 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/20">
            <div className="mb-2 flex items-center gap-1.5 font-semibold text-emerald-800 dark:text-emerald-300">
              <ShieldCheck className="h-4 w-4" />
              Corrections validées
            </div>
            <div className="space-y-2">
              {approvedCorrections.slice(0, 3).map((contribution) => {
                const createdAt = contribution.createdAt ? new Date(contribution.createdAt) : null;
                const isRecent = createdAt ? Date.now() - createdAt.getTime() < 90 * 24 * 60 * 60 * 1000 : false;
                return (
                  <div key={contribution.id} className="border-l-2 border-emerald-400 pl-2">
                    <p className="line-clamp-3 text-foreground">{contribution.description}</p>
                    <p className="mt-1 text-muted-foreground">
                      Validée · {createdAt ? createdAt.toLocaleDateString("fr-FR") : "date inconnue"} · fraîcheur {isRecent ? "récente" : "ancienne"}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {pendingContributionCount > 0 && (
          <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50/70 p-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/20 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
            <span>
              {pendingContributionCount} contribution{pendingContributionCount > 1 ? "s" : ""} citoyenne{pendingContributionCount > 1 ? "s" : ""} en attente de modération. Elle{pendingContributionCount > 1 ? "s" : ""} n'est pas encore affichée{pendingContributionCount > 1 ? "s" : ""}.
            </span>
          </div>
        )}

        <div className="pt-3 border-t space-y-3">
          <LocationValidator
            placeId={place.id}
            initialConfirmations={place.confirmations || 0}
            initialReports={place.reports || 0}
            compact
          />
          <div className="flex flex-wrap gap-2">
            {user && Number.isFinite(Number(place.latitude)) && Number.isFinite(Number(place.longitude)) ? (
              <ProtectTripDialog
                placeId={place.id}
                placeName={displayName}
                latitude={place.latitude}
                longitude={place.longitude}
              />
            ) : null}
            <Button variant="outline" size="sm" className="gap-1.5" onClick={sharePlace}>
              <Share2 className="w-3.5 h-3.5" />
              Partager
            </Button>
            <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => openContribution("correction")}>
              <Pencil className="w-3.5 h-3.5" />
              Corriger
            </Button>
            <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => openContribution("photo")}>
              <Camera className="w-3.5 h-3.5" />
              Ajouter une photo
            </Button>
          </div>
          <RouteWithContextButton
            placeId={place.id}
            latitude={place.latitude}
            longitude={place.longitude}
          />
        </div>
      </CardContent>
    </Card>
  );
}

export function PlaceCardSkeleton() {
  return (
    <Card className="animate-pulse overflow-hidden">
      <div className="h-40 bg-muted" />
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between gap-2">
          <div className="h-5 w-2/3 bg-muted rounded" />
          <div className="h-5 w-16 bg-muted rounded" />
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex items-center gap-2">
          <div className="h-4 w-4 bg-muted rounded" />
          <div className="h-4 w-3/4 bg-muted rounded" />
        </div>
        <div className="flex items-center gap-2">
          <div className="h-4 w-4 bg-muted rounded" />
          <div className="h-4 w-1/2 bg-muted rounded" />
        </div>
        <div className="pt-3 border-t">
          <div className="h-9 w-full bg-muted rounded" />
        </div>
      </CardContent>
    </Card>
  );
}
