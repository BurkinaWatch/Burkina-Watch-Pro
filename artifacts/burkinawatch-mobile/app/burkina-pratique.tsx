import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Keyboard, Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRecordPracticalConfirmation, type PracticalConfirmationSummary } from '@workspace/api-client-react';
import { useColors } from '@/hooks/useColors';
import { EmptyState, ErrorState, LoadingState, Screen } from '@/components/Screen';
import { SectionTitle } from '@/components/Brand';
import { requestJson } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { practicalCategories, practicalQuickLinks, type PracticalItem } from '@/lib/practicalNavigation';
import { buildPracticalRoute, parsePracticalSearch, practicalFilterLabel } from '@/lib/practicalSearch';
import { readPracticalSearches, savePracticalSearch } from '@/lib/storage';
import {
  fetchPracticalOffers,
  filterPracticalOffers,
  filterPracticalSignals,
  normalizePracticalSignals,
  normalizePublicPracticalSources,
  practicalFeedPaths,
  practicalPlacesPath,
} from '@/lib/practicalData';

function dateLabel(value?: string | Date | null) {
  if (!value) return 'Date inconnue';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Date inconnue'
    : date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
}

function offerStatusLabel(status?: string | null) {
  const labels: Record<string, string> = {
    ACTIVE: 'Active',
    PENDING: 'En attente de validation',
    UNVERIFIED: 'Non vérifiée',
    EXPIRED: 'Expirée',
    CANCELLED: 'Annulée',
  };
  return labels[status || 'UNVERIFIED'] || status || 'Non vérifiée';
}

function signalLabel(signalType?: string | null) {
  const labels: Record<string, string> = {
    route_bloquee: 'Route bloquée',
    travaux: 'Travaux',
    inondation: 'Inondation',
    embouteillage: 'Embouteillage',
    acces_difficile: 'Accès difficile',
    etablissement_ferme: 'Établissement fermé',
    service_indisponible: 'Service indisponible',
    information_contestee: 'Information contestée',
    mobile_money_retrait: 'Retrait Mobile Money',
    mobile_money_depot: 'Dépôt Mobile Money',
    mobile_money_liquidite: 'Liquidité Mobile Money',
  };
  return labels[signalType || ''] || signalType;
}

function openExternalUrl(value?: string | null) {
  if (!value) return;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' || url.protocol === 'http:' || url.protocol === 'tel:') {
      void Linking.openURL(url.toString());
    }
  } catch {
    // Ignore malformed links returned by an external source.
  }
}

const normalize = (value: string) =>
  value
    .toLocaleLowerCase('fr-FR')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .trim();

function PracticalLink({
  item,
  onPress,
  compact = false,
}: {
  item: PracticalItem;
  onPress: () => void;
  compact?: boolean;
}) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Ouvrir ${item.label}`}
      onPress={onPress}
      style={({ pressed }) => [
        compact ? styles.category : styles.quickLink,
        { backgroundColor: colors.card, borderColor: colors.border, opacity: pressed ? 0.75 : 1 },
      ]}
      testID={`pratique-${item.route.replace(/\//g, '')}-${item.label.toLowerCase().replace(/\s+/g, '-')}`}
    >
      <View style={[styles.iconWrap, { backgroundColor: colors.muted }]}>
        <Feather name={item.icon} size={compact ? 17 : 20} color={colors.primary} />
      </View>
      <View style={styles.linkCopy}>
        <Text style={[compact ? styles.categoryLabel : styles.quickLabel, { color: colors.foreground }]}>{item.label}</Text>
        {!compact ? <Text style={[styles.linkDescription, { color: colors.mutedForeground }]}>{item.description}</Text> : null}
      </View>
      <Feather name="chevron-right" size={16} color={colors.mutedForeground} />
    </Pressable>
  );
}

