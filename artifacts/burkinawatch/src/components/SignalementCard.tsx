import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import CategoryBadge from "./CategoryBadge";
import StatutBadge from "./StatutBadge";
import EditSignalementDialog from "./EditSignalementDialog";
import CommentDialog from "./CommentDialog";
import SignalementStatusControl from "./SignalementStatusControl";
import type { Categorie, Statut, Signalement } from "@shared/schema";
import { Heart, Share2, MapPin, AlertCircle, ShieldCheck, ShieldAlert, Clock } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { fr } from "date-fns/locale";
import { useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Link, useLocation } from "wouter";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import VerificationBadge from "./VerificationBadge";

interface SignalementCardProps {
  id: string;
  titre: string;
  description: string;
  categorie: string;
  localisation: string | null;
  latitude: string;
  longitude: string;
  photo?: string | null;
  medias?: string[] | null;
  isSOS?: boolean | null;
  isAnonymous?: boolean | null;
  niveauUrgence?: string | null;
  statut?: string | null;
  likes: number | null;
  commentairesCount?: number | null;
  sharesCount?: number | null;
  createdAt: Date;
  userId?: string | null;
  auteurFirstName?: string | null;
  auteurLastName?: string | null;
  reliabilityScore?: number | string | null;
  verificationStatus?: string | null;
  verificationMode?: string | null;
}

