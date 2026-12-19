import { useMemo, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { useQueryClient } from "@tanstack/react-query";
import {
  getFindCommunityPlaceDuplicatesQueryKey,
  getGetMyCommunityPlaceSubmissionsQueryKey,
  useCreateCommunityPlaceSubmission,
  useFindCommunityPlaceDuplicates,
  useGetMyCommunityPlaceSubmissions,
  useUpdateCommunityPlaceSubmission,
  type CommunityPlaceSubmissionInput,
} from "@workspace/api-client-react";
import { AlertCircle, ArrowRight, BadgeCheck, Building2, Clock3, ExternalLink, MapPin, RefreshCw, ShieldCheck, Store } from "lucide-react";
import Header from "@/components/Header";
import BottomNav from "@/components/BottomNav";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import CommunityPlaceLocationPicker from "@/components/CommunityPlaceLocationPicker";

const optionalHttpsUrl = (label: string, maxLength = 500) => z.union([
  z.literal(""),
  z.string().url(`${label} doit être une URL valide.`)
    .max(maxLength, `${label} est trop long.`)
    .refine((value) => value.startsWith("https://"), `${label} doit utiliser HTTPS.`),
]).optional();

const schema = z.object({
  placeType: z.string().min(2, "Choisissez une catégorie.").max(80),
  name: z.string().trim().min(2, "Le nom doit contenir au moins 2 caractères.").max(160),
  description: z.string().max(2000).optional(),
  address: z.string().max(300).optional(),
  ville: z.string().max(120).optional(),
  quartier: z.string().max(120).optional(),
  region: z.string().max(120).optional(),
  telephone: z.string().max(40).optional(),
  whatsapp: z.string().max(40).optional(),
  email: z.union([z.literal(""), z.string().email("Adresse e-mail invalide.")]).optional(),
  website: optionalHttpsUrl("Le site web"),
  facebookUrl: optionalHttpsUrl("La page Facebook"),
  imageUrl: optionalHttpsUrl("L’image"),
  horaires: z.string().max(500).optional(),
  services: z.string().max(1000).optional(),
  practicalInfo: z.string().max(1000).optional(),
  isOwner: z.boolean(),
});

type FormValues = z.infer<typeof schema>;
type TextFieldName = {
  [Key in keyof FormValues]-?: FormValues[Key] extends string | undefined ? Key : never;
}[keyof FormValues];

const DEFAULT_VALUES: FormValues = {
  placeType: "",
  name: "",
  description: "",
  address: "",
  ville: "",
  quartier: "",
  region: "",
  telephone: "",
  whatsapp: "",
  email: "",
  website: "",
  facebookUrl: "",
  imageUrl: "",
  horaires: "",
  services: "",
  practicalInfo: "",
  isOwner: false,
};

const CATEGORIES = [
  ["pharmacy", "Pharmacie"],
  ["restaurant", "Restaurant"],
  ["shop", "Boutique / commerce"],
  ["marketplace", "Marché"],
  ["fuel", "Station-service"],
  ["hotel", "Hôtel / hébergement"],
  ["bank", "Banque"],
  ["hospital", "Hôpital / centre de santé"],
  ["clinic", "Clinique"],
  ["university", "Université / école"],
  ["college", "Établissement scolaire"],
  ["cinema", "Cinéma"],
  ["place_of_worship", "Lieu de culte"],
  ["bus_station", "Gare routière"],
  ["cemetery", "Cimetière"],
  ["mobile_phone", "Agence de téléphonie"],
  ["beauty", "Beauté et coiffure"],
  ["professional_service", "Entreprise / service"],
  ["other", "Autre"],
];

const STATUS_DETAILS: Record<string, { label: string; tone: string; detail: string }> = {
  PENDING: { label: "En examen", tone: "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200", detail: "Notre équipe vérifie les informations." },
  NEEDS_INFO: { label: "Informations demandées", tone: "border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-900 dark:bg-sky-950/30 dark:text-sky-200", detail: "Consultez la demande de précision ci-dessous." },
  REJECTED: { label: "Non retenu", tone: "border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200", detail: "Cette proposition n’a pas été publiée." },
  PUBLISHED: { label: "Publié", tone: "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200", detail: "Le lieu est maintenant visible dans BurkinaWatch." },
};

function FieldText({
  name,
  label,
  placeholder,
  description,
  type = "text",
}: {
  name: TextFieldName;
  label: string;
  placeholder?: string;
  description?: string;
  type?: string;
}) {
  return (
    <FormField
      name={name}
      render={({ field }) => (
        <FormItem>
          <FormLabel>{label}</FormLabel>
          <FormControl><Input {...field} type={type} value={typeof field.value === "string" ? field.value : ""} placeholder={placeholder} data-testid={`input-${name}`} /></FormControl>
          {description && <FormDescription>{description}</FormDescription>}
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

export default function AjouterEtablissement() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: DEFAULT_VALUES });
  const createSubmission = useCreateCommunityPlaceSubmission();
  const updateSubmission = useUpdateCommunityPlaceSubmission();
  const [editingId, setEditingId] = useState<string | null>(null);
  const mySubmissions = useGetMyCommunityPlaceSubmissions({
    query: { queryKey: getGetMyCommunityPlaceSubmissionsQueryKey() },
  });
  const [location, setLocation] = useLocationState();

  const watched = form.watch();
  const duplicateParams = useMemo(() => ({
    name: (watched.name ?? "").trim(),
    placeType: watched.placeType,
    ville: watched.ville?.trim() || undefined,
    telephone: watched.telephone?.trim() || undefined,
    latitude: location.latitude ?? undefined,
    longitude: location.longitude ?? undefined,
  }), [watched.name, watched.placeType, watched.ville, watched.telephone, location.latitude, location.longitude]);
  const duplicates = useFindCommunityPlaceDuplicates(duplicateParams, {
    query: {
      enabled: duplicateParams.name.length >= 2 && duplicateParams.placeType.length >= 2,
      queryKey: getFindCommunityPlaceDuplicatesQueryKey(duplicateParams),
    },
  });

  const submit = (values: FormValues) => {
    const clean = (value?: string) => value?.trim() || undefined;
    const payload: CommunityPlaceSubmissionInput = {
      placeType: values.placeType as CommunityPlaceSubmissionInput["placeType"],
      name: values.name.trim(),
      isOwner: values.isOwner,
      description: clean(values.description),
      address: clean(values.address),
      ville: clean(values.ville),
      quartier: clean(values.quartier),
      region: clean(values.region),
      telephone: clean(values.telephone),
      whatsapp: clean(values.whatsapp),
      email: clean(values.email),
      website: clean(values.website),
      facebookUrl: clean(values.facebookUrl),
      imageUrl: clean(values.imageUrl),
      horaires: clean(values.horaires),
      services: clean(values.services),
      practicalInfo: clean(values.practicalInfo),
      latitude: location.latitude,
      longitude: location.longitude,
    };
    const finishSubmission = () => {
      toast({
        title: editingId ? "Proposition mise à jour" : "Proposition envoyée",
        description: "Vous pourrez suivre son examen depuis cette page.",
      });
      form.reset(DEFAULT_VALUES);
      setLocation({ latitude: null, longitude: null });
      setEditingId(null);
      void queryClient.invalidateQueries({ queryKey: getGetMyCommunityPlaceSubmissionsQueryKey() });
    };
    const onError = (error: unknown) => toast({
      title: editingId ? "Modification impossible" : "Envoi impossible",
      description: error instanceof Error ? error.message : "Réessayez dans un instant.",
      variant: "destructive",
    });

    if (editingId) {
      updateSubmission.mutate({ id: editingId, data: payload }, {
        onSuccess: finishSubmission,
        onError,
      });
    } else {
      createSubmission.mutate({ data: payload }, {
        onSuccess: finishSubmission,
        onError,
      });
    }
  };

  const beginEdit = (submission: NonNullable<typeof mySubmissions.data>[number]) => {
    setEditingId(submission.id);
    form.reset({
      placeType: submission.placeType,
      name: submission.name,
      description: submission.description || "",
      address: submission.address || "",
      ville: submission.ville || "",
      quartier: submission.quartier || "",
      region: submission.region || "",
      telephone: submission.telephone || "",
      whatsapp: submission.whatsapp || "",
      email: submission.email || "",
      website: submission.website || "",
      facebookUrl: submission.facebookUrl || "",
      imageUrl: submission.imageUrl || "",
      horaires: submission.horaires || "",
      services: submission.services || "",
      practicalInfo: submission.practicalInfo || "",
      isOwner: submission.isOwner,
    });
    setLocation({
      latitude: submission.latitude == null ? null : Number(submission.latitude),
      longitude: submission.longitude == null ? null : Number(submission.longitude),
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const cancelEdit = () => {
    form.reset(DEFAULT_VALUES);
    setLocation({ latitude: null, longitude: null });
    setEditingId(null);
  };

  return (
    <div className="min-h-[100dvh] bg-background">
      <Header />
      <main className="mx-auto max-w-6xl px-4 pb-28 pt-7 sm:px-6">
        <div className="mb-7 overflow-hidden rounded-2xl border border-primary/15 bg-gradient-to-br from-primary/10 via-card to-amber-50/60 p-5 dark:to-amber-950/10 sm:p-8">
          <div className="flex items-start gap-4">
            <div className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground sm:flex">
              <Building2 className="h-6 w-6" aria-hidden="true" />
            </div>
            <div className="max-w-3xl">
              <p className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-primary">Contribution citoyenne</p>
              <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">Ajouter un établissement</h1>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base">
                Aidez chacun à trouver les bons services près de chez soi. Les propositions sont vérifiées avant publication pour garder les informations fiables.
              </p>
            </div>
          </div>
          <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 border-t border-primary/10 pt-4 text-xs text-muted-foreground">
            <span className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-primary" /> Vérification avant publication</span>
            <span className="flex items-center gap-2"><MapPin className="h-4 w-4 text-primary" /> Coordonnées facultatives</span>
          </div>
        </div>

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.45fr)_minmax(280px,.75fr)]">
          <Card className="shadcn-card">
            <CardHeader className="border-b border-border/70">
              <CardTitle className="font-display text-xl">Fiche du lieu</CardTitle>
              <CardDescription>Les champs marqués comme facultatifs peuvent être ajoutés plus tard.</CardDescription>
            </CardHeader>
            <CardContent className="pt-6">
              <Form {...form}>
                  <form onSubmit={form.handleSubmit(submit)} className="space-y-8">
                  {editingId && (
                    <div className="flex flex-col gap-3 rounded-lg border border-sky-300 bg-sky-50 p-3 text-sm text-sky-950 dark:border-sky-900 dark:bg-sky-950/20 dark:text-sky-100 sm:flex-row sm:items-center sm:justify-between">
                      <span>Modification d’une proposition en attente. Elle sera renvoyée à l’équipe de vérification.</span>
                      <Button type="button" variant="outline" size="sm" onClick={cancelEdit}>Annuler la modification</Button>
                    </div>
                  )}
                  <section className="space-y-4">
                    <div className="flex items-center gap-2 text-sm font-bold"><span className="grid h-6 w-6 place-items-center rounded-full bg-primary/10 text-xs text-primary">1</span> Identité</div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <FormField name="name" render={({ field }) => (
                        <FormItem className="sm:col-span-2">
                          <FormLabel>Nom de l’établissement <span className="text-destructive">*</span></FormLabel>
                          <FormControl><Input {...field} placeholder="Ex. Pharmacie de la Paix" data-testid="input-name" /></FormControl>
                          <FormMessage />
                        </FormItem>
                      )} />
                      <FormField name="placeType" render={({ field }) => (
                        <FormItem className="sm:col-span-2">
                          <FormLabel>Catégorie <span className="text-destructive">*</span></FormLabel>
                          <Select value={field.value} onValueChange={field.onChange}>
                            <FormControl><SelectTrigger data-testid="select-place-type"><SelectValue placeholder="Choisir une catégorie" /></SelectTrigger></FormControl>
                            <SelectContent>{CATEGORIES.map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )} />
                      <FormField name="description" render={({ field }) => (
                        <FormItem className="sm:col-span-2">
                          <FormLabel>Description <span className="text-xs font-normal text-muted-foreground">(facultatif)</span></FormLabel>
                          <FormControl><Textarea {...field} rows={3} maxLength={2000} placeholder="Quels services ou produits trouve-t-on ici ?" data-testid="input-description" /></FormControl>
                          <FormMessage />
                        </FormItem>
                      )} />
                      <FormField name="isOwner" render={({ field }) => (
                        <FormItem className="flex items-start gap-3 rounded-xl border bg-muted/30 p-4 sm:col-span-2">
                          <FormControl><Checkbox checked={field.value} onCheckedChange={field.onChange} data-testid="checkbox-is-owner" /></FormControl>
                          <div className="space-y-1">
                            <FormLabel className="cursor-pointer">Je suis propriétaire ou responsable</FormLabel>
                            <FormDescription>Cette précision aide l’équipe à vérifier la proposition.</FormDescription>
                          </div>
                        </FormItem>
                      )} />
                    </div>
                  </section>

                  <section className="space-y-4 border-t pt-6">
                    <div className="flex items-center gap-2 text-sm font-bold"><span className="grid h-6 w-6 place-items-center rounded-full bg-primary/10 text-xs text-primary">2</span> Où le trouver</div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <FieldText name="ville" label="Ville" placeholder="Ouagadougou" />
                      <FieldText name="quartier" label="Quartier / secteur" placeholder="Secteur 15" />
                      <FieldText name="region" label="Région" placeholder="Centre" />
                      <FormField name="address" render={({ field }) => (
                        <FormItem className="sm:col-span-2">
                          <FormLabel>Adresse ou repère <span className="text-xs font-normal text-muted-foreground">(facultatif)</span></FormLabel>
                          <FormControl><Input {...field} placeholder="Rue, avenue, repère à proximité…" data-testid="input-address" /></FormControl>
                          <FormMessage />
                        </FormItem>
                      )} />
                    </div>
                    <CommunityPlaceLocationPicker
                      latitude={location.latitude}
                      longitude={location.longitude}
                      onChange={(coordinates) => setLocation(coordinates ?? { latitude: null, longitude: null })}
                    />
                  </section>

                  <section className="space-y-4 border-t pt-6">
                    <div className="flex items-center gap-2 text-sm font-bold"><span className="grid h-6 w-6 place-items-center rounded-full bg-primary/10 text-xs text-primary">3</span> Contact et informations pratiques</div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <FieldText name="telephone" label="Téléphone" placeholder="+226 70 00 00 00" />
                      <FieldText name="whatsapp" label="WhatsApp" placeholder="+226 70 00 00 00" />
                      <FieldText name="email" label="E-mail" type="email" placeholder="contact@exemple.bf" />
                      <FieldText name="website" label="Site web" placeholder="https://…" />
                      <FieldText name="facebookUrl" label="Page Facebook" placeholder="https://facebook.com/…" />
                      <FieldText name="imageUrl" label="URL d’une photo" placeholder="https://…" description="Lien HTTPS public vers une image. Aucun fichier n’est téléversé." />
                      <FieldText name="horaires" label="Horaires" placeholder="Lun–sam, 08 h–18 h" />
                      <FormField name="services" render={({ field }) => (
                        <FormItem>
                          <FormLabel>Services / produits</FormLabel>
                          <FormControl><Textarea {...field} rows={2} placeholder="Séparez les éléments par une virgule" data-testid="input-services" /></FormControl>
                          <FormMessage />
                        </FormItem>
                      )} />
                      <FormField name="practicalInfo" render={({ field }) => (
                        <FormItem className="sm:col-span-2">
                          <FormLabel>Autre information utile</FormLabel>
                          <FormControl><Textarea {...field} rows={3} placeholder="Accessibilité, moyens de paiement, consignes utiles…" data-testid="input-practical-info" /></FormControl>
                          <FormMessage />
                        </FormItem>
                      )} />
                    </div>
                  </section>

                  {duplicateParams.name.length >= 2 && duplicateParams.placeType.length >= 2 && (
                    <section className="rounded-xl border border-amber-300/70 bg-amber-50/70 p-4 dark:border-amber-900/60 dark:bg-amber-950/20" aria-live="polite">
                      <div className="flex items-start gap-3">
                        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-300" />
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold">Vérifier les lieux similaires</p>
                          <p className="mt-1 text-sm text-muted-foreground">Avant d’envoyer, assurez-vous que ce lieu n’est pas déjà publié.</p>
                          {duplicates.isLoading ? (
                            <div className="mt-3 space-y-2"><div className="h-12 animate-pulse rounded-lg bg-amber-100 dark:bg-amber-900/30" /><div className="h-12 animate-pulse rounded-lg bg-amber-100 dark:bg-amber-900/30" /></div>
                          ) : duplicates.error ? (
                            <div className="mt-3 flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-background/70 p-3 text-sm">
                              <span>La vérification n’a pas abouti.</span>
                              <Button type="button" variant="outline" size="sm" onClick={() => void duplicates.refetch()}><RefreshCw className="mr-2 h-3.5 w-3.5" /> Réessayer</Button>
                            </div>
                          ) : (duplicates.data ?? []).length > 0 ? (
                            <div className="mt-3 space-y-2">
                              {duplicates.data?.map((place) => (
                                <div key={place.id} className="flex flex-col gap-2 rounded-lg border border-amber-200 bg-background/75 p-3 sm:flex-row sm:items-center sm:justify-between" data-testid={`duplicate-place-${place.id}`}>
                                  <div className="min-w-0">
                                    <p className="font-semibold">{place.name}</p>
                                    <p className="text-xs text-muted-foreground">{[place.address, place.quartier, place.ville].filter(Boolean).join(" · ") || place.placeType}</p>
                                  </div>
                                  <a href={`https://www.openstreetmap.org/?mlat=${place.latitude}&mlon=${place.longitude}#map=17/${place.latitude}/${place.longitude}`} target="_blank" rel="noopener noreferrer" className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-primary hover:underline">
                                    Voir sur la carte <ExternalLink className="h-3 w-3" />
                                  </a>
                                </div>
                              ))}
                            </div>
                          ) : <p className="mt-3 flex items-center gap-2 text-sm text-emerald-800 dark:text-emerald-300"><BadgeCheck className="h-4 w-4" /> Aucun établissement similaire publié trouvé.</p>}
                        </div>
                      </div>
                    </section>
                  )}

                  {(createSubmission.isError || updateSubmission.isError) && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">La proposition n’a pas pu être enregistrée. Vérifiez votre connexion puis réessayez.</p>}
                  <div className="flex flex-col-reverse gap-3 border-t pt-5 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs text-muted-foreground">En envoyant, vous confirmez que ces informations sont exactes à votre connaissance.</p>
                    <Button type="submit" className="gap-2" disabled={createSubmission.isPending || updateSubmission.isPending} data-testid="button-submit-community-place">
                      {(createSubmission.isPending || updateSubmission.isPending) ? "Envoi en cours…" : editingId ? "Mettre à jour la proposition" : "Envoyer la proposition"}
                      {!createSubmission.isPending && !updateSubmission.isPending && <ArrowRight className="h-4 w-4" />}
                    </Button>
                  </div>
                </form>
              </Form>
            </CardContent>
          </Card>

          <aside className="space-y-5 lg:sticky lg:top-5">
            <Card className="border-primary/15 bg-primary/[0.035]">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base"><Store className="h-4 w-4 text-primary" /> Après l’envoi</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-sm text-muted-foreground">
                <p>Une personne de l’équipe examinera la proposition et pourra demander une précision avant publication.</p>
                <div className="flex gap-3"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-background text-xs font-bold text-primary">1</span><span><strong className="text-foreground">Proposition reçue</strong><br />Votre fiche apparaît dans le suivi ci-dessous.</span></div>
                <div className="flex gap-3"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-background text-xs font-bold text-primary">2</span><span><strong className="text-foreground">Vérification</strong><br />Les coordonnées et détails aident à éviter les doublons.</span></div>
                <div className="flex gap-3"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-background text-xs font-bold text-primary">3</span><span><strong className="text-foreground">Publication</strong><br />Le lieu est ajouté une fois validé.</span></div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-2">
                  <div><CardTitle className="text-base">Mes propositions</CardTitle><CardDescription>Suivez l’avancement de vos fiches.</CardDescription></div>
                  <Button type="button" size="icon" variant="ghost" aria-label="Actualiser mes propositions" onClick={() => void mySubmissions.refetch()} disabled={mySubmissions.isFetching} data-testid="button-refresh-my-submissions"><RefreshCw className={`h-4 w-4 ${mySubmissions.isFetching ? "animate-spin" : ""}`} /></Button>
                </div>
              </CardHeader>
              <CardContent>
                {mySubmissions.isLoading ? (
                  <div className="space-y-3" role="status" aria-label="Chargement des propositions">
                    <div className="h-20 animate-pulse rounded-lg bg-muted" /><div className="h-20 animate-pulse rounded-lg bg-muted" />
                  </div>
                ) : mySubmissions.isError ? (
                  <div className="rounded-lg border border-destructive/20 p-4 text-center">
                    <p className="text-sm text-muted-foreground">Impossible de charger vos propositions.</p>
                    <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => void mySubmissions.refetch()}>Réessayer</Button>
                  </div>
                ) : (mySubmissions.data ?? []).length === 0 ? (
                  <div className="rounded-xl border border-dashed bg-muted/20 px-4 py-7 text-center">
                    <Clock3 className="mx-auto h-7 w-7 text-muted-foreground/70" />
                    <p className="mt-2 font-semibold">Aucune proposition pour le moment</p>
                    <p className="mt-1 text-xs text-muted-foreground">Une fois envoyée, son statut sera affiché ici.</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {[...(mySubmissions.data ?? [])].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).map((submission) => {
                      const status = STATUS_DETAILS[submission.status] ?? STATUS_DETAILS.PENDING;
                      return (
                        <article key={submission.id} className="rounded-xl border bg-background p-3" data-testid={`submission-${submission.id}`}>
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0"><p className="truncate font-semibold">{submission.name}</p><p className="mt-0.5 text-xs text-muted-foreground">{[submission.quartier, submission.ville].filter(Boolean).join(", ") || submission.placeType}</p></div>
                            <Badge variant="outline" className={`shrink-0 ${status.tone}`}>{status.label}</Badge>
                          </div>
                          <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground"><Clock3 className="h-3.5 w-3.5" /> Envoyée le {new Date(submission.createdAt).toLocaleDateString("fr-FR")}</p>
                          <p className="mt-2 text-xs text-muted-foreground">{status.detail}</p>
                          {submission.reviewNote && <p className="mt-3 rounded-md bg-muted/60 p-2 text-xs"><strong>Note de l’équipe :</strong> {submission.reviewNote}</p>}
                          {["PENDING", "NEEDS_INFO"].includes(submission.status) && (
                            <Button type="button" size="sm" variant="outline" className="mt-3" onClick={() => beginEdit(submission)} data-testid={`button-edit-submission-${submission.id}`}>
                              Modifier cette proposition
                            </Button>
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </aside>
        </div>
      </main>
      <BottomNav />
    </div>
  );
}

function useLocationState() {
  const [location, setLocation] = useState<{ latitude: number | null; longitude: number | null }>({ latitude: null, longitude: null });
  return [location, setLocation] as const;
}
