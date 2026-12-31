// Validate the JSON boundary before handing data to React.
type JsonObject = Record<string, unknown>;

function isRecord(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isText(value: unknown): value is string {
  return typeof value === 'string';
}

function isInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

function isCount(value: unknown): value is number {
  return isInteger(value) && value >= 0;
}

function isCrest(value: unknown): boolean {
  return value == null || typeof value === 'string';
}

export type StandingRow = {
  position: number;
  team: string;
  crest?: string | null;
  played: number;
  won: number;
  draw: number;
  lost: number;
  goalDifference: number;
  points: number;
};

export type Scorer = {
  position: number;
  player: string;
  team: string;
  crest?: string | null;
  goals: number;
  assists?: number | null;
  playedMatches: number;
};

export type LeagueTable = {
  leagueId: string;
  leagueName: string;
  standings: StandingRow[];
};

export type ScorerLeague = {
  leagueId: string;
  leagueName: string;
  scorers: Scorer[];
};

function isLeague(value: unknown): value is JsonObject {
  return isRecord(value) && isText(value.leagueId) && isText(value.leagueName);
}

function isStanding(value: unknown): value is StandingRow {
  return isRecord(value) && isCount(value.position) && isText(value.team) &&
    isCrest(value.crest) && isCount(value.played) && isCount(value.won) &&
    isCount(value.draw) && isCount(value.lost) && isInteger(value.goalDifference) &&
    isInteger(value.points);
}

function isScorer(value: unknown): value is Scorer {
  return isRecord(value) && isCount(value.position) && isText(value.player) &&
    isText(value.team) && isCrest(value.crest) && isCount(value.goals) &&
    (value.assists == null || isCount(value.assists)) && isCount(value.playedMatches);
}

export function isStandingsResponse(value: unknown): value is { success: true; leagues: LeagueTable[] } {
  return isRecord(value) && value.success === true && Array.isArray(value.leagues) &&
    value.leagues.every(league => isLeague(league) &&
      Array.isArray(league.standings) && league.standings.every(isStanding));
}

export function isScorersResponse(value: unknown): value is { success: true; leagues: ScorerLeague[] } {
  return isRecord(value) && value.success === true && Array.isArray(value.leagues) &&
    value.leagues.every(league => isLeague(league) &&
      Array.isArray(league.scorers) && league.scorers.every(isScorer));
}

// Individual fixture rows are validated separately by the match list loader.
export function isMatchListResponse(value: unknown): boolean {
  return isRecord(value) && value.success === true && Array.isArray(value.matches);
}