export default function SignalementCard({
  id,
  titre,
  description,
  categorie,
  localisation,
  latitude,
  longitude,
  photo,
  isSOS = false,
  isAnonymous = false,
  niveauUrgence = "moyen",
  statut = "en_attente",
  likes,
  commentairesCount = 0,
  sharesCount = 0,
  createdAt,
  userId,
  auteurFirstName,
  auteurLastName,
  medias,
  reliabilityScore,
  verificationStatus,
  verificationMode,
}: SignalementCardProps) {
  const [isLiked, setIsLiked] = useState(false);
  const [likeCount, setLikeCount] = useState(likes || 0);
  const [shareCount, setShareCount] = useState(sharesCount || 0);
  const { user, isAuthenticated } = useAuth();
  const { toast } = useToast();
  const [, setLocation] = useLocation();

  const auteur = isAnonymous 
    ? "Anonyme" 
    : (auteurFirstName || auteurLastName)
      ? `${auteurFirstName || ""} ${auteurLastName || ""}`.trim()
      : "Anonyme";

  // Utiliser medias en priorité, sinon photo pour la rétrocompatibilité
  const displayMedias = medias && medias.length > 0 ? medias : (photo ? [photo] : []);

  const likeMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/signalements/${id}/like`, {});
      return res.json();
    },
    onSuccess: (data) => {
      // Use the isLiked state from server response
      setIsLiked(data.isLiked);
      setLikeCount(data.likes || 0);
      
      queryClient.invalidateQueries({ queryKey: ["/api/signalements"] });
    },
    onError: () => {
      toast({
        title: "Erreur",
        description: "Impossible de modifier le like",
        variant: "destructive",
      });
    },
  });

  const handleLike = () => {
    if (!isAuthenticated) {
      toast({
        title: "Connexion requise",
        description: "Vous devez être connecté pour aimer un signalement",
        variant: "destructive",
      });
      window.location.href = "/connexion";
      return;
    }
    likeMutation.mutate();
  };

  const shareMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/signalements/${id}/share`, {});
      return res.json();
    },
    onSuccess: (data) => {
      setShareCount(data.sharesCount || 0);
      queryClient.invalidateQueries({ queryKey: ["/api/signalements"] });
    },
    onError: () => {
      toast({
        title: "Erreur",
        description: "Impossible d'enregistrer le partage",
        variant: "destructive",
      });
    },
  });

  const handleShare = async () => {
    const shareData = {
      title: titre,
      text: description,
      url: `${window.location.origin}/signalement/${id}`,
    };

    if (navigator.share && navigator.canShare?.(shareData)) {
      try {
        await navigator.share(shareData);
        shareMutation.mutate();
        toast({
          title: "Partagé",
          description: "Le signalement a été partagé avec succès",
        });
      } catch (error: any) {
        if (error.name !== "AbortError") {
          handleCopyLink();
        }
      }
    } else {
      handleCopyLink();
    }
  };

  const handleCopyLink = () => {
    const url = `${window.location.origin}/signalement/${id}`;
    navigator.clipboard.writeText(url).then(() => {
      shareMutation.mutate();
      toast({
        title: "Lien copié",
        description: "Le lien du signalement a été copié dans le presse-papiers",
      });
    }).catch(() => {
      toast({
        title: "Erreur",
        description: "Impossible de copier le lien",
        variant: "destructive",
      });
    });
  };

  const canEdit = userId === "demo-user" || (user && userId && user.id === userId);

  const handleOpenGoogleMaps = () => {
    if (localisation) {
      const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(localisation)}`;
      window.open(mapsUrl, '_blank', 'noopener,noreferrer');
    } else if (latitude && longitude) {
      const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`;
      window.open(mapsUrl, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <Link href={`/signalement/${id}`} className="block">
      <Card className={`group overflow-hidden ${isSOS ? "border-2 border-category-urgence" : ""} transition-[border-color,box-shadow] duration-200 hover:border-primary/25 hover:shadow-md`}>
        {displayMedias.length > 0 && (
          <div className="relative h-48 w-full bg-muted sm:h-52">
            {displayMedias.length === 1 ? (
              displayMedias[0].startsWith('data:video/') ? (
                <video
                  src={displayMedias[0]}
                  className="w-full h-full object-contain"
                  controls
                />
              ) : (
                <img
                  src={displayMedias[0]}
                  alt={titre}
                  className="w-full h-full object-contain"
                  loading="lazy"
                />
              )
            ) : (
              <div className="relative w-full h-full overflow-x-auto flex gap-1 snap-x snap-mandatory">
                {displayMedias.map((media, index) => (
                  <div key={index} className="flex-shrink-0 w-full h-full snap-center bg-black">
                    {media.startsWith('data:video/') ? (
                      <video
                        src={media}
                        className="w-full h-full object-contain"
                        controls
                      />
                    ) : (
                      <img
                        src={media}
                        alt={`${titre} - ${index + 1}`}
                        className="w-full h-full object-contain"
                        loading="lazy"
                      />
                    )}
                  </div>
                ))}
              </div>
            )}
            <div className="absolute top-2 right-2 flex gap-2">
              <CategoryBadge categorie={categorie as Categorie} />
              {isSOS && (
                <span className="flex items-center gap-1 bg-category-urgence text-white px-3 py-1 rounded-full text-xs font-semibold animate-pulse">
                  <AlertCircle className="w-3 h-3" />
                  SOS
                </span>
              )}
            </div>
            {displayMedias.length > 1 && (
              <div className="absolute bottom-2 right-2 bg-black/60 text-white px-2 py-1 rounded-full text-xs">
                {displayMedias.length} médias
              </div>
            )}
          </div>
        )}
        <CardContent className="p-4 sm:p-5">
        {displayMedias.length === 0 && (
          <div className="flex flex-wrap gap-2 mb-3">
            <CategoryBadge categorie={categorie as Categorie} />
            {isSOS && (
              <span className="flex items-center gap-1 bg-category-urgence text-white px-3 py-1 rounded-full text-xs font-semibold animate-pulse">
                <AlertCircle className="w-3 h-3" />
                SOS
              </span>
            )}
          </div>
        )}

        <h3 className="mb-2 line-clamp-2 text-lg font-semibold leading-snug tracking-tight" data-testid={`link-signalement-${id}`}>
          {titre}
        </h3>
        <p className="text-sm text-muted-foreground mb-2 line-clamp-2">
                {description}
              </p>

              {userId && auteur !== "Anonyme" && (
                <div 
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setLocation(`/profil/${userId}`);
                  }}
                  className="flex items-center gap-2 mb-2 hover:opacity-80 cursor-pointer"
                  data-testid={`link-profile-${userId}`}
                >
                  <Avatar className="w-6 h-6">
                    <AvatarImage src="" />
                    <AvatarFallback className="text-xs">
                      {auteurFirstName?.[0]}{auteurLastName?.[0]}
                    </AvatarFallback>
                  </Avatar>
                  <span className="text-xs text-muted-foreground">
                    {auteur}
                  </span>
                </div>
              )}

        <button
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            handleOpenGoogleMaps();
          }}
          className="flex items-center gap-2 text-sm text-muted-foreground mb-3 hover-elevate active-elevate-2 rounded px-2 py-1 -ml-2 transition-colors"
          data-testid={`button-location-${id}`}
        >
          <MapPin className="w-4 h-4 flex-shrink-0" />
          <span className="line-clamp-1">{localisation || "Localisation inconnue"}</span>
        </button>

        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <StatutBadge statut={(statut || "en_attente") as Statut} categorie={categorie as Categorie} />
          </div>
          <span className="text-xs text-muted-foreground">
            {formatDistanceToNow(createdAt, { addSuffix: true, locale: fr })}
          </span>
        </div>

        <div className="mb-3">
          <VerificationBadge
            mode={verificationMode}
            status={verificationStatus}
            score={reliabilityScore}
          />
        </div>

        <div className="mb-3 space-y-2" onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}>
          <SignalementStatusControl
            signalementId={id}
            statut={(statut || "en_attente") as Statut}
            categorie={categorie as Categorie}
            compact
          />
          {canEdit && (
            <EditSignalementDialog 
              signalement={{
                id,
                titre,
                description,
                categorie,
                localisation,
                latitude,
                longitude,
                photo,
                video: null,
                isSOS,
                isAnonymous,
                niveauUrgence,
                statut,
                likes,
                userId,
                createdAt,
              } as Signalement}
            />
          )}
        </div>

        <div className="flex items-center gap-1 border-t border-border/70 pt-3" onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}>
          <Button
            variant="ghost"
            size="sm"
            className={`flex items-center gap-1 ${isLiked ? "text-destructive" : ""}`}
            onClick={handleLike}
            disabled={likeMutation.isPending}
            data-testid={`button-like-${titre}`}
          >
            <Heart className={`w-4 h-4 ${isLiked ? "fill-current" : ""}`} />
            <span className="text-xs">{likeCount}</span>
          </Button>
          <CommentDialog signalementId={id} commentCount={commentairesCount || 0} />
          <Button
            variant="ghost"
            size="sm"
            className="flex items-center gap-1"
            onClick={handleShare}
            data-testid={`button-share-${titre}`}
          >
            <Share2 className="w-4 h-4" />
            <span className="text-xs">{shareCount}</span>
          </Button>
        </div>
      </CardContent>
    </Card>
    </Link>
  );
}