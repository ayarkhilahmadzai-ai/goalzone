import assert from 'node:assert/strict';
import { test } from 'node:test';
import { displayStatus } from '../src/lib/matchFreshness.ts';

const now = Date.parse('2026-12-31T12:00:00Z');
const at = (status, minutes) => ({ status, kickoff: new Date(now + minutes * 60_000).toISOString() });

test('only plausible current live matches retain live status', () => {
  assert.equal(displayStatus(at('live', -45), now), 'live');
  assert.equal(displayStatus(at('live', -24 * 60), now), 'unconfirmed');
  assert.equal(displayStatus(at('live', -360), now), 'unconfirmed');
  assert.equal(displayStatus(at('live', 60), now), 'unconfirmed');
});
test('past upcoming status is unconfirmed, never fabricated as finished', () => {
  assert.equal(displayStatus(at('upcoming', -1), now), 'unconfirmed');
  assert.equal(displayStatus(at('upcoming', 0), now), 'unconfirmed');
  assert.equal(displayStatus(at('upcoming', 1), now), 'upcoming');
  assert.equal(displayStatus(at('finished', -43_200), now), 'finished');
});
test('invalid kickoff is never presented as live', () => {
  assert.equal(displayStatus({ status: 'live', kickoff: 'invalid' }, now), 'unconfirmed');
});
