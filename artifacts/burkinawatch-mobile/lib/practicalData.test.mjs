import assert from 'node:assert/strict';
import test from 'node:test';
import { practicalOfferStatusLabel } from './practicalData.ts';

test('an approved practical offer has a clear French status label', () => {
  assert.equal(practicalOfferStatusLabel('APPROVED'), 'Approuvée');
});
