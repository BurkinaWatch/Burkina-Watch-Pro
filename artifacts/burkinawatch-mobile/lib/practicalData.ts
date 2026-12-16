import type { PracticalConfirmationSummary } from '@workspace/api-client-react';

export type PracticalFeedOffer = {
  id: string | number;
  title: string;
  description: string;
  sourceType?: string | null;
  sourceName?: string | null;
  sourceUrl?: string | null;
  status?: string | null;
  category?: string | null;
  zone?: string | null;
  placeName?: string | null;
  price?: string | number | null;
  currency?: string | null;
  availability?: string | null;
  publishedAt?: string | Date | null;
  collectedAt?: string | Date | null;
  endsAt?: string | Date | null;
  phone?: string | null;
  whatsapp?: string | null;
  confirmations?: PracticalConfirmationSummary;
};

export type PracticalFeedSignal = {
  id: string | number;
  titre?: string | null;
  title?: string | null;
  description?: string | null;
  signalType?: string | null;
  sourceType?: string | null;
  sourceName?: string | null;
  expiresAt?: string | Date | null;
  freshnessExpiresAt?: string | Date | null;
  localisation?: string | null;
  createdAt?: string | Date | null;
  confirmations?: PracticalConfirmationSummary;
};

export type PublicPracticalItem = {
  id: string;
  title: string;
  description: string;
  sourceName: string;
  sourceUrl: string;
  publishedAt: string | null;
};

export type PublicPracticalSources = {
  places: Record<string, unknown>[];
  items: PublicPracticalItem[];
  sources: Record<string, unknown>[];
};

export type PracticalPlacesResult<T> = {
  data: T;
  isCachedFallback: boolean;
  cachedAt: string | null;
};

export function practicalPlacesPath(placeType: string): string {
  return `/places?placeType=${encodeURIComponent(placeType)}`;
}

export async function fetchPracticalPlacesWithFallback<T>(
  fetchFresh: () => Promise<T>,
  saveFresh: (data: T) => Promise<void>,
  readCached: () => Promise<{ data: T; savedAt: string | null } | null>,
): Promise<PracticalPlacesResult<T>> {
  let data: T;
  try {
    data = await fetchFresh();
  } catch (error) {
    try {
      const cached = await readCached();
      if (cached) return { data: cached.data, isCachedFallback: true, cachedAt: cached.savedAt };
    } catch {
      // Preserve the server error when local storage is unavailable too.
    }
    throw error;
  }

  try {
    await saveFresh(data);
  } catch (error) {
    console.warn('[Pratique] Catalogue récent chargé, mais cache local indisponible.', error);
  }
  return { data, isCachedFallback: false, cachedAt: null };
}

function objectRecords(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    : [];
}

function recordsFromContract(value: unknown, keys: string[]): Record<string, unknown>[] {
  if (Array.isArray(value)) return objectRecords(value);
  if (!value || typeof value !== 'object') return [];

  const envelope = value as Record<string, unknown>;
  for (const key of keys) {
    if (Array.isArray(envelope[key])) return objectRecords(envelope[key]);
  }
  return [];
}

export function normalizePracticalOffers(value: unknown): PracticalFeedOffer[] {
  return recordsFromContract(value, ['offers', 'items'])
    .filter((item) => item.id !== undefined && typeof item.title === 'string')
    .map((item) => item as PracticalFeedOffer);
}

export function practicalOfferStatusLabel(status?: string | null): string {
  const labels: Record<string, string> = {
    ACTIVE: 'Active',
    APPROVED: 'Approuvée',
    PENDING: 'En attente de validation',
    UNVERIFIED: 'Non vérifiée',
    EXPIRED: 'Expirée',
    CANCELLED: 'Annulée',
  };
  return labels[status || 'UNVERIFIED'] || status || 'Non vérifiée';
}

export async function fetchPracticalOffers(
  requestJson: (path: string) => Promise<unknown>,
  path: string,
): Promise<PracticalFeedOffer[]> {
  return normalizePracticalOffers(await requestJson(path));
}

export function normalizePracticalSignals(value: unknown): PracticalFeedSignal[] {
  return recordsFromContract(value, ['signals', 'signalements'])
    .filter((item) => item.id !== undefined)
    .map((item) => item as PracticalFeedSignal);
}

export function normalizePublicPracticalSources(value: unknown): PublicPracticalSources {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { places: [], items: [], sources: [] };
  }

  const envelope = value as Record<string, unknown>;
  const items = objectRecords(envelope.items)
    .filter((item) =>
      typeof item.id === 'string' &&
      typeof item.title === 'string' &&
      typeof item.description === 'string' &&
      typeof item.sourceName === 'string' &&
      typeof item.sourceUrl === 'string',
    )
    .map((item) => item as unknown as PublicPracticalItem);

  return {
    places: objectRecords(envelope.places),
    items,
    sources: objectRecords(envelope.sources),
  };
}

function searchTerms(searchText: string): string[] {
  return searchText.toLocaleLowerCase('fr-FR').trim().split(/\s+/).filter((term) => term.length > 2);
}

export function filterPracticalOffers(
  offers: PracticalFeedOffer[],
  searchText: string,
): PracticalFeedOffer[] {
  const terms = searchTerms(searchText);
  const matches = !terms.length
    ? offers
    : offers.filter((offer) => {
        const haystack = [offer.title, offer.description, offer.category, offer.zone, offer.placeName]
          .filter(Boolean)
          .join(' ')
          .toLocaleLowerCase('fr-FR');
        return terms.every((term) => haystack.includes(term));
      });
  return matches.slice(0, 6);
}

export function filterPracticalSignals(
  signals: PracticalFeedSignal[],
  searchText: string,
): PracticalFeedSignal[] {
  const terms = searchTerms(searchText);
  const matches = !terms.length
    ? signals
    : signals.filter((signal) => {
        const haystack = [signal.titre, signal.title, signal.description, signal.signalType, signal.localisation]
          .filter(Boolean)
          .join(' ')
          .toLocaleLowerCase('fr-FR');
        return terms.some((term) => haystack.includes(term));
      });
  return matches.slice(0, 4);
}

export function practicalFeedPaths(searchText: string): {
  offers: string;
  signals: string;
  publicSources: string;
} {
  const params = new URLSearchParams();
  if (searchText.trim()) params.set('search', searchText.trim());
  return {
    offers: '/pratique/offers?limit=24',
    signals: '/pratique/signals?limit=12',
    publicSources: `/pratique/public-sources?${params.toString()}`,
  };
}

export function formatPracticalCacheDate(value: string | null | undefined): string {
  if (!value) return 'date inconnue';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'date inconnue'
    : date.toLocaleString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
