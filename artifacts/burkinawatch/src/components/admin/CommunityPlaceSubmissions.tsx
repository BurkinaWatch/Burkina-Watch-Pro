import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  CommunityPlaceModerationInputStatus,
  getGetMyCommunityPlaceSubmissionsQueryKey,
  getListCommunityPlaceSubmissionsForModerationQueryKey,
  useListCommunityPlaceSubmissionsForModeration,
  useModerateCommunityPlaceSubmission,
  type ListCommunityPlaceSubmissionsForModerationParams,
} from "@workspace/api-client-react";
import { AlertTriangle, Check, ExternalLink, MapPin, MessageSquareText, RefreshCw, Store, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";

const FILTERS = [
  ["PENDING", "En attente"],
  ["NEEDS_INFO", "Informations demandées"],
  ["PUBLISHED", "Publiés"],
  ["REJECTED", "Rejetés"],
  ["ALL", "Tous les statuts"],
] as const;

const STATUS_LABEL: Record<string, string> = {
  PENDING: "En attente",
  NEEDS_INFO: "Informations demandées",
  PUBLISHED: "Publié",
  REJECTED: "Rejeté",
};

export default function CommunityPlaceSubmissions() {
  const [filter, setFilter] = useState("PENDING");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const params: ListCommunityPlaceSubmissionsForModerationParams = { status: filter as ListCommunityPlaceSubmissionsForModerationParams["status"] };
  const submissions = useListCommunityPlaceSubmissionsForModeration(params, {
    query: { queryKey: getListCommunityPlaceSubmissionsForModerationQueryKey(params) },
  });
  const moderation = useModerateCommunityPlaceSubmission();

  const moderate = (id: string, status: "NEEDS_INFO" | "REJECTED" | "PUBLISHED") => {
    const reviewNote = notes[id]?.trim() || undefined;
    if (status === "NEEDS_INFO" && !reviewNote) {
      toast({ title: "Précision nécessaire", description: "Ajoutez une note pour indiquer les informations à fournir.", variant: "destructive" });
      return;
    }
    moderation.mutate({ id, data: { status, reviewNote } }, {
      onSuccess: () => {
        toast({ title: "Décision enregistrée", description: `La proposition est maintenant « ${STATUS_LABEL[status]} ».` });
        setNotes((current) => ({ ...current, [id]: "" }));
        void queryClient.invalidateQueries({ queryKey: getListCommunityPlaceSubmissionsForModerationQueryKey() });
        void queryClient.invalidateQueries({ queryKey: getGetMyCommunityPlaceSubmissionsQueryKey() });
        void queryClient.invalidateQueries({ queryKey: ["/api/admin/overview"] });
      },
      onError: (error) => toast({ title: "Action impossible", description: error instanceof Error ? error.message : "Réessayez dans un instant.", variant: "destructive" }),
    });
  };

  return (
    <section className="space-y-5" aria-labelledby="community-place-moderation-title">
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <CardTitle id="community-place-moderation-title" className="flex items-center gap-2 font-display">
                <Store className="h-5 w-5 text-primary" /> Propositions d’établissements
              </CardTitle>
              <CardDescription className="mt-1.5 max-w-2xl">
                Vérifiez les informations proposées par la communauté. Une publication exige des coordonnées valides.
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Select value={filter} onValueChange={setFilter}>
                <SelectTrigger className="w-full sm:w-48" aria-label="Filtrer les propositions par statut" data-testid="select-community-place-status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>{FILTERS.map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
              </Select>
              <Button variant="outline" size="icon" aria-label="Actualiser les propositions" onClick={() => void submissions.refetch()} disabled={submissions.isFetching} data-testid="button-refresh-community-places">
                <RefreshCw className={`h-4 w-4 ${submissions.isFetching ? "animate-spin" : ""}`} />
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {submissions.isLoading ? (
            <div className="space-y-3" role="status" aria-label="Chargement des propositions">
              {Array.from({ length: 3 }).map((_, index) => <div key={index} className="h-36 animate-pulse rounded-xl border bg-muted/50" />)}
            </div>
          ) : submissions.isError ? (
            <div className="rounded-xl border border-destructive/20 bg-destructive/[0.03] p-8 text-center">
              <AlertTriangle className="mx-auto h-8 w-8 text-destructive" />
              <p className="mt-3 font-semibold">Les propositions ne sont pas disponibles</p>
              <p className="mt-1 text-sm text-muted-foreground">Vérifiez votre connexion puis réessayez.</p>
              <Button variant="outline" className="mt-4" onClick={() => void submissions.refetch()}><RefreshCw className="mr-2 h-4 w-4" /> Réessayer</Button>
            </div>
          ) : (submissions.data ?? []).length === 0 ? (
            <div className="rounded-xl border border-dashed bg-muted/20 px-5 py-12 text-center">
              <Store className="mx-auto h-9 w-9 text-muted-foreground/70" />
              <p className="mt-3 font-semibold">Aucune proposition dans cette vue</p>
              <p className="mt-1 text-sm text-muted-foreground">Les nouvelles fiches apparaîtront ici dès leur envoi.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {(submissions.data ?? []).map((submission) => {
                const hasCoordinates = submission.latitude !== null && submission.latitude !== undefined && submission.longitude !== null && submission.longitude !== undefined && Number.isFinite(Number(submission.latitude)) && Number.isFinite(Number(submission.longitude));
                const lat = Number(submission.latitude);
                const lng = Number(submission.longitude);
                const isFinal = submission.status === "PUBLISHED" || submission.status === "REJECTED";
                return (
                  <article key={submission.id} className="overflow-hidden rounded-xl border bg-card" data-testid={`moderation-submission-${submission.id}`}>
                    <div className="flex flex-col gap-4 p-4 sm:p-5 xl:flex-row xl:items-start xl:justify-between">
                      <div className="min-w-0 flex-1 space-y-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-lg font-bold">{submission.name}</h3>
                          <Badge variant="outline">{submission.placeType}</Badge>
                          <Badge variant={submission.status === "PUBLISHED" ? "default" : submission.status === "REJECTED" ? "destructive" : "secondary"}>{STATUS_LABEL[submission.status] ?? submission.status}</Badge>
                          {submission.isOwner && <Badge className="border-primary/20 bg-primary/10 text-primary" variant="outline">Propriétaire</Badge>}
                        </div>
                        {submission.description && <p className="whitespace-pre-wrap text-sm text-muted-foreground">{submission.description}</p>}

                        <div className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                          <p className="flex items-start gap-2 text-muted-foreground"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><span>{[submission.address, submission.quartier, submission.ville, submission.region].filter(Boolean).join(", ") || "Adresse non précisée"}</span></p>
                          <p className="flex items-start gap-2 text-muted-foreground"><span className="w-4 shrink-0 text-center font-semibold text-primary">T</span><span>{submission.telephone || "Téléphone non précisé"}{submission.whatsapp ? ` · WhatsApp ${submission.whatsapp}` : ""}</span></p>
                          {hasCoordinates ? (
                            <p className="flex items-center gap-2 font-mono text-xs text-muted-foreground"><MapPin className="h-4 w-4 text-primary" />{lat.toFixed(6)}, {lng.toFixed(6)} <a className="inline-flex items-center gap-1 font-sans text-primary hover:underline" target="_blank" rel="noopener noreferrer" href={`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`}>Carte <ExternalLink className="h-3 w-3" /></a></p>
                          ) : (
                            <p className="flex items-center gap-2 text-xs text-amber-700 dark:text-amber-300"><AlertTriangle className="h-4 w-4" /> Coordonnées manquantes</p>
                          )}
                          <p className="text-xs text-muted-foreground">Reçue le {new Date(submission.createdAt).toLocaleString("fr-FR")}</p>
                        </div>

                        <div className="grid gap-2 rounded-lg bg-muted/35 p-3 text-xs sm:grid-cols-2">
                          {submission.horaires && <p><strong>Horaires :</strong> {submission.horaires}</p>}
                          {submission.services && <p><strong>Services :</strong> {submission.services}</p>}
                          {submission.practicalInfo && <p className="sm:col-span-2"><strong>Infos pratiques :</strong> {submission.practicalInfo}</p>}
                          {submission.website && <p className="truncate"><strong>Site :</strong> {submission.website}</p>}
                          {submission.facebookUrl && <p className="truncate"><strong>Facebook :</strong> {submission.facebookUrl}</p>}
                          {submission.email && <p><strong>E-mail :</strong> {submission.email}</p>}
                          {submission.imageUrl && <a href={submission.imageUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">Voir l’image proposée <ExternalLink className="h-3 w-3" /></a>}
                        </div>
                        {submission.reviewNote && <p className="rounded-lg border border-sky-200 bg-sky-50/70 p-3 text-sm dark:border-sky-900 dark:bg-sky-950/20"><strong>Note de modération :</strong> {submission.reviewNote}</p>}
                      </div>
                    </div>

                    {!isFinal && (
                      <div className="border-t bg-muted/15 p-4 sm:p-5">
                        <label htmlFor={`review-note-${submission.id}`} className="mb-2 flex items-center gap-2 text-sm font-semibold"><MessageSquareText className="h-4 w-4 text-primary" /> Note au contributeur <span className="font-normal text-muted-foreground">(requise pour demander une précision)</span></label>
                        <Textarea id={`review-note-${submission.id}`} rows={2} maxLength={1000} value={notes[submission.id] ?? ""} onChange={(event) => setNotes((current) => ({ ...current, [submission.id]: event.target.value }))} placeholder="Précisez les informations à corriger ou compléter…" data-testid={`input-review-note-${submission.id}`} />
                        <div className="mt-3 flex flex-wrap gap-2">
                          <Button size="sm" variant="secondary" onClick={() => moderate(submission.id, CommunityPlaceModerationInputStatus.NEEDS_INFO)} disabled={moderation.isPending} data-testid={`button-request-info-${submission.id}`}>
                            <MessageSquareText className="mr-1.5 h-4 w-4" /> Demander une précision
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => moderate(submission.id, CommunityPlaceModerationInputStatus.REJECTED)} disabled={moderation.isPending} data-testid={`button-reject-${submission.id}`}>
                            <X className="mr-1.5 h-4 w-4" /> Rejeter
                          </Button>
                          <Button size="sm" onClick={() => moderate(submission.id, CommunityPlaceModerationInputStatus.PUBLISHED)} disabled={moderation.isPending || !hasCoordinates} title={!hasCoordinates ? "Ajoutez des coordonnées avant de publier." : undefined} data-testid={`button-publish-${submission.id}`}>
                            <Check className="mr-1.5 h-4 w-4" /> Publier
                          </Button>
                        </div>
                        {!hasCoordinates && <p className="mt-2 text-xs text-muted-foreground">La publication est désactivée tant que latitude et longitude ne sont pas renseignées.</p>}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
