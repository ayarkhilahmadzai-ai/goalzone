
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { AuthProvider, useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { isMatchListResponse } from '@/lib/apiContracts';
import { displayStatus } from '@/lib/matchFreshness';
import {
  rowToMatch,
  type MatchRow,
} from '@/lib/matchMapping';

import Header from '@/components/Header';
import Footer from '@/components/Footer';
import LiveTicker from '@/components/LiveTicker';

import Home from '@/pages/Home';
import MatchPage from '@/pages/MatchPage';
import AdminLogin from '@/pages/AdminLogin';
import AdminDashboard from '@/pages/AdminDashboard';

import { SAMPLE_LEAGUES } from '@/data';

import type {
  Match,
  MatchDetails,
  MatchEvent,
  MatchPlayer,
  MatchStatistic,
} from '@/types';

type Route = 'home' | 'admin';

function parseHash(): Route {
  return window.location.hash.replace('#/', '') === 'admin'
    ? 'admin'
    : 'home';
}

type ApiFootballEvent = {
  time?: {
    elapsed?: number | null;
    extra?: number | null;
  };
  team?: {
    id?: number;
    name?: string;
  };
  player?: {
    name?: string;
  };
  type?: string;
  detail?: string;
};

type ApiFootballLineupPlayer = {
  player?: {
    id?: number;
    name?: string;
    number?: number;
    pos?: string;
  };
};

type ApiFootballLineup = {
  team?: {
    name?: string;
    id?: number;
  };
  startXI?: ApiFootballLineupPlayer[];
  substitutes?: ApiFootballLineupPlayer[];
};

type ApiFootballStatistic = {
  team?: {
    name?: string;
    id?: number;
  };
  statistics?: {
    type?: string;
    value?: number | string | null;
  }[];
};

function preserveMatchesOnPartialFailure(
  current: Match[],
  previous: Match[],
  partialFailure: boolean,
  isSameMatch: (a: Match, b: Match) => boolean
): Match[] {
  const visible = [...current];
  if (!partialFailure) return visible;
  for (const oldMatch of previous) {
    // Behåll saknade matcher utan att återinföra dubbletter.
    // Kolliderande UI-ID:n får inte dölja skilda fixture-ID:n.
    if (!visible.some((match) => isSameMatch(match, oldMatch))) {
      visible.push(oldMatch);
    }
  }
  return visible;
}

function ensureUniqueMatchIds(matches: Match[]): Match[] {
  // Skydda React-nycklar och detaljvyer även när två olika matcher
  // råkar få samma interna ID från separata datakällor.
  const reserved = new Set(matches.map((match) => match.id));
  const used = new Set<string>();
  return matches.map((match) => {
    if (!used.has(match.id)) {
      used.add(match.id);
      return match;
    }
    let suffix = 2;
    let uniqueId = `${match.id}--duplicate-${suffix}`;
    while (reserved.has(uniqueId) || used.has(uniqueId)) {
      suffix += 1;
      uniqueId = `${match.id}--duplicate-${suffix}`;
    }
    used.add(uniqueId);
    return { ...match, id: uniqueId };
  });
}

function countMatchIds(matches: Match[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const match of matches) {
    counts.set(match.id, (counts.get(match.id) ?? 0) + 1);
  }
  return counts;
}

function normalizeTeamName(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(fc|cf|afc|sc|club|football)\b/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function sameTeam(a: string, b: string): boolean {
  const normalizedA = normalizeTeamName(a);
  const normalizedB = normalizeTeamName(b);
  // Tomma namn eller namn som enbart består av klubbförkortningar
  // får aldrig räknas som en säker lagmatchning.
  return normalizedA.length > 0 &&
    normalizedB.length > 0 &&
    normalizedA === normalizedB;
}

function getEventType(
  event: ApiFootballEvent
): MatchEvent['type'] | null {
  const type = typeof event.type === 'string'
    ? event.type.trim().toLowerCase()
    : '';
  const detail = typeof event.detail === 'string'
    ? event.detail.trim().toLowerCase()
    : '';

  if (type === 'goal') {
    return 'goal';
  }

  if (type === 'subst') {
    return 'sub';
  }

  if (type === 'card') {
    if (detail.includes('red')) {
      return 'red';
    }

    if (detail.includes('yellow')) {
      return 'yellow';
    }
  }

  return null;
}

function mapEvents(
  rawEvents: ApiFootballEvent[],
  match: Match
): MatchEvent[] {
  const result: MatchEvent[] = [];

  for (const event of rawEvents) {
    const type = getEventType(event);

    if (!type) continue;

    const minute = event.time?.elapsed;

    if (typeof minute !== 'number' || !Number.isSafeInteger(minute) || minute < 0) continue;

    const teamName = event.team?.name ?? '';

    // API-namn kan skilja sig från visningsnamn. Använd även kortnamn,
    // men bara när exakt ett av lagen matchar.
    const homeMatches = sameTeam(teamName, match.home.name) ||
      sameTeam(teamName, match.home.short);
    const awayMatches = sameTeam(teamName, match.away.name) ||
      sameTeam(teamName, match.away.short);

    if (homeMatches === awayMatches) {
      // Okänt eller tvetydigt lagnamn: gissa aldrig lag.
      continue;
    }

    const team: 'home' | 'away' = homeMatches ? 'home' : 'away';

    result.push({
      minute,
      type,
      team,
      player: typeof event.player?.name === 'string' && event.player.name.trim()
        ? event.player.name.trim()
        : 'Okänd spelare',
    });
  }

  return result.sort(
    (a, b) => a.minute - b.minute
  );
}

function mapPlayers(
  players: ApiFootballLineupPlayer[],
  substitute: boolean
): MatchPlayer[] {
  return players
    .filter((entry) => typeof entry.player?.name === 'string' && entry.player.name.trim().length > 0)
    .map((entry) => {
      const player = entry.player!;

      return {
        id: typeof player.id === 'number' &&
          Number.isSafeInteger(player.id) &&
          player.id > 0
          ? String(player.id)
          : `name:${player.name!.trim().toLocaleLowerCase('sv')}`,
        name: player.name!.trim(),
        number: typeof player.number === 'number' && Number.isSafeInteger(player.number) && player.number > 0
          ? player.number
          : undefined,
        position: typeof player.pos === 'string' && player.pos.trim()
          ? player.pos.trim()
          : undefined,
        substitute,
      };
    });
}

function mapLineups(
  rawLineups: ApiFootballLineup[],
  match: Match
): MatchDetails['lineups'] {
  const result: MatchDetails['lineups'] = {
    home: [],
    away: [],
  };

  for (const lineup of rawLineups) {
    const teamName = lineup.team?.name ?? '';

    const homeMatches = sameTeam(teamName, match.home.name) ||
      sameTeam(teamName, match.home.short);
    const awayMatches = sameTeam(teamName, match.away.name) ||
      sameTeam(teamName, match.away.short);

    // Undvik att placera en laguppställning under fel lag.
    if (homeMatches === awayMatches) continue;

    const side: 'home' | 'away' = homeMatches ? 'home' : 'away';

    const players = [
      ...mapPlayers(lineup.startXI ?? [], false),
      ...mapPlayers(lineup.substitutes ?? [], true),
    ];
    // API:t kan skicka flera uppställningsposter för samma lag.
    // Slå ihop dem utan att skriva över spelare från tidigare poster.
    const existing = result[side];
    const combined = [...existing];

    for (const player of players) {
      const nameKey = player.name.trim().toLocaleLowerCase('sv');
      const duplicateIndex = combined.findIndex((candidate) => {
        const candidateName = candidate.name.trim().toLocaleLowerCase('sv');
        // Två olika giltiga API-ID:n ska inte slås ihop enbart
        // för att spelarna råkar ha samma namn.
        const candidateHasId = /^\d+$/.test(candidate.id);
        const playerHasId = /^\d+$/.test(player.id);
        if (candidateHasId && playerHasId) {
          return candidate.id === player.id;
        }
        return candidateName === nameKey;
      });

      if (duplicateIndex === -1) {
        combined.push(player);
      } else {
        const previous = combined[duplicateIndex];
        // Behåll startspelare framför reservposter och komplettera
        // saknade uppgifter från den andra posten.
        const preferred = previous.substitute && !player.substitute
          ? player
          : previous;
        const fallback = preferred === previous ? player : previous;
        combined[duplicateIndex] = {
          ...preferred,
          id: /^\d+$/.test(preferred.id) ? preferred.id : fallback.id,
          number: preferred.number ?? fallback.number,
          position: preferred.position ?? fallback.position,
        };
      }
    }

    result[side] = combined;
  }

  return result;
}

function statisticNumber(
  value: number | string | null | undefined
): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 ? value : null;
  }

  if (typeof value !== 'string') {
    return null;
  }

  const normalized = value.trim();
  // Tillåt vanliga numeriska värden och procentsatser, men inte
  // godtyckliga strängar där Number() kan ge ett oväntat resultat.
  if (!/^\d+(?:\.\d+)?%?$/.test(normalized)) return null;

  const parsed = Number(normalized.replace(/%$/, ''));

  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function mapStatistics(
  rawStatistics: ApiFootballStatistic[],
  match: Match
): MatchStatistic[] {
  const matchingSide = (name: string): 'home' | 'away' | null => {
    const homeMatches = sameTeam(name, match.home.name) ||
      sameTeam(name, match.home.short);
    const awayMatches = sameTeam(name, match.away.name) ||
      sameTeam(name, match.away.short);
    if (homeMatches === awayMatches) return null;
    return homeMatches ? 'home' : 'away';
  };

  const homeRows = rawStatistics.filter((entry) =>
    matchingSide(entry.team?.name ?? '') === 'home'
  );
  const awayRows = rawStatistics.filter((entry) =>
    matchingSide(entry.team?.name ?? '') === 'away'
  );

  if (homeRows.length === 0 || awayRows.length === 0) {
    return [];
  }

  // Samla statistik per lag. Om API:t ger olika värden för samma
  // statistiktyp går det inte att avgöra vilket som är korrekt.
  const collectValues = (statistics: ApiFootballStatistic['statistics']) => {
    const values = new Map<string, { name: string; value: number | null }>();

    for (const statistic of statistics ?? []) {
      if (typeof statistic.type !== 'string' || !statistic.type.trim()) continue;
      const name = statistic.type.trim();
      const key = name.toLocaleLowerCase('en');
      const value = statisticNumber(statistic.value);
      if (value === null) continue;

      const previous = values.get(key);
      if (!previous) {
        values.set(key, { name, value });
      } else if (previous.value !== null && previous.value !== value) {
        // En konflikt förblir ogiltig även om fler dubletter följer.
        values.set(key, { name: previous.name, value: null });
      }
    }

    return values;
  };

  // En match kan ha flera statistikblock per lag. Samla alla block
  // innan dubletter och motstridiga värden kontrolleras.
  const homeValues = collectValues(homeRows.flatMap((row) => row.statistics ?? []));
  const awayValues = collectValues(awayRows.flatMap((row) => row.statistics ?? []));
  const result: MatchStatistic[] = [];

  for (const [key, homeStat] of homeValues) {
    const awayStat = awayValues.get(key);
    if (homeStat.value === null || !awayStat || awayStat.value === null) continue;

    result.push({
      name: homeStat.name,
      home: homeStat.value,
      away: awayStat.value,
    });
  }

  return result;
}

async function fetchMatchDetails(
  match: Match
): Promise<MatchDetails | null> {
  const fixtureId = match.apiFootballFixtureId;

  if (
    typeof fixtureId !== 'number' ||
    !Number.isSafeInteger(fixtureId) ||
    fixtureId <= 0
  ) {
    return null;
  }

  const { data, error } =
    await supabase.functions.invoke(
      'football-api-details',
      {
        body: { fixtureId },
      }
    );

  if (error) {
    console.error(
      'Could not load API-Football details:',
      error
    );

    return null;
  }

  if (
    !data?.success ||
    !data?.found ||
    !data?.details
  ) {
    return null;
  }

  const raw = data.details;

  return {
    source: 'api-football',
    eventId: String(fixtureId),

    events: mapEvents(
      Array.isArray(raw.events)
        ? raw.events
        : [],
      match
    ),

    lineups: mapLineups(
      Array.isArray(raw.lineups)
        ? raw.lineups
        : [],
      match
    ),

    statistics: mapStatistics(
      Array.isArray(raw.statistics)
        ? raw.statistics
        : [],
      match
    ),
  };
}

function AppInner() {
  const {
    session,
    loading: authLoading,
  } = useAuth();

  const [route, setRoute] =
    useState<Route>(parseHash());

  const [navigationRequest, setNavigationRequest] = useState<{ section: 'home' | 'fixtures' | 'live'; serial: number }>({ section: 'home', serial: 0 });

  const [activeLeague, setActiveLeague] =
    useState('all');

  const [
    selectedMatchId,
    setSelectedMatchId,
  ] = useState<string | null>(null);

  const [matches, setMatches] =
    useState<Match[]>([]);

  const [loading, setLoading] =
    useState(true);

  const [currentTime, setCurrentTime] = useState(() => Date.now());

  const [lastSuccessfulFetch, setLastSuccessfulFetch] =
    useState<number | null>(null);

  const [
    loadError,
    setLoadError,
  ] = useState(false);

  const [
    detailsLoadingId,
    setDetailsLoadingId,
  ] = useState<string | null>(null);

  const [detailsErrorId, setDetailsErrorId] = useState<string | null>(null);

  const initialLoadRef = useRef(true);
  const matchesRequestRef = useRef(false);
  const selectedMatchRef = useRef<Match | null>(null);

  useEffect(() => {
    const onHash = () =>
      setRoute(parseHash());

    window.addEventListener(
      'hashchange',
      onHash
    );

    return () => {
      window.removeEventListener(
        'hashchange',
        onHash
      );
    };
  }, []);

  const loadMatches = useCallback(async () => {
    if (matchesRequestRef.current) return;
    matchesRequestRef.current = true;

    if (initialLoadRef.current) {
      setLoading(true);
    }

    try {
      const [
        dbResult,
        footballResult,
      ] = await Promise.all([
        supabase
          .from('matches')
          .select('*')
          .order('kickoff', {
            ascending: false,
          }),

        supabase.functions.invoke(
          'football-matches',
          {
            body: {},
          }
        ),
      ]);

      if (dbResult.error) {
        console.error(
          'Database error:',
          dbResult.error
        );
      }

      if (footballResult.error) {
        console.error(
          'Football API error:',
          footballResult.error
        );
      }

      // Skydda matchlistan även om databassvaret är felaktigt.
      const dbResponseMalformed = !dbResult.error &&
        !Array.isArray(dbResult.data);
      const dbRows: MatchRow[] = !dbResult.error && Array.isArray(dbResult.data)
        ? dbResult.data
        : [];
      const manualMatches = dbRows
        .filter((row) =>
          row !== null &&
          typeof row === 'object' &&
          typeof row.id === 'string' &&
          typeof row.home_team === 'string' && row.home_team.trim().length > 0 &&
          typeof row.away_team === 'string' && row.away_team.trim().length > 0 &&
          typeof row.home_short === 'string' &&
          typeof row.away_short === 'string' &&
          typeof row.league_id === 'string' && row.league_id.trim().length > 0 &&
          typeof row.kickoff === 'string' &&
          Number.isFinite(Date.parse(row.kickoff)) &&
          (row.status === 'upcoming' || row.status === 'live' || row.status === 'finished') &&
          typeof row.home_score === 'number' &&
          Number.isSafeInteger(row.home_score) && row.home_score >= 0 &&
          typeof row.away_score === 'number' &&
          Number.isSafeInteger(row.away_score) && row.away_score >= 0
        )
        .map(rowToMatch);

      // Ett lyckat HTTP-svar garanterar inte att API:t skickar
      // en lista. Undvik att krascha om svaret är felaktigt.
      const apiResponseMalformed = !footballResult.error &&
        !isMatchListResponse(footballResult.data);
      const apiRows: MatchRow[] =
        !footballResult.error && !apiResponseMalformed
          ? footballResult.data.matches
          : [];

      // Om båda källorna misslyckas ska tidigare matcher ligga kvar.
      // Ett felaktigt svar räknas också som misslyckad hämtning.
      if ((dbResult.error || dbResponseMalformed) &&
          (footballResult.error || apiResponseMalformed)) {
        setLoadError(true);
        return;
      }

      // Hoppa över enskilda trasiga API-poster i stället för att
      // låta dem avbryta hela matchlistan.
      const validApiRows = apiRows.filter((m) =>
        m !== null &&
        typeof m === 'object' &&
        typeof m.home_team === 'string' && m.home_team.trim().length > 0 &&
        typeof m.away_team === 'string' && m.away_team.trim().length > 0 &&
        typeof m.home_short === 'string' &&
        typeof m.away_short === 'string' &&
        typeof m.league_id === 'string' && m.league_id.trim().length > 0 &&
        typeof m.kickoff === 'string' &&
        Number.isFinite(Date.parse(m.kickoff)) &&
        (m.status === 'upcoming' || m.status === 'live' || m.status === 'finished') &&
        typeof m.home_score === 'number' && Number.isSafeInteger(m.home_score) && m.home_score >= 0 &&
        typeof m.away_score === 'number' && Number.isSafeInteger(m.away_score) && m.away_score >= 0
      );

      // Ett delvis skadat svar ska inte radera tidigare matcher
      // som filtrerades bort från den aktuella uppdateringen.
      const dbRowsIncomplete = dbRows.length > manualMatches.length;
      const apiRowsIncomplete = apiRows.length > validApiRows.length;

      const automaticMatches: Match[] =
        validApiRows.map((m) =>
          rowToMatch({
            ...m,
            id: m.api_football_fixture_id != null &&
              typeof m.api_football_fixture_id === 'number' &&
              Number.isSafeInteger(m.api_football_fixture_id) &&
              m.api_football_fixture_id > 0
              ? `api-fixture-${m.api_football_fixture_id}`
              : `api-${m.league_id}-${m.home_short}-` +
                `${m.away_short}-${m.kickoff}`,
            // Ogiltiga fixture-ID:n får inte användas för att
            // matcha eller återanvända detaljer från andra matcher.
            api_football_fixture_id:
              typeof m.api_football_fixture_id === 'number' &&
              Number.isSafeInteger(m.api_football_fixture_id) &&
              m.api_football_fixture_id > 0
                ? m.api_football_fixture_id
                : null,
            created_at:
              new Date().toISOString(),
          })
        );

      // Undvik dubletter mellan manuella och automatiska matcher.
      // Kräv samma liga, lag och nästan samma avsparkstid.
      const normalizeTeam = (name: string) =>
        name.toLowerCase().normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]/g, '');

      const isSameMatch = (a: Match, b: Match) => {
        if (a.leagueId !== b.leagueId) return false;

        // Två verifierade fixture-ID:n får aldrig förväxlas,
        // även om interna UI-ID:n råkar vara identiska.
        if (
          a.apiFootballFixtureId != null &&
          b.apiFootballFixtureId != null
        ) {
          return a.apiFootballFixtureId === b.apiFootballFixtureId;
        }

        // Interna UI-ID:n kan återanvändas eller kollidera.
        // Utan två verifierade fixture-ID:n krävs därför alltid
        // samma lag och närliggande avsparkstid.
        const aTime = Date.parse(a.kickoff);
        const bTime = Date.parse(b.kickoff);
        const homeA = normalizeTeam(a.home.name);
        const homeB = normalizeTeam(b.home.name);
        const awayA = normalizeTeam(a.away.name);
        const awayB = normalizeTeam(b.away.name);
        return (
          Number.isFinite(aTime) &&
          Number.isFinite(bTime) &&
          Math.abs(aTime - bTime) <= 15 * 60 * 1000 &&
          homeA.length > 0 && awayA.length > 0 &&
          homeA === homeB && awayA === awayB
        );
      };

      // API:t kan skicka samma match flera gånger. Behåll bara
      // en post per match innan manuella matcher läggs till.
      const allMatches: Match[] = [];
      for (const automaticMatch of automaticMatches) {
        if (!allMatches.some((existing) =>
          isSameMatch(existing, automaticMatch)
        )) {
          allMatches.push(automaticMatch);
        }
      }

      for (const manualMatch of manualMatches) {
        const existingIndex = allMatches.findIndex(
          (match) => isSameMatch(match, manualMatch)
        );

        if (existingIndex === -1) {
          allMatches.push(manualMatch);
          continue;
        }

        // API-källan behåller resultat och status.
        // Manuellt angiven arena fyller endast tomt fält.
        const automaticMatch = allMatches[existingIndex];
        allMatches[existingIndex] = {
          ...automaticMatch,
          venue: automaticMatch.venue || manualMatch.venue,
        };
      }

      // Behåll redan hämtade detaljer när samma match uppdateras.
      setMatches((previous) => {
        // Ett kolliderande UI-ID får inte godtyckligt välja den
        // sista av flera gamla matcher. Bara entydiga ID:n kan
        // användas för direkt återkoppling till tidigare data.
        const oldIdCounts = countMatchIds(previous);
        const oldById = new Map(
          previous
            .filter((previousMatch) =>
              oldIdCounts.get(previousMatch.id) === 1
            )
            .map((previousMatch) => [previousMatch.id, previousMatch])
        );

        // Om bara en källa misslyckas: behåll tidigare matcher som
        // saknas i det partiella svaret tills båda källorna fungerar igen.
        // Undvik att lägga till en gammal dubblett av en uppdaterad match.
        const partialFailure = Boolean(
          dbResult.error || footballResult.error ||
          dbResponseMalformed || apiResponseMalformed ||
          dbRowsIncomplete || apiRowsIncomplete
        );
        const visibleMatches = preserveMatchesOnPartialFailure(
          allMatches, previous, partialFailure, isSameMatch
        );

        // Behåll samma UI-ID vid mindre ändringar av avsparkstid.
        // Kräver en entydig matchning för att inte blanda ihop matcher.
        const claimedIds = new Set<string>();
        const visibleIdCounts = countMatchIds(visibleMatches);

        const reconciledMatches = visibleMatches.map((match) => {
          // Om det nya svaret innehåller samma UI-ID flera gånger,
          // välj inte godtyckligt vilken post som får gamla detaljer.
          let old = claimedIds.has(match.id) ||
            visibleIdCounts.get(match.id) !== 1
            ? undefined
            : oldById.get(match.id);
          // Även ett identiskt UI-ID kan peka på en annan match
          // efter en uppdatering. Verifiera matchidentiteten innan
          // tidigare detaljer eller UI-ID återanvänds.
          if (old && !isSameMatch(old, match)) old = undefined;

          // API:ts fixture-ID är stabilare än lagnamn och avsparkstid.
          // Använd det först när exakt en tidigare match har samma ID.
          if (!old && match.apiFootballFixtureId != null) {
            const fixtureCandidates = previous.filter((candidate) =>
              !claimedIds.has(candidate.id) &&
              oldIdCounts.get(candidate.id) === 1 &&
              candidate.leagueId === match.leagueId &&
              candidate.apiFootballFixtureId === match.apiFootballFixtureId
            );
            if (fixtureCandidates.length === 1) old = fixtureCandidates[0];
          }

          if (!old) {
            const candidates = previous.filter((candidate) => {
              if (claimedIds.has(candidate.id) ||
                  oldIdCounts.get(candidate.id) !== 1) return false;
              if (candidate.leagueId !== match.leagueId) return false;
              const homeName = normalizeTeam(match.home.name);
              const awayName = normalizeTeam(match.away.name);
              if (
                !homeName || !awayName ||
                normalizeTeam(candidate.home.name) !== homeName ||
                normalizeTeam(candidate.away.name) !== awayName
              ) return false;
              if (
                candidate.apiFootballFixtureId != null &&
                match.apiFootballFixtureId != null &&
                candidate.apiFootballFixtureId !== match.apiFootballFixtureId
              ) return false;

              const previousTime = Date.parse(candidate.kickoff);
              const currentTime = Date.parse(match.kickoff);
              return Number.isFinite(previousTime) &&
                Number.isFinite(currentTime) &&
                // Utan gemensamt fixture-ID: använd samma snäva
                // tidsgräns som dublettkontrollen. Större ändringar
                // kräver verifierat fixture-ID för säker koppling.
                Math.abs(previousTime - currentTime) <= 15 * 60 * 1000;
            });

            if (candidates.length === 1) old = candidates[0];
          }

          if (!old || claimedIds.has(old.id)) return match;
          // Kontrollera även här att reservmatchningen inte har valt
          // ett tidigare UI-ID som tillhör flera gamla matcher.
          if (oldIdCounts.get(old.id) !== 1) return match;
          // Återanvänd aldrig en tidigare matchs ID över ligagränser,
          // även om två källor råkar använda samma interna ID.
          if (old.leagueId !== match.leagueId) return match;
          // Ett återanvänt UI-ID får inte koppla ihop två
          // olika matcher med olika verifierade fixture-ID:n.
          if (
            old.apiFootballFixtureId != null &&
            match.apiFootballFixtureId != null &&
            old.apiFootballFixtureId !== match.apiFootballFixtureId
          ) return match;
          claimedIds.add(old.id);

          const stableMatch = { ...match, id: old.id };
          if (old.apiFootballFixtureId !== match.apiFootballFixtureId) {
            return stableMatch;
          }

          return {
            ...stableMatch,
            details: old.details,
            events: old.events,
          };
        });
        return ensureUniqueMatchIds(reconciledMatches);
      });

      const partialFailure = Boolean(
        dbResult.error || footballResult.error ||
        dbResponseMalformed || apiResponseMalformed ||
        dbRowsIncomplete || apiRowsIncomplete
      );
      setLoadError(partialFailure);
      if (!partialFailure) setLastSuccessfulFetch(Date.now());
    } catch (error) {
      console.error(
        'Error loading matches:',
        error
      );

      setLoadError(true);
    } finally {
      initialLoadRef.current = false;
      matchesRequestRef.current = false;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMatches();

    // Uppdatera i bakgrunden när fliken är synlig.
    const timer = window.setInterval(() => {
      if (
        document.visibilityState === 'visible'
      ) {
        setCurrentTime(Date.now());
        void loadMatches();
      }
    }, 30_000);

    const onVisibilityChange = () => {
      if (
        document.visibilityState === 'visible'
      ) {
        setCurrentTime(Date.now());
        void loadMatches();
      }
    };

    document.addEventListener(
      'visibilitychange',
      onVisibilityChange
    );

    return () => {
      window.clearInterval(timer);
      document.removeEventListener(
        'visibilitychange',
        onVisibilityChange
      );
    };
  }, [loadMatches]);

  const selectedMatch = useMemo(
    () =>
      selectedMatchId
        ? matches.find(
            (m) =>
              m.id === selectedMatchId
          ) ?? null
        : null,
    [matches, selectedMatchId]
  );

  const selectedFixtureId =
    selectedMatch?.apiFootballFixtureId;
  const selectedIsLive = selectedMatch != null && displayStatus(selectedMatch, currentTime) === 'live';

  // Håll senaste valda matchen tillgänglig.
  selectedMatchRef.current = selectedMatch;

  useEffect(() => {
    if (
      !selectedMatchId ||
      !selectedFixtureId
    ) {
      return;
    }

    let cancelled = false;
    let inFlight = false;
    let retryTimer: number | null = null;
    let retryCount = 0;
    let retryPending = false;
    let lastLiveAttemptAt = 0;

    const matchId = selectedMatchId;
    const fixtureId = selectedFixtureId;
    const isLive = selectedIsLive;

    // För icke-LIVE-matcher: ett begränsat återförsök efter fel.
    // LIVE-matcher använder redan sitt minutintervall.
    function scheduleRetry() {
      if (cancelled || isLive || retryTimer !== null || retryCount >= 1) return;
      retryCount += 1;
      retryTimer = window.setTimeout(() => {
        retryTimer = null;
        if (document.visibilityState !== 'visible' || inFlight) {
          retryPending = true;
          return;
        }
        void refreshDetails(true);
      }, 30_000);
    }

    async function refreshDetails(
      force: boolean
    ) {
      if (
        cancelled ||
        inFlight ||
        document.visibilityState !== 'visible'
      ) {
        return;
      }

      // Flikbyte och minutintervall kan annars trigga täta LIVE-anrop.
      if (isLive && Date.now() - lastLiveAttemptAt < 30_000) return;

      const current = selectedMatchRef.current;

      if (
        !current ||
        current.id !== matchId ||
        current.apiFootballFixtureId !== fixtureId
      ) {
        return;
      }

      if (
        !force &&
        current.details
      ) {
        return;
      }

      inFlight = true;
      if (isLive) lastLiveAttemptAt = Date.now();

      if (!current.details) {
        setDetailsLoadingId(matchId);
      }

      try {
        const details =
          await fetchMatchDetails(current);

        if (cancelled) return;
        if (!details) {
          setDetailsErrorId(matchId);
          scheduleRetry();
          return;
        }
        const hasDetailData = details.events.length > 0 ||
          details.lineups.home.length > 0 ||
          details.lineups.away.length > 0 ||
          details.statistics.length > 0;

        // En match kan sakna statistik även under LIVE eller efter
        // slutsignal. Ett tomt svar är bara ett uppdateringsfel om
        // vi tidigare har fått riktiga detaljer som nu saknas.
        if (!hasDetailData && current.details?.fetchedAt != null) {
          setDetailsErrorId(matchId);
          scheduleRetry();
          return;
        }
        if (retryTimer !== null) {
          window.clearTimeout(retryTimer);
          retryTimer = null;
        }
        retryCount = 0;
        retryPending = false;
        setDetailsErrorId(null);

        setMatches((previous) =>
          previous.map((match) =>
            match.id === matchId &&
            match.apiFootballFixtureId === fixtureId
              ? (() => {
                  // Ett tillfälligt tomt detaljsvar ska inte radera
                  // redan visade händelser, laguppställningar eller statistik.
                  const previousDetails = match.details;
                  const mergedDetails: MatchDetails = {
                    ...details,
                    fetchedAt: hasDetailData
                      ? Date.now()
                      : previousDetails?.fetchedAt,
                    events: details.events.length > 0
                      ? details.events
                      : previousDetails?.events ?? details.events,
                    lineups: {
                      home: details.lineups.home.length > 0
                        ? details.lineups.home
                        : previousDetails?.lineups.home ?? [],
                      away: details.lineups.away.length > 0
                        ? details.lineups.away
                        : previousDetails?.lineups.away ?? [],
                    },
                    statistics: details.statistics.length > 0
                      ? details.statistics
                      : previousDetails?.statistics ?? [],
                  };
                  return {
                    ...match,
                    details: mergedDetails,
                    events: mergedDetails.events,
                  };
                })()
              : match
          )
        );
      } catch (error) {
        if (!cancelled) {
          setDetailsErrorId(matchId);
          scheduleRetry();
        }
        console.error(
          'Error refreshing match details:',
          error
        );
      } finally {
        inFlight = false;

        if (!cancelled) {
          setDetailsLoadingId(null);
          // Ett återförsök som väntade på ett långsamt anrop
          // ska inte fastna när fliken redan är synlig.
          if (retryPending && document.visibilityState === 'visible') {
            retryPending = false;
            retryTimer = window.setTimeout(() => {
              retryTimer = null;
              void refreshDetails(true);
            }, 1000);
          }
        }
      }
    }

    // Hämta detaljer vid öppning. När matchen avslutas görs en
    // sista uppdatering även om tidigare LIVE-detaljer finns cachade.
    // För övriga matcher återanvänds redan hämtade detaljer.
    void refreshDetails(selectedMatch?.status === 'finished');

    // Fortsätt uppdatera endast LIVE-matcher.
    const timer = isLive
      ? window.setInterval(
          () => void refreshDetails(true),
          60_000
        )
      : null;

    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      if (retryPending) {
        retryPending = false;
        void refreshDetails(true);
      } else if (isLive) {
        void refreshDetails(true);
      }
    };

    document.addEventListener(
      'visibilitychange',
      onVisibilityChange
    );

    return () => {
      cancelled = true;

      if (timer !== null) {
        window.clearInterval(timer);
      }
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
      }

      document.removeEventListener(
        'visibilitychange',
        onVisibilityChange
      );
    };
  }, [
    selectedMatchId,
    selectedFixtureId,
    selectedMatch?.status,
    selectedIsLive,
  ]);

  const liveMatches = useMemo(
    () =>
      matches.filter(
        (m) => displayStatus(m, currentTime) === 'live'
      ),
    [matches, currentTime]
  );

  const handleNavigate = (section: 'home' | 'fixtures' | 'live') => {
    window.location.hash = '#/';
    setSelectedMatchId(null);
    setNavigationRequest((previous) => ({ section, serial: previous.serial + 1 }));
  };

  if (selectedMatch) {
    return (
      <div className="flex min-h-screen flex-col">
        <Header
          onNavigate={handleNavigate}
          liveCount={liveMatches.length}
        />

        <main className="flex-1">
          {detailsLoadingId ===
            selectedMatch.id && (
            <div className="py-3 text-center text-sm text-muted-foreground">
              Loading match details...
            </div>
          )}

          <MatchPage
            detailsError={detailsErrorId === selectedMatch.id}
            match={selectedMatch}
            currentTime={currentTime}
            onBack={() =>
              setSelectedMatchId(null)
            }
          />
        </main>

        <Footer />
      </div>
    );
  }

  if (route === 'admin') {
    if (authLoading) {
      return (
        <div className="flex min-h-screen items-center justify-center">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-pitch-500/30 border-t-pitch-500" />
        </div>
      );
    }

    return (
      <div className="flex min-h-screen flex-col">
        <Header
          onNavigate={handleNavigate}
          liveCount={liveMatches.length}
        />

        <main className="flex-1">
          {session
            ? <AdminDashboard />
            : <AdminLogin />}
        </main>

        <Footer />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col">
      <Header
        onNavigate={handleNavigate}
        liveCount={liveMatches.length}
      />

      {liveMatches.length > 0 && (
        <LiveTicker
          matches={liveMatches}
          onSelect={setSelectedMatchId}
        />
      )}

      <main className="flex-1">
        <Home
          navigationRequest={navigationRequest}
          leagues={SAMPLE_LEAGUES}
          matches={matches}
          activeLeague={activeLeague}
          onLeagueChange={setActiveLeague}
          onSelectMatch={setSelectedMatchId}
          loading={loading}
          loadError={loadError}
          lastSuccessfulFetch={lastSuccessfulFetch}
          currentTime={currentTime}
          onRetry={loadMatches}
        />
      </main>

      <Footer />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppInner />
    </AuthProvider>
  );
}
