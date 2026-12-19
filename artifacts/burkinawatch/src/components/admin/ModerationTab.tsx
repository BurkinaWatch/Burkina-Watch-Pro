import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { fr } from "date-fns/locale";
import {
  Camera,
  Pencil,
  MapPin,
  CheckCircle2,
  XCircle,
  HelpCircle,
  Loader2,
  Store,
  Sparkles,
  RefreshCw,
} from "lucide-react";
import type { Signalement } from "@shared/schema";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import CommunityPlaceSubmissions from "./CommunityPlaceSubmissions";
import {
  adminFetch,
  type AdminOfferItem,
  type PlaceExperienceCandidateItem,
} from "./adminTypes";

export default function ModerationTab() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [candidateStatus, setCandidateStatus] = useState("PENDING");
  const [offerStatus, setOfferStatus] = useState("PENDING");

  const [precisionTarget, setPrecisionTarget] = useState<Signalement | null>(null);
  const [precisionNote, setPrecisionNote] = useState("");

  // 1. Place contributions
  const {
    data: placeContributions = [],
    isLoading: contributionsLoading,
    refetch: refetchContributions,
  } = useQuery<Signalement[]>({
    queryKey: ["/api/signalements", "placeContributions"],
    queryFn: () => adminFetch<Signalement[]>("/api/signalements?placeContributions=true&limit=100"),
    staleTime: 15_000,
  });

  // 2. Place experience candidates
  const {
    data: candidates = [],
    isLoading: candidatesLoading,
    error: candidatesError,
    refetch: refetchCandidates,
  } = useQuery<PlaceExperienceCandidateItem[]>({
    queryKey: ["/api/admin/place-experience/candidates", candidateStatus],
    queryFn: () =>
      adminFetch<PlaceExperienceCandidateItem[]>(
        `/api/admin/place-experience/candidates?status=${candidateStatus}`,
      ),
    staleTime: 15_000,
  });

  // 3. Practical offers
  const {
    data: offersData,
    isLoading: offersLoading,
    refetch: refetchOffers,
  } = useQuery<{ offers: AdminOfferItem[] }>({
    queryKey: ["/api/admin/offers", offerStatus],
    queryFn: () => adminFetch(`/api/admin/offers?status=${offerStatus}&limit=100`),
    staleTime: 15_000,
  });

  const moderateContribution = useMutation({
    mutationFn: ({
      id,
      status,
      note,
    }: {
      id: string;
      status: "approved" | "rejected" | "needs_info";
      note?: string | null;
    }) =>
      adminFetch(`/api/signalements/${id}/moderation`, {
        method: "PATCH",
        body: JSON.stringify({ status, note }),
      }),
    onSuccess: () => {
      toast({ title: "Contribution modérée", description: "L'état de la contribution a été mis à jour." });
      setPrecisionTarget(null);
      setPrecisionNote("");
      queryClient.invalidateQueries({ queryKey: ["/api/signalements", "placeContributions"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/overview"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/audit-logs"] });
    },
    onError: (err: Error) => {
      toast({ title: "Erreur", description: err.message, variant: "destructive" });
    },
  });

  const moderateCandidate = useMutation({
    mutationFn: ({
      candidateId,
      status,
      note,
    }: {
      candidateId: string;
      status: "APPROVED" | "REJECTED";
      note?: string;
    }) =>
      adminFetch(`/api/admin/place-experience/candidates/${candidateId}`, {
        method: "PATCH",
        body: JSON.stringify({ status, note }),
      }),
    onSuccess: () => {
      toast({ title: "Candidat modéré", description: "Décision enregistrée et auditée." });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/place-experience/candidates"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/overview"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/audit-logs"] });
    },
    onError: (err: Error) => {
      toast({ title: "Erreur", description: err.message, variant: "destructive" });
    },
  });

  const moderateOffer = useMutation({
    mutationFn: ({
      offerId,
      status,
    }: {
      offerId: string;
      status: "APPROVED" | "REJECTED" | "PENDING";
    }) =>
      adminFetch(`/api/admin/offers/${offerId}/moderation`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      toast({ title: "Offre pratique modérée", description: "Le statut de l'offre a été mis à jour." });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/offers"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/overview"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/audit-logs"] });
    },
    onError: (err: Error) => {
      toast({ title: "Erreur", description: err.message, variant: "destructive" });
    },
  });

  const pendingContributions = placeContributions.filter(
    (c) => c.moderationStatus === "pending" || c.moderationStatus === "needs_info",
  );
  const offers = offersData?.offers ?? [];

  return (
    <div className="space-y-6">
      <CommunityPlaceSubmissions />

      <div className="flex justify-end">
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            refetchContributions();
            refetchCandidates();
            refetchOffers();
          }}
        >
          <RefreshCw className="mr-2 h-4 w-4" /> Tout actualiser
        </Button>
      </div>

      {/* 1. Enrichissements de fiches */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>Enrichissements de fiches ({placeContributions.length})</CardTitle>
              <CardDescription>
                Photos citoyennes et corrections proposées sur les fiches de lieux.
              </CardDescription>
            </div>
            <Badge variant={pendingContributions.length > 0 ? "destructive" : "secondary"}>
              {pendingContributions.length} à traiter
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          {contributionsLoading ? (
            <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Chargement des contributions…
            </div>
          ) : placeContributions.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Aucune contribution de fiche reçue.
            </p>
          ) : (
            <div className="space-y-3">
              {placeContributions.map((contribution) => {
                const isPhoto = contribution.contributionType === "place_media";
                const status = contribution.moderationStatus || "pending";
                return (
                  <div key={contribution.id} className="rounded-lg border p-4">
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          {isPhoto ? (
                            <Camera className="h-4 w-4 text-primary" />
                          ) : (
                            <Pencil className="h-4 w-4 text-primary" />
                          )}
                          <span className="font-semibold">
                            {isPhoto ? "Photo citoyenne" : "Correction de fiche"}
                          </span>
                          <Badge
                            variant={
                              status === "approved"
                                ? "default"
                                : status === "rejected"
                                  ? "destructive"
                                  : "secondary"
                            }
                          >
                            {status}
                          </Badge>
                        </div>
                        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                          <MapPin className="h-3.5 w-3.5" />
                          Lieu : {contribution.placeId || "non renseigné"}
                        </p>
                        <p className="text-sm">{contribution.description}</p>
                        {contribution.moderationNote && (
                          <p className="text-xs text-muted-foreground">Note : {contribution.moderationNote}</p>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {status !== "approved" && (
                          <Button
                            size="sm"
                            onClick={() =>
                              moderateContribution.mutate({ id: contribution.id, status: "approved" })
                            }
                            disabled={moderateContribution.isPending}
                          >
                            <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" /> Valider
                          </Button>
                        )}
                        {status !== "rejected" && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              moderateContribution.mutate({ id: contribution.id, status: "rejected" })
                            }
                            disabled={moderateContribution.isPending}
                          >
                            <XCircle className="mr-1.5 h-3.5 w-3.5" /> Rejeter
                          </Button>
                        )}
                        {status !== "approved" && status !== "rejected" && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setPrecisionTarget(contribution);
                              setPrecisionNote("");
                            }}
                            disabled={moderateContribution.isPending}
                          >
                            <HelpCircle className="mr-1.5 h-3.5 w-3.5" /> Demander une précision
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 2. Candidats d'expérience de lieu */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-amber-500" />
                Candidats d'expérience de lieu ({candidates.length})
              </CardTitle>
              <CardDescription>
                Nouveaux lieux suggérés via l'expérience de visite citoyenne.
              </CardDescription>
            </div>
            <Select value={candidateStatus} onValueChange={setCandidateStatus}>
              <SelectTrigger className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="PENDING">En attente</SelectItem>
                <SelectItem value="APPROVED">Approuvés</SelectItem>
                <SelectItem value="REJECTED">Rejetés</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          {candidatesLoading ? (
            <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Chargement des candidats…
            </div>
          ) : candidatesError ? (
            <p className="py-4 text-sm text-muted-foreground">
              Module candidats d'expérience indisponible : {candidatesError instanceof Error ? candidatesError.message : "erreur"}
            </p>
          ) : candidates.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Aucun candidat dans cet état.
            </p>
          ) : (
            <div className="space-y-3">
              {candidates.map((candidate) => (
                <div
                  key={candidate.id}
                  className="flex flex-col justify-between gap-3 rounded-lg border p-4 sm:flex-row sm:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{candidate.name}</span>
                      <Badge variant="outline">{candidate.category}</Badge>
                      <Badge variant="secondary">{candidate.status}</Badge>
                    </div>
                    {candidate.description && (
                      <p className="text-sm text-muted-foreground">{candidate.description}</p>
                    )}
                    <p className="text-xs text-muted-foreground">
                      GPS : {candidate.latitude}, {candidate.longitude} ·{" "}
                      {formatDistanceToNow(new Date(candidate.createdAt), { addSuffix: true, locale: fr })}
                    </p>
                  </div>
                  {candidate.status === "PENDING" && (
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        onClick={() =>
                          moderateCandidate.mutate({ candidateId: candidate.id, status: "APPROVED" })
                        }
                        disabled={moderateCandidate.isPending}
                      >
                        <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" /> Approuver
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          moderateCandidate.mutate({ candidateId: candidate.id, status: "REJECTED" })
                        }
                        disabled={moderateCandidate.isPending}
                      >
                        <XCircle className="mr-1.5 h-3.5 w-3.5" /> Rejeter
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 3. Offres Burkina Pratique */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Store className="h-5 w-5 text-emerald-600" />
                Modération des offres pratiques ({offers.length})
              </CardTitle>
              <CardDescription>
                Validez ou rejetez les offres publiées dans Burkina Pratique.
              </CardDescription>
            </div>
            <Select value={offerStatus} onValueChange={setOfferStatus}>
              <SelectTrigger className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="PENDING">En attente</SelectItem>
                <SelectItem value="APPROVED">Approuvées</SelectItem>
                <SelectItem value="REJECTED">Rejetées</SelectItem>
                <SelectItem value="ALL">Toutes</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          {offersLoading ? (
            <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Chargement des offres…
            </div>
          ) : offers.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Aucune offre pratique dans cette catégorie.
            </p>
          ) : (
            <div className="space-y-3">
              {offers.map((offer) => (
                <div
                  key={offer.id}
                  className="flex flex-col justify-between gap-3 rounded-lg border p-4 lg:flex-row lg:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{offer.title}</span>
                      <Badge variant="outline">{offer.category}</Badge>
                      <Badge
                        variant={
                          offer.status === "APPROVED"
                            ? "default"
                            : offer.status === "REJECTED"
                              ? "destructive"
                              : "secondary"
                        }
                      >
                        {offer.status}
                      </Badge>
                    </div>
                    <p className="text-sm text-muted-foreground">{offer.description}</p>
                    <p className="text-xs text-muted-foreground">
                      {offer.zone || "Zone non précisée"}
                      {offer.price != null ? ` · ${offer.price.toLocaleString("fr-FR")} ${offer.currency}` : ""}
                      {offer.sourceName ? ` · Source : ${offer.sourceName}` : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {offer.status !== "APPROVED" && (
                      <Button
                        size="sm"
                        onClick={() =>
                          moderateOffer.mutate({ offerId: offer.id, status: "APPROVED" })
                        }
                        disabled={moderateOffer.isPending}
                      >
                        <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" /> Approuver
                      </Button>
                    )}
                    {offer.status !== "REJECTED" && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          moderateOffer.mutate({ offerId: offer.id, status: "REJECTED" })
                        }
                        disabled={moderateOffer.isPending}
                      >
                        <XCircle className="mr-1.5 h-3.5 w-3.5" /> Rejeter
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Dialog: Request precision */}
      <Dialog open={!!precisionTarget} onOpenChange={(open) => !open && setPrecisionTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Demander une précision au contributeur</DialogTitle>
            <DialogDescription>
              Expliquez quelle information complémentaire est nécessaire pour valider cette contribution.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            rows={4}
            placeholder="Ex. : Pouvez-vous confirmer les horaires d'ouverture ou ajouter une photo plus nette ?"
            value={precisionNote}
            onChange={(e) => setPrecisionNote(e.target.value)}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setPrecisionTarget(null)}>Annuler</Button>
            <Button
              disabled={moderateContribution.isPending || !precisionNote.trim()}
              onClick={() => {
                if (!precisionTarget) return;
                moderateContribution.mutate({
                  id: precisionTarget.id,
                  status: "needs_info",
                  note: precisionNote.trim(),
                });
              }}
            >
              Envoyer la demande
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
