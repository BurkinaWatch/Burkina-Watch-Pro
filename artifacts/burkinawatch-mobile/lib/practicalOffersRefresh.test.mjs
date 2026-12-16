import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { QueryClient } from '@tanstack/react-query';
import { createPracticalOfferTestApp } from '../../api-server/src/routes/practicalOfferTestSupport.ts';
import { fetchPracticalOffers } from './practicalData.ts';

test('refreshing practical offers removes an expired offer from the mobile query cache', async () => {
  const expiredOffer = {
    id: 'expired-offer',
    title: 'Offre déjà expirée',
    description: 'Cette offre ne doit plus être affichée.',
    status: 'APPROVED',
    endsAt: new Date('2000-01-01T00:00:00.000Z'),
  };
  const testStorage = {
    async getOffers() {
      return [expiredOffer].filter((offer) =>
        offer.status !== 'CANCELLED' &&
        (!offer.endsAt || new Date(offer.endsAt).getTime() > Date.now()),
      );
    },
    async getOffer(id) {
      return (await this.getOffers()).find((offer) => offer.id === id);
    },
    async createOffer() {
      throw new Error('Creating offers is not part of this test.');
    },
    async getUser() {
      return undefined;
    },
    async getPracticalConfirmationSummary() {
      return {
        confirm: 0,
        report: 0,
        contest: 0,
        currentAction: null,
        state: 'unknown',
      };
    },
  };
  const app = createPracticalOfferTestApp({
    storage: testStorage,
    getPlaceById: async () => undefined,
    isAuthenticated: (_req, _res, next) => next(),
    mutationLimiter: (_req, _res, next) => next(),
  });
  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const offersPath = '/api/pratique/offers?limit=24';
  const queryKey = ['mobile-pratique-offers', offersPath];
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  queryClient.setQueryData(queryKey, [expiredOffer]);

  try {
    assert.deepEqual(queryClient.getQueryData(queryKey), [expiredOffer]);

    const refreshedOffers = await queryClient.fetchQuery({
      queryKey,
      staleTime: 0,
      queryFn: () => fetchPracticalOffers(async (path) => {
        const response = await fetch(`http://127.0.0.1:${address.port}${path}`);
        assert.equal(response.status, 200);
        return response.json();
      }, offersPath),
    });

    assert.deepEqual(refreshedOffers, []);
    assert.deepEqual(queryClient.getQueryData(queryKey), []);
  } finally {
    queryClient.clear();
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
});