function PracticalConfirmationActions({
  offerId,
  signalementId,
  initialSummary,
  isAuthenticated,
  isAuthLoading,
  onConnect,
}: {
  offerId?: string;
  signalementId?: string;
  initialSummary?: PracticalConfirmationSummary;
  isAuthenticated: boolean;
  isAuthLoading: boolean;
  onConnect: () => void;
}) {
  const colors = useColors();
  const queryClient = useQueryClient();
  const [updatedSummary, setUpdatedSummary] = useState<PracticalConfirmationSummary | null>(null);
  const summary = updatedSummary || initialSummary || {
    confirm: 0,
    report: 0,
    contest: 0,
    currentAction: null,
    state: 'unknown',
  };
  const [feedback, setFeedback] = useState('');
  const [needsLogin, setNeedsLogin] = useState(false);
  const mutation = useRecordPracticalConfirmation({
    mutation: {
      onSuccess: (nextSummary) => {
        setUpdatedSummary(nextSummary);
        setFeedback('Votre avis a été enregistré.');
        void queryClient.invalidateQueries({ queryKey: ['mobile-pratique-offers'] });
        void queryClient.invalidateQueries({ queryKey: ['mobile-pratique-signals'] });
      },
      onError: (error) => {
        const status = error && typeof error === 'object' && 'status' in error
          ? error.status
          : undefined;
        if (status === 401) {
          setNeedsLogin(true);
          setFeedback('Votre session a expiré. Reconnectez-vous pour participer.');
          return;
        }
        setFeedback(error instanceof Error ? error.message : 'Impossible d’enregistrer votre avis. Réessayez.');
      },
    },
  });

  const submit = (action: 'confirm' | 'report' | 'contest') => {
    if (!isAuthenticated || mutation.isPending) return;
    setFeedback('');
    mutation.mutate({
      data: {
        ...(offerId ? { offerId } : { signalementId }),
        action,
      },
    });
  };

  const stateLabel = summary.state === 'mixed'
    ? 'Avis partagés · à vérifier auprès de la source'
    : summary.state === 'confirmed'
      ? 'Confirmée par la communauté · à vérifier auprès de la source'
      : summary.state === 'reported'
        ? 'Information signalée · à vérifier auprès de la source'
        : summary.state === 'contested'
          ? 'Information contestée · à vérifier auprès de la source'
          : null;

  return (
    <View style={[styles.confirmationActions, { borderTopColor: colors.border }]} testID="mobile-practical-confirmation-actions">
      {stateLabel ? <Text style={[styles.confirmationState, { color: colors.mutedForeground }]}>{stateLabel}</Text> : null}
      {isAuthLoading ? (
        <Text style={[styles.confirmationHint, { color: colors.mutedForeground }]}>Vérification de la connexion…</Text>
      ) : isAuthenticated && !needsLogin ? (
        <>
          <View style={styles.confirmationButtons}>
            {([
              { action: 'confirm', label: 'Confirmer', icon: 'check', count: summary.confirm },
              { action: 'report', label: 'Signaler', icon: 'flag', count: summary.report },
              { action: 'contest', label: 'Contester', icon: 'alert-triangle', count: summary.contest },
            ] as const).map(({ action, label, icon, count }) => {
              const selected = summary.currentAction === action;
              const actionColor = action === 'report' ? colors.destructive : colors.primary;
              const selectedBackground = action === 'contest' ? colors.secondary : actionColor;
              const selectedForeground = action === 'contest' ? colors.secondaryForeground : colors.primaryForeground;
              const pending = mutation.isPending && mutation.variables?.data.action === action;
              return (
                <Pressable
                  key={action}
                  accessibilityRole="button"
                  accessibilityLabel={`${label}, ${count} avis`}
                  accessibilityState={{ disabled: mutation.isPending, selected }}
                  disabled={mutation.isPending}
                  onPress={() => submit(action)}
                  style={({ pressed }) => [
                    styles.confirmationButton,
                    {
                      backgroundColor: selected ? selectedBackground : colors.card,
                      borderColor: actionColor,
                      opacity: mutation.isPending || pressed ? 0.65 : 1,
                    },
                  ]}
                  testID={`button-mobile-practical-${action}-${offerId || signalementId}`}
                >
                  {pending ? (
                    <ActivityIndicator size="small" color={selected ? selectedForeground : actionColor} />
                  ) : (
                    <Feather name={icon} size={13} color={selected ? selectedForeground : actionColor} />
                  )}
                  <Text style={[
                    styles.confirmationButtonText,
                    { color: selected ? selectedForeground : actionColor },
                  ]}>
                    {label}{count > 0 ? ` · ${count}` : ''}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {feedback ? (
            <Text style={[styles.confirmationHint, { color: mutation.isError ? colors.destructive : colors.mutedForeground }]} accessibilityLiveRegion="polite">
              {feedback}
            </Text>
          ) : null}
        </>
      ) : (
        <View style={styles.confirmationLoginRow}>
          <Text style={[styles.confirmationHint, styles.confirmationLoginCopy, { color: colors.mutedForeground }]}>
            {needsLogin
              ? 'Votre session a expiré. Reconnectez-vous pour confirmer, signaler ou contester cette information.'
              : 'Connectez-vous pour confirmer, signaler ou contester cette information.'}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setNeedsLogin(false);
              onConnect();
            }}
            style={[styles.confirmationLoginButton, { borderColor: colors.primary }]}
            testID={`button-mobile-practical-login-${offerId || signalementId}`}
          >
            <Feather name="log-in" size={14} color={colors.primary} />
            <Text style={[styles.confirmationLoginText, { color: colors.primary }]}>{needsLogin ? 'Se reconnecter' : 'Se connecter'}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

export default function BurkinaPratiqueScreen() {
  const colors = useColors();
  const router = useRouter();
  const { isAuthenticated, isLoading: isAuthLoading } = useAuth();
  const [query, setQuery] = useState('');
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const normalizedQuery = normalize(query);
  const intent = useMemo(() => parsePracticalSearch(query), [query]);
  const feedPaths = useMemo(() => practicalFeedPaths(intent.searchText), [intent.searchText]);
  const offersQuery = useQuery({
    queryKey: ['mobile-pratique-offers', feedPaths.offers],
    queryFn: () => fetchPracticalOffers((path) => requestJson<unknown>(path), feedPaths.offers),
    staleTime: 60_000,
    refetchOnMount: 'always',
    refetchOnReconnect: true,
    retry: 1,
  });
  const signalsQuery = useQuery({
    queryKey: ['mobile-pratique-signals', feedPaths.signals],
    queryFn: () => requestJson<unknown>(feedPaths.signals),
    staleTime: 60_000,
    refetchOnMount: 'always',
    refetchOnReconnect: true,
    retry: 1,
  });
  const publicSourcesQuery = useQuery({
    queryKey: ['mobile-pratique-public-sources', feedPaths.publicSources],
    queryFn: () => requestJson<unknown>(feedPaths.publicSources),
    staleTime: 10 * 60_000,
    refetchOnMount: 'always',
    refetchOnReconnect: true,
    retry: false,
  });
  const offers = useMemo(
    () => filterPracticalOffers(offersQuery.data ?? [], intent.searchText),
    [intent.searchText, offersQuery.data],
  );
  const signals = useMemo(
    () => filterPracticalSignals(normalizePracticalSignals(signalsQuery.data), intent.searchText),
    [intent.searchText, signalsQuery.data],
  );
  const publicSources = useMemo(
    () => normalizePublicPracticalSources(publicSourcesQuery.data),
    [publicSourcesQuery.data],
  );
  const results = useMemo(() => {
    if (!normalizedQuery) return [];
    const matches = practicalCategories
      .filter((item) => {
        const haystack = normalize(`${item.label} ${item.description} ${item.keywords.join(' ')}`);
        return haystack.includes(normalizedQuery) || normalizedQuery.split(/\s+/).some((word) => word.length > 2 && haystack.includes(word));
      });
    const intentCategory = intent.matched
      ? practicalCategories.find((item) => item.label === intent.label) || practicalCategories.find((item) => item.route === intent.href)
      : undefined;
    return [...(intentCategory ? [intentCategory] : []), ...matches.filter((item) => item !== intentCategory)].slice(0, 5);
  }, [intent, normalizedQuery]);

  useEffect(() => {
    void readPracticalSearches().then(setRecentSearches);
  }, []);

  const rememberSearch = (value: string) => {
    void savePracticalSearch(value).then(() => readPracticalSearches().then(setRecentSearches));
  };

  const openRoute = (route: string) => {
    Keyboard.dismiss();
    const parsed = new URL(route, 'https://burkina.local');
    const routeMap: Record<string, { endpoint: string; title: string }> = {
      '/pharmacies': { endpoint: practicalPlacesPath('pharmacy'), title: 'Pharmacies' },
      '/urgences': { endpoint: '/urgences', title: 'Urgences' },
      '/banques': { endpoint: '/banques', title: "Retrait d'argent" },
      '/stations': { endpoint: practicalPlacesPath('fuel'), title: 'Stations-service' },
      '/boutiques': { endpoint: practicalPlacesPath('shop'), title: 'Boutiques & artisans' },
      '/restaurants': { endpoint: practicalPlacesPath('restaurant'), title: 'Restaurants' },
      '/gares': { endpoint: practicalPlacesPath('bus_station'), title: 'Transport' },
      '/telephonie': { endpoint: practicalPlacesPath('mobile_phone'), title: 'Téléphonie & réparation' },
      '/hopitaux': { endpoint: '/places/hospital?limit=500', title: 'Hôpitaux & santé' },
      '/marches': { endpoint: practicalPlacesPath('marketplace'), title: 'Marchés' },
      '/hotels': { endpoint: '/places?placeType=hotel&limit=500', title: 'Hôtels & auberges' },
      '/boutiques-marches': { endpoint: '/boutiques-marches', title: 'Boutiques & marchés' },
      '/mairies-prefectures': { endpoint: '/mairies-prefectures', title: 'Mairies & préfectures' },
      '/ministeres': { endpoint: '/ministeres', title: 'Ministères' },
      '/lieux-de-culte': { endpoint: '/lieux-de-culte', title: 'Lieux de culte' },
      '/universites': { endpoint: '/universites', title: 'Universités & instituts' },
      '/sonabel-onea': { endpoint: '/sonabel-onea', title: 'SONABEL & ONEA' },
      '/cine': { endpoint: '/cinema/info', title: 'Programme ciné' },
      '/cimetieres': { endpoint: '/cimetieres', title: 'Cimetières' },
    };
    if (parsed.pathname === '/carte') {
      router.push('/(tabs)/carte' as never);
      return;
    }
    const target = routeMap[parsed.pathname];
    if (!target) {
      router.push(route as never);
      return;
    }
    const params = new URLSearchParams({ endpoint: target.endpoint, title: target.title });
    const budget = parsed.searchParams.get('budget');
    const open = parsed.searchParams.get('open');
    const nearby = parsed.searchParams.get('nearby');
    if (budget) params.set('filter', `Budget ${budget} FCFA`);
    else if (open) params.set('filter', 'Ouvert maintenant à confirmer');
    else if (nearby) params.set('filter', 'À proximité');
    router.push(`/place-results?${params.toString()}` as never);
  };

  const openIntent = () => {
    rememberSearch(query);
    const route = buildPracticalRoute(intent);
    if (route) openRoute(route);
  };

  const refreshFeeds = () => {
    void Promise.all([offersQuery.refetch(), signalsQuery.refetch(), publicSourcesQuery.refetch()]);
  };

  return (
    <Screen
      title="Burkina Pratique"
      subtitle="Trouver un service, un lieu ou une solution"
      showBack
      refreshing={offersQuery.isRefetching || signalsQuery.isRefetching || publicSourcesQuery.isRefetching}
      onRefresh={refreshFeeds}
    >
      <View style={[styles.hero, { backgroundColor: colors.primary }]}>
        <View style={styles.heroAccent} />
        <Text style={[styles.eyebrow, { color: colors.primaryForeground }]}>POUR LA VIE QUOTIDIENNE</Text>
        <Text style={[styles.heroTitle, { color: colors.primaryForeground }]}>Que cherchez-vous ?</Text>
        <Text style={[styles.heroBody, { color: colors.primaryForeground }]}>
          Une nouvelle porte d’entrée vers les services déjà disponibles dans BurkinaWatch.
        </Text>
      </View>

      <View style={[styles.searchBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Feather name="search" size={19} color={colors.mutedForeground} />
        <TextInput
          accessibilityLabel="Rechercher un service, un lieu ou une solution"
          autoCapitalize="none"
          autoCorrect={false}
          onChangeText={setQuery}
          onSubmitEditing={() => (intent.matched ? openIntent() : results[0] && openRoute(results[0].route))}
          placeholder="Je cherche un service, un lieu ou une solution..."
          placeholderTextColor={colors.mutedForeground}
          returnKeyType="search"
          style={[styles.input, { color: colors.foreground }]}
          testID="input-mobile-burkina-pratique-search"
          value={query}
        />
      </View>
      {!normalizedQuery && recentSearches.length ? (
        <View style={styles.recentRow}>
          <Text style={[styles.recentLabel, { color: colors.mutedForeground }]}>Recherches récentes</Text>
          <View style={styles.recentPills}>
            {recentSearches.map((recent) => (
              <Pressable
                key={recent}
                onPress={() => {
                  setQuery(recent);
                  rememberSearch(recent);
                }}
                style={[styles.recentPill, { backgroundColor: colors.muted, borderColor: colors.border }]}
              >
                <Text style={[styles.recentText, { color: colors.foreground }]}>{recent}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      {normalizedQuery && intent.matched ? (
        <View style={[styles.intentCard, { backgroundColor: colors.card, borderColor: colors.border }]} testID="mobile-practical-intent-summary">
          <View style={styles.intentHeader}>
            <Text style={[styles.intentEyebrow, { color: colors.primary }]}>INTENTION COMPRISE</Text>
            <Text style={[styles.intentTitle, { color: colors.foreground }]}>{intent.label}</Text>
          </View>
          {intent.filters.length ? (
            <View style={styles.filterRow}>
              {intent.filters.map((filter) => (
                <View key={filter} style={[styles.filterPill, { backgroundColor: colors.muted }]}>
                  <Text style={[styles.filterText, { color: colors.foreground }]}>{practicalFilterLabel(filter, intent.budget)}</Text>
                </View>
              ))}
            </View>
          ) : null}
          <Text style={[styles.intentNote, { color: colors.mutedForeground }]}>
            Les résultats restent ceux de la catégorie existante. Une ouverture ou disponibilité inconnue reste inconnue.
          </Text>
          <Pressable onPress={openIntent} style={[styles.intentButton, { backgroundColor: colors.primary }]} testID="button-mobile-practical-intent">
            <Text style={[styles.intentButtonText, { color: colors.primaryForeground }]}>Voir les résultats existants</Text>
            <Feather name="arrow-right" size={16} color={colors.primaryForeground} />
          </Pressable>
        </View>
      ) : null}

      {normalizedQuery ? (
        <View style={styles.results}>
           {results.length ? results.map((item) => <PracticalLink key={`${item.route}-${item.label}`} item={item} onPress={() => { rememberSearch(query); openRoute(item.route); }} />) : (
            <Text style={[styles.noResult, { color: colors.mutedForeground }]}>Aucune catégorie correspondante. Essayez « pharmacie », « banque » ou « transport ».</Text>
          )}
        </View>
      ) : null}

      <View style={styles.feedSection}>
        <SectionTitle eyebrow="CONCRET MAINTENANT" title="Offres disponibles" />
        {offersQuery.isLoading ? <LoadingState label="Chargement des offres…" /> : null}
        {offersQuery.isError ? <ErrorState onRetry={() => void offersQuery.refetch()} /> : null}
        {!offersQuery.isLoading && !offersQuery.isError && offers.length === 0 ? (
          <EmptyState title="Aucune offre trouvée" description="Les offres publiées depuis le serveur apparaîtront ici." icon="tag" />
        ) : null}
        {offers.map((offer) => (
          <View key={String(offer.id)} style={[styles.feedCard, { backgroundColor: colors.card, borderColor: colors.border }]} testID={`mobile-pratique-offer-${offer.id}`}>
            <View style={styles.feedTitleRow}>
              <Text style={[styles.feedTitle, { color: colors.foreground }]}>{offer.title}</Text>
              <Text style={[styles.feedBadge, { color: colors.primary }]}>{offerStatusLabel(offer.status)}</Text>
            </View>
            <Text style={[styles.feedBody, { color: colors.mutedForeground }]}>{offer.description}</Text>
            {offer.price !== null && offer.price !== undefined ? (
              <Text style={[styles.feedMeta, { color: colors.foreground }]}>
                {Number(offer.price).toLocaleString('fr-FR')} {offer.currency || 'XOF'}
              </Text>
            ) : null}
            {offer.availability ? <Text style={[styles.feedMeta, { color: colors.mutedForeground }]}>Disponibilité indiquée : {offer.availability}</Text> : null}
            {offer.zone || offer.placeName ? (
              <Text style={[styles.feedMeta, { color: colors.mutedForeground }]}>{[offer.zone, offer.placeName].filter(Boolean).join(' · ')}</Text>
            ) : null}
            <Text style={[styles.feedMeta, { color: colors.mutedForeground }]}>
              Source : {offer.sourceName || offer.sourceType || 'Non précisée'} · Publiée le {dateLabel(offer.publishedAt)}
            </Text>
            {offer.status !== 'ACTIVE' ? (
              <Text style={[styles.feedNotice, { color: colors.mutedForeground }]}>Cette offre n’est pas présentée comme une disponibilité confirmée.</Text>
            ) : null}
            {offer.sourceUrl || offer.phone || offer.whatsapp ? (
              <View style={styles.feedActions}>
                {offer.phone ? <Pressable onPress={() => openExternalUrl(`tel:${offer.phone}`)}><Text style={[styles.feedLink, { color: colors.primary }]}>Téléphoner</Text></Pressable> : null}
                {offer.whatsapp || offer.phone ? (
                  <Pressable onPress={() => openExternalUrl(`https://wa.me/${(offer.whatsapp || offer.phone || '').replace(/[^\d]/g, '')}`)}>
                    <Text style={[styles.feedLink, { color: colors.primary }]}>WhatsApp</Text>
                  </Pressable>
                ) : null}
                {offer.sourceUrl ? <Pressable onPress={() => openExternalUrl(offer.sourceUrl)}><Text style={[styles.feedLink, { color: colors.primary }]}>Source</Text></Pressable> : null}
              </View>
            ) : null}
            <PracticalConfirmationActions
              offerId={String(offer.id)}
              initialSummary={offer.confirmations}
              isAuthenticated={isAuthenticated}
              isAuthLoading={isAuthLoading}
              onConnect={() => router.push('/connexion')}
            />
          </View>
        ))}
      </View>

      <View style={styles.feedSection}>
        <SectionTitle eyebrow="CONTEXTE CITOYEN" title="Signaux récents" />
        {signalsQuery.isLoading ? <LoadingState label="Chargement des signaux…" /> : null}
        {signalsQuery.isError ? <ErrorState onRetry={() => void signalsQuery.refetch()} /> : null}
        {!signalsQuery.isLoading && !signalsQuery.isError && signals.length === 0 ? (
          <EmptyState title="Aucun signal récent" description="Les signaux en cours disponibles sur le serveur apparaîtront ici." icon="radio" />
        ) : null}
        {signals.map((signal) => {
          const expiresAt = signal.freshnessExpiresAt || signal.expiresAt;
          const isFresh = !expiresAt || new Date(expiresAt).getTime() > Date.now();
          return (
            <View key={String(signal.id)} style={[styles.feedCard, { backgroundColor: colors.card, borderColor: colors.border }]} testID={`mobile-pratique-signal-${signal.id}`}>
              <View style={styles.feedTitleRow}>
                <Text style={[styles.feedTitle, { color: colors.foreground }]}>{signalLabel(signal.signalType) || signal.titre || signal.title || 'Signal citoyen'}</Text>
                <Text style={[styles.feedBadge, { color: isFresh ? colors.primary : colors.mutedForeground }]}>{isFresh ? 'Récent' : 'À actualiser'}</Text>
              </View>
              {signal.description ? <Text style={[styles.feedBody, { color: colors.mutedForeground }]}>{signal.description}</Text> : null}
              <Text style={[styles.feedMeta, { color: colors.mutedForeground }]}>{signal.localisation || 'Localisation à confirmer'}</Text>
              <Text style={[styles.feedMeta, { color: colors.mutedForeground }]}>
                Source : {signal.sourceName || (signal.sourceType === 'OFFICIAL' ? 'Page officielle' : 'Utilisateur BurkinaWatch')} · Publié le {dateLabel(signal.createdAt)}
              </Text>
              <PracticalConfirmationActions
                signalementId={String(signal.id)}
                initialSummary={signal.confirmations}
                isAuthenticated={isAuthenticated}
                isAuthLoading={isAuthLoading}
                onConnect={() => router.push('/connexion')}
              />
            </View>
          );
        })}
      </View>

      <View style={styles.feedSection}>
        <SectionTitle eyebrow="SOURCES PUBLIQUES" title="Publications externes" />
        {publicSourcesQuery.isLoading ? <LoadingState label="Chargement des sources publiques…" /> : null}
        {publicSourcesQuery.isError ? <ErrorState onRetry={() => void publicSourcesQuery.refetch()} /> : null}
        {!publicSourcesQuery.isLoading && !publicSourcesQuery.isError && publicSources.items.length === 0 ? (
          publicSources.places.length === 0 ? (
            <EmptyState title="Aucune publication trouvée" description="Les sources publiques correspondant à votre recherche apparaîtront ici." icon="globe" />
          ) : null
        ) : null}
        {publicSources.items.slice(0, 6).map((item) => (
          <View key={item.id} style={[styles.feedCard, { backgroundColor: colors.card, borderColor: colors.border }]} testID={`mobile-pratique-public-source-${item.id}`}>
            <Text style={[styles.feedTitle, { color: colors.foreground }]}>{item.title}</Text>
            <Text style={[styles.feedMeta, { color: colors.mutedForeground }]}>Source : {item.sourceName}</Text>
            <Text style={[styles.feedBody, { color: colors.mutedForeground }]}>{item.description}</Text>
            <Text style={[styles.feedMeta, { color: colors.mutedForeground }]}>Publié le {dateLabel(item.publishedAt)}</Text>
            <Pressable onPress={() => openExternalUrl(item.sourceUrl)} accessibilityRole="link">
              <Text style={[styles.feedLink, { color: colors.primary }]}>Voir la source d’origine</Text>
            </Pressable>
            <Text style={[styles.feedNotice, { color: colors.mutedForeground }]}>Information externe à vérifier auprès de la source avant toute décision.</Text>
          </View>
        ))}
        {publicSources.places.slice(0, 6).map((place, index) => {
          const tags = place.tags && typeof place.tags === 'object' ? place.tags as Record<string, unknown> : {};
          const name = typeof place.name === 'string' ? place.name : 'Lieu issu d’une source publique';
          const address = [place.address, place.quartier, place.ville]
            .filter((value): value is string => typeof value === 'string' && Boolean(value))
            .join(' · ');
          const sourceName = typeof tags.sourceName === 'string' ? tags.sourceName : 'Source publique';
          return (
            <View key={String(place.id || `${name}-${index}`)} style={[styles.feedCard, { backgroundColor: colors.card, borderColor: colors.border }]} testID={`mobile-pratique-public-place-${place.id || index}`}>
              <Text style={[styles.feedTitle, { color: colors.foreground }]}>{name}</Text>
              {address ? <Text style={[styles.feedMeta, { color: colors.mutedForeground }]}>{address}</Text> : null}
              {typeof place.placeType === 'string' ? <Text style={[styles.feedMeta, { color: colors.mutedForeground }]}>{place.placeType}</Text> : null}
              <Text style={[styles.feedMeta, { color: colors.mutedForeground }]}>Source : {sourceName} · Fiche publique non vérifiée</Text>
            </View>
          );
        })}
      </View>

      <View>
        <SectionTitle eyebrow="BESOIN MAINTENANT" title="Accès rapides" />
        <View style={styles.quickGrid}>
          {practicalQuickLinks.map((item) => <PracticalLink key={item.label} item={item} onPress={() => openRoute(item.route)} />)}
        </View>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Ouvrir les services autour de moi"
        onPress={() => openRoute('/carte')}
        style={({ pressed }) => [styles.around, { backgroundColor: colors.secondary, borderColor: colors.border, opacity: pressed ? 0.8 : 1 }]}
        testID="button-mobile-pratique-around-me"
      >
        <View style={[styles.aroundIcon, { backgroundColor: colors.secondaryForeground }]}>
          <Feather name="map-pin" size={20} color={colors.secondary} />
        </View>
        <View style={styles.aroundCopy}>
          <Text style={[styles.aroundTitle, { color: colors.secondaryForeground }]}>Autour de moi</Text>
          <Text style={[styles.aroundBody, { color: colors.secondaryForeground }]}>Ouvrir la carte existante et utiliser ma position.</Text>
        </View>
        <Feather name="arrow-right" size={20} color={colors.secondaryForeground} />
      </Pressable>

      <View>
        <SectionTitle eyebrow="EXPLORER" title="Par catégorie" />
        <View style={styles.categories}>
          {practicalCategories.map((item) => <PracticalLink key={`${item.route}-${item.label}`} compact item={item} onPress={() => openRoute(item.route)} />)}
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: 22, overflow: 'hidden', padding: 22, position: 'relative' },
  heroAccent: { backgroundColor: '#f4c430', borderRadius: 99, height: 7, left: 0, position: 'absolute', top: 0, width: 74 },
  eyebrow: { fontFamily: 'Inter_700Bold', fontSize: 10, letterSpacing: 1.2, opacity: 0.8 },
  heroTitle: { fontFamily: 'Inter_700Bold', fontSize: 28, letterSpacing: -0.7, marginTop: 9 },
  heroBody: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 19, marginTop: 9, maxWidth: 320, opacity: 0.88 },
  searchBox: { alignItems: 'center', borderRadius: 15, borderWidth: 1, flexDirection: 'row', gap: 10, minHeight: 56, paddingHorizontal: 15 },
  input: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 13, minHeight: 54 },
  recentRow: { gap: 7 },
  recentLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 10, letterSpacing: 0.6, textTransform: 'uppercase' },
  recentPills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  recentPill: { borderRadius: 99, borderWidth: 1, maxWidth: '100%', paddingHorizontal: 9, paddingVertical: 6 },
  recentText: { fontFamily: 'Inter_500Medium', fontSize: 10 },
  results: { gap: 8, marginTop: -12 },
  intentCard: { borderRadius: 16, borderWidth: 1, gap: 10, padding: 14 },
  intentHeader: { gap: 4 },
  intentEyebrow: { fontFamily: 'Inter_700Bold', fontSize: 10, letterSpacing: 1.1 },
  intentTitle: { fontFamily: 'Inter_700Bold', fontSize: 16 },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  filterPill: { borderRadius: 99, paddingHorizontal: 9, paddingVertical: 6 },
  filterText: { fontFamily: 'Inter_500Medium', fontSize: 10 },
  intentNote: { fontFamily: 'Inter_400Regular', fontSize: 11, lineHeight: 17 },
  intentButton: { alignItems: 'center', borderRadius: 11, flexDirection: 'row', gap: 7, justifyContent: 'center', paddingVertical: 11 },
  intentButtonText: { fontFamily: 'Inter_600SemiBold', fontSize: 12 },
  noResult: { fontFamily: 'Inter_400Regular', fontSize: 12, lineHeight: 18, paddingHorizontal: 4 },
  quickGrid: { gap: 9 },
  quickLink: { alignItems: 'center', borderRadius: 15, borderWidth: 1, flexDirection: 'row', gap: 11, minHeight: 68, padding: 12 },
  iconWrap: { alignItems: 'center', borderRadius: 12, height: 40, justifyContent: 'center', width: 40 },
  linkCopy: { flex: 1 },
  quickLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 13 },
  linkDescription: { fontFamily: 'Inter_400Regular', fontSize: 11, lineHeight: 16, marginTop: 2 },
  around: { alignItems: 'center', borderRadius: 18, borderWidth: 1, flexDirection: 'row', gap: 12, padding: 15 },
  aroundIcon: { alignItems: 'center', borderRadius: 12, height: 42, justifyContent: 'center', width: 42 },
  aroundCopy: { flex: 1 },
  aroundTitle: { fontFamily: 'Inter_700Bold', fontSize: 15 },
  aroundBody: { fontFamily: 'Inter_400Regular', fontSize: 11, lineHeight: 17, marginTop: 3 },
  categories: { gap: 8 },
  feedSection: { gap: 9 },
  feedCard: { borderRadius: 15, borderWidth: 1, gap: 7, padding: 13 },
  feedTitleRow: { alignItems: 'flex-start', flexDirection: 'row', gap: 8, justifyContent: 'space-between' },
  feedTitle: { flex: 1, fontFamily: 'Inter_700Bold', fontSize: 14, lineHeight: 19 },
  feedBadge: { fontFamily: 'Inter_600SemiBold', fontSize: 10, textAlign: 'right' },
  feedBody: { fontFamily: 'Inter_400Regular', fontSize: 12, lineHeight: 18 },
  feedMeta: { fontFamily: 'Inter_400Regular', fontSize: 10, lineHeight: 15 },
  feedNotice: { fontFamily: 'Inter_400Regular', fontSize: 10, lineHeight: 15 },
  feedActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, paddingTop: 2 },
  feedLink: { fontFamily: 'Inter_600SemiBold', fontSize: 11, paddingVertical: 3 },
  confirmationActions: { borderTopWidth: 1, gap: 8, marginTop: 5, paddingTop: 9 },
  confirmationState: { fontFamily: 'Inter_500Medium', fontSize: 10, lineHeight: 15 },
  confirmationButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  confirmationButton: { alignItems: 'center', borderRadius: 9, borderWidth: 1, flexGrow: 1, flexDirection: 'row', gap: 5, justifyContent: 'center', minHeight: 35, minWidth: 90, paddingHorizontal: 8 },
  confirmationButtonText: { fontFamily: 'Inter_600SemiBold', fontSize: 10 },
  confirmationHint: { fontFamily: 'Inter_400Regular', fontSize: 10, lineHeight: 15 },
  confirmationLoginRow: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  confirmationLoginCopy: { flex: 1, minWidth: 190 },
  confirmationLoginButton: { alignItems: 'center', borderRadius: 9, borderWidth: 1, flexDirection: 'row', gap: 5, paddingHorizontal: 10, paddingVertical: 8 },
  confirmationLoginText: { fontFamily: 'Inter_600SemiBold', fontSize: 11 },
  category: { alignItems: 'center', borderRadius: 14, borderWidth: 1, flexDirection: 'row', gap: 10, minHeight: 54, paddingHorizontal: 11 },
  categoryLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 12 },
});