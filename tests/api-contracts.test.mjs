import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isMatchListResponse, isStandingsResponse, isScorersResponse } from '../src/lib/apiContracts.ts';

const standing = { position: 1, team: 'Alpha FC', crest: null, played: 4, won: 1, draw: 1, lost: 2, goalDifference: -2, points: 4 };
const scorer = { position: 1, player: 'Player A', team: 'Alpha FC', crest: null, goals: 3, assists: 0, playedMatches: 4 };
const league = { leagueId: 'epl', leagueName: 'Premier League' };
const standings = rows => ({ success: true, leagues: [{ ...league, standings: rows }] });
const scorers = rows => ({ success: true, leagues: [{ ...league, scorers: rows }] });

test('match list rejects application-level failure even with HTTP 200 and a matches array', () => {
  assert.equal(isMatchListResponse({ success: false, matches: [] }), false);
  assert.equal(isMatchListResponse({ matches: [] }), false);
  assert.equal(isMatchListResponse({ success: true, matches: [] }), true);
  assert.equal(isMatchListResponse({ success: true, matches: {} }), false);
  assert.equal(isMatchListResponse(null), false);
});

test('both league responses accept valid empty data, not missing data', () => {
  for (const validate of [isStandingsResponse, isScorersResponse]) {
    assert.equal(validate({ success: true, leagues: [] }), true);
    for (const bad of [null, [], { success: true }, { success: true, leagues: {} },
      { success: false, leagues: [] }, { success: true, leagues: [null] }]) {
      assert.equal(validate(bad), false);
    }
  }
});

test('standings allow valid rows and signed goal difference and points', () => {
  assert.equal(isStandingsResponse(standings([standing, { ...standing, points: -1 }])), true);
  assert.equal(isStandingsResponse(standings([])), true);
});

test('standings reject malformed nested arrays and rows before rendering', () => {
  for (const bad of [null, {}, [null], [{ ...standing, team: {} }], [{ ...standing, played: -1 }],
    [{ ...standing, points: '4' }], [{ ...standing, goalDifference: NaN }], [{ ...standing, crest: {} }]]) {
    assert.equal(isStandingsResponse(standings(bad)), false);
  }
});

test('scorers allow missing assists without pretending they are zero', () => {
  assert.equal(isScorersResponse(scorers([scorer, { ...scorer, assists: null }, { ...scorer, assists: undefined }])), true);
  assert.equal(isScorersResponse(scorers([])), true);
});

test('scorers reject malformed nested arrays and rows before rendering', () => {
  for (const bad of [null, {}, [null], [{ ...scorer, player: {} }], [{ ...scorer, goals: -1 }],
    [{ ...scorer, playedMatches: '4' }], [{ ...scorer, assists: '2' }]]) {
    assert.equal(isScorersResponse(scorers(bad)), false);
  }
});
