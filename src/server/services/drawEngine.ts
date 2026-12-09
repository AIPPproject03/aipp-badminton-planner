import type {
  BracketSection,
  CompetitionFormat,
  MatchStatus,
  SeedingRule,
} from '../../shared/types';

export interface DrawParticipantInput {
  entryId: number;
  displayName: string;
  clubName: string;
  seedNumber: number | null;
}

export interface PlannedDrawSlot {
  groupName: string;
  slotNumber: number;
  entryId: number | null;
  isBye: boolean;
  seedNumber: number | null;
}

export interface PlannedMatch {
  key: string;
  matchNumber: number;
  roundNumber: number;
  roundLabel: string;
  bracketSection: BracketSection;
  groupName: string | null;
  matchOrder: number;
  participantAEntryId: number | null;
  participantBEntryId: number | null;
  winnerEntryId: number | null;
  nextMatchKey: string | null;
  nextMatchSlot: 'A' | 'B' | null;
  loserNextMatchKey: string | null;
  loserNextMatchSlot: 'A' | 'B' | null;
  isBye: boolean;
  status: MatchStatus;
  scoreSummary: string | null;
  notes: string;
}

export interface GeneratedDrawPlan {
  format: CompetitionFormat;
  seedingRule: SeedingRule;
  drawSize: number;
  participantCount: number;
  seedCount: number;
  byeCount: number;
  groupCount: number;
  qualifiersPerGroup: number;
  thirdPlacePlayoff: boolean;
  slots: PlannedDrawSlot[];
  matches: PlannedMatch[];
}

export interface GenerateDrawPlanOptions {
  format: CompetitionFormat;
  seedingRule: SeedingRule;
  groupCount: number;
  qualifiersPerGroup: number;
  thirdPlacePlayoff: boolean;
  randomSeed?: number;
}

/** Deterministic PRNG (Mulberry32) for reproducible tests and draws */
export function createPrng(seed?: number): () => number {
  let state = (seed ?? (Date.now() ^ Math.floor(Math.random() * 0xffffffff))) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffleWithRng<T>(items: T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function nextPowerOfTwo(n: number): number {
  if (n <= 2) return 2;
  let size = 2;
  while (size < n) {
    size *= 2;
  }
  return size;
}

/**
 * Recursive mirror tournament bracket ordering for size S = 2^k.
 * Returns an array of length S where slot i (0-indexed) corresponds to rank `order[i]` (1-indexed).
 * Guarantees:
 * - Rank 1 (Seed 1) at slot 1 (index 0)
 * - Rank 2 (Seed 2) at slot S (index S - 1)
 * - Top 4 seeds in distinct quarters, top 8 in distinct eighths
 * - For any N in (S/2, S], ranks (N+1 .. S) are Byes placed opposite top seeds first,
 *   mathematically guaranteeing zero Bye-vs-Bye matchups in Round 1.
 */
export function getStandardBracketSeedOrder(drawSize: number): number[] {
  if (drawSize <= 2) return [1, 2];
  let order = [1, 2];
  while (order.length < drawSize) {
    const nextSize = order.length * 2;
    const expanded: number[] = [];
    for (let i = 0; i < order.length; i += 1) {
      const rank = order[i];
      const complement = nextSize + 1 - rank;
      if (i % 2 === 0) {
        expanded.push(rank, complement);
      } else {
        expanded.push(complement, rank);
      }
    }
    order = expanded;
  }
  return order;
}

export function getKnockoutRoundLabel(
  roundNumber: number,
  totalRounds: number,
  prefix = ''
): string {
  const remainingFromFinal = totalRounds - roundNumber;
  let base: string;
  if (remainingFromFinal === 0) base = 'F';
  else if (remainingFromFinal === 1) base = 'SF';
  else if (remainingFromFinal === 2) base = 'QF';
  else base = `R${2 ** (remainingFromFinal + 1)}`;
  return prefix ? `${prefix}-${base}` : base;
}

function normalizeClub(club: string): string {
  return club.trim().toLowerCase();
}

/**
 * Places participants into ordered bracket slots (1..drawSize) honoring BWF seeding,
 * Bye distribution opposite top seeds, and club separation for unseeded entries.
 */
export function assignBracketSlots(
  participants: DrawParticipantInput[],
  drawSize: number,
  seedingRule: SeedingRule,
  rng: () => number
): PlannedDrawSlot[] {
  const rankOrder = getStandardBracketSeedOrder(drawSize);
  const participantCount = participants.length;
  const maxSeeds = Math.min(drawSize / 2, participantCount);

  const slots: PlannedDrawSlot[] = rankOrder.map((rank, index) => ({
    groupName: 'MAIN',
    slotNumber: index + 1,
    entryId: null,
    isBye: rank > participantCount,
    seedNumber: null,
  }));

  if (seedingRule === 'random') {
    const shuffled = shuffleWithRng(participants, rng);
    let pIdx = 0;
    for (let i = 0; i < slots.length; i += 1) {
      if (!slots[i].isBye) {
        const p = shuffled[pIdx++];
        slots[i].entryId = p.entryId;
        slots[i].seedNumber = p.seedNumber;
      }
    }
    return slots;
  }

  // Separate seeded vs unseeded
  const seeded = participants
    .filter((p) => p.seedNumber !== null)
    .sort((a, b) => (a.seedNumber ?? 999) - (b.seedNumber ?? 999));

  const effectiveSeeds = seeded.slice(0, maxSeeds);
  const overflowSeeded = seeded.slice(maxSeeds);
  const unseededPool = [
    ...overflowSeeded,
    ...participants.filter((p) => p.seedNumber === null),
  ];

  // Place seeds at canonical ranks 1..effectiveSeeds.length
  const placedSlotIndices = new Set<number>();
  for (let sIdx = 0; sIdx < effectiveSeeds.length; sIdx += 1) {
    const targetRank = sIdx + 1;
    const slotIdx = rankOrder.indexOf(targetRank);
    if (slotIdx >= 0 && !slots[slotIdx].isBye) {
      slots[slotIdx].entryId = effectiveSeeds[sIdx].entryId;
      slots[slotIdx].seedNumber = effectiveSeeds[sIdx].seedNumber;
      placedSlotIndices.add(slotIdx);
    }
  }

  // Remaining non-bye slot indices
  const openIndices: number[] = [];
  for (let i = 0; i < slots.length; i += 1) {
    if (!slots[i].isBye && !placedSlotIndices.has(i)) {
      openIndices.push(i);
    }
  }

  if (seedingRule === 'manual') {
    // Preserve registration order cleanly
    for (let i = 0; i < openIndices.length; i += 1) {
      const p = unseededPool[i];
      if (!p) break;
      const slotIdx = openIndices[i];
      slots[slotIdx].entryId = p.entryId;
      slots[slotIdx].seedNumber = p.seedNumber;
    }
    return slots;
  }

  // Standard rule: shuffle unseeded entries, then place with club-separation heuristic
  const shuffledUnseeded = shuffleWithRng(unseededPool, rng);
  const clubByEntryId = new Map<number, string>();
  for (const p of participants) {
    clubByEntryId.set(p.entryId, normalizeClub(p.clubName));
  }

  const remainingSlots = [...openIndices];
  const halfPoint = drawSize / 2;

  for (const p of shuffledUnseeded) {
    const pClub = normalizeClub(p.clubName);
    let bestPosInRemaining = 0;
    let bestScore = Number.POSITIVE_INFINITY;

    for (let k = 0; k < remainingSlots.length; k += 1) {
      const candidateSlotIdx = remainingSlots[k];
      const opponentSlotIdx =
        candidateSlotIdx % 2 === 0 ? candidateSlotIdx + 1 : candidateSlotIdx - 1;
      const opponentEntryId = slots[opponentSlotIdx]?.entryId;
      const opponentClub = opponentEntryId ? clubByEntryId.get(opponentEntryId) ?? '' : '';

      // Heavy penalty if Round-1 opponent shares the same club
      let penalty = 0;
      if (pClub && opponentClub && pClub === opponentClub) {
        penalty += 100;
      }

      // Mild penalty for same-club concentration in the same bracket half
      if (pClub) {
        const halfStart = candidateSlotIdx < halfPoint ? 0 : halfPoint;
        const halfEnd = halfStart + halfPoint;
        let sameClubInHalf = 0;
        for (let s = halfStart; s < halfEnd; s += 1) {
          const eid = slots[s].entryId;
          if (eid && clubByEntryId.get(eid) === pClub) {
            sameClubInHalf += 1;
          }
        }
        penalty += sameClubInHalf * 5;
      }

      // Small random tie-breaker so placement remains fair
      penalty += rng();

      if (penalty < bestScore) {
        bestScore = penalty;
        bestPosInRemaining = k;
      }
    }

    const chosenSlotIdx = remainingSlots.splice(bestPosInRemaining, 1)[0];
    slots[chosenSlotIdx].entryId = p.entryId;
    slots[chosenSlotIdx].seedNumber = p.seedNumber;
  }

  return slots;
}

/**
 * Generates Single Elimination (or Custom Knockout) matches from ordered slots,
 * automatically advancing Round 1 Byes into Round 2.
 */
export function buildSingleEliminationMatchesFromSlots(
  slots: PlannedDrawSlot[],
  options: {
    thirdPlacePlayoff: boolean;
    bracketSection?: BracketSection;
    startingMatchNumber?: number;
    keyPrefix?: string;
    round1Notes?: string[];
  }
): PlannedMatch[] {
  const drawSize = slots.length;
  const totalRounds = Math.max(1, Math.round(Math.log2(drawSize)));
  const section: BracketSection = options.bracketSection ?? 'main';
  const keyPrefix = options.keyPrefix ?? 'M';
  let nextMatchNum = options.startingMatchNumber ?? 1;

  const matches: PlannedMatch[] = [];
  const keyMap = new Map<string, PlannedMatch>();

  for (let round = 1; round <= totalRounds; round += 1) {
    const matchCount = drawSize / 2 ** round;
    const roundLabel = getKnockoutRoundLabel(round, totalRounds);
    for (let order = 1; order <= matchCount; order += 1) {
      const key = `${keyPrefix}-R${round}-${order}`;
      const nextRound = round + 1;
      const nextMatchOrder = Math.ceil(order / 2);
      const hasNext = nextRound <= totalRounds;
      const nextMatchSlot: 'A' | 'B' | null = hasNext
        ? order % 2 === 1
          ? 'A'
          : 'B'
        : null;

      const match: PlannedMatch = {
        key,
        matchNumber: nextMatchNum++,
        roundNumber: round,
        roundLabel,
        bracketSection: section,
        groupName: null,
        matchOrder: order,
        participantAEntryId: null,
        participantBEntryId: null,
        winnerEntryId: null,
        nextMatchKey: hasNext ? `${keyPrefix}-R${nextRound}-${nextMatchOrder}` : null,
        nextMatchSlot,
        loserNextMatchKey: null,
        loserNextMatchSlot: null,
        isBye: false,
        status: 'scheduled',
        scoreSummary: null,
        notes: round === 1 && options.round1Notes?.[order - 1] ? options.round1Notes[order - 1] : '',
      };

      if (round === 1) {
        const slotA = slots[(order - 1) * 2];
        const slotB = slots[(order - 1) * 2 + 1];
        match.participantAEntryId = slotA?.entryId ?? null;
        match.participantBEntryId = slotB?.entryId ?? null;

        const aIsBye = Boolean(slotA?.isBye);
        const bIsBye = Boolean(slotB?.isBye);
        if (aIsBye !== bIsBye) {
          match.isBye = true;
          match.status = 'completed';
          match.winnerEntryId = aIsBye ? match.participantBEntryId : match.participantAEntryId;
          match.scoreSummary = 'BYE';
        } else if (aIsBye && bIsBye) {
          match.isBye = true;
          match.status = 'completed';
          match.scoreSummary = 'BYE';
        }
      }

      matches.push(match);
      keyMap.set(key, match);
    }
  }

  // Propagate Round 1 Bye winners directly into Round 2
  for (const m of matches) {
    if (m.roundNumber === 1 && m.isBye && m.winnerEntryId && m.nextMatchKey && m.nextMatchSlot) {
      const target = keyMap.get(m.nextMatchKey);
      if (target) {
        if (m.nextMatchSlot === 'A') {
          target.participantAEntryId = m.winnerEntryId;
        } else {
          target.participantBEntryId = m.winnerEntryId;
        }
      }
    }
  }

  // Optional Third-Place Playoff wired from Semifinal losers
  if (options.thirdPlacePlayoff && totalRounds >= 2) {
    const sfRound = totalRounds - 1;
    const sf1 = keyMap.get(`${keyPrefix}-R${sfRound}-1`);
    const sf2 = keyMap.get(`${keyPrefix}-R${sfRound}-2`);
    if (sf1 && sf2) {
      const thirdKey = `${keyPrefix}-3P`;
      const thirdMatch: PlannedMatch = {
        key: thirdKey,
        matchNumber: nextMatchNum++,
        roundNumber: totalRounds,
        roundLabel: '3P',
        bracketSection: 'third_place',
        groupName: null,
        matchOrder: 2,
        participantAEntryId: null,
        participantBEntryId: null,
        winnerEntryId: null,
        nextMatchKey: null,
        nextMatchSlot: null,
        loserNextMatchKey: null,
        loserNextMatchSlot: null,
        isBye: false,
        status: 'scheduled',
        scoreSummary: null,
        notes: 'Third-Place Playoff',
      };
      sf1.loserNextMatchKey = thirdKey;
      sf1.loserNextMatchSlot = 'A';
      sf2.loserNextMatchKey = thirdKey;
      sf2.loserNextMatchSlot = 'B';
      matches.push(thirdMatch);
    }
  }

  return matches;
}

/**
 * Generates Double Elimination bracket (Winners Bracket + Losers Bracket + Grand Final)
 * with crossover drop-down routing to avoid immediate rematches.
 */
export function buildDoubleEliminationMatchesFromSlots(
  slots: PlannedDrawSlot[]
): PlannedMatch[] {
  const drawSize = slots.length;
  if (drawSize <= 2) {
    // 2-participant special case: direct Final
    return buildSingleEliminationMatchesFromSlots(slots, {
      thirdPlacePlayoff: false,
      bracketSection: 'grand_final',
      keyPrefix: 'GF',
    });
  }

  const totalWinnersRounds = Math.round(Math.log2(drawSize));
  const totalLosersRounds = 2 * (totalWinnersRounds - 1);
  let nextMatchNum = 1;

  const matches: PlannedMatch[] = [];
  const keyMap = new Map<string, PlannedMatch>();

  // 1. Winners Bracket
  for (let round = 1; round <= totalWinnersRounds; round += 1) {
    const matchCount = drawSize / 2 ** round;
    const roundLabel = getKnockoutRoundLabel(round, totalWinnersRounds, 'W');
    for (let order = 1; order <= matchCount; order += 1) {
      const key = `W-R${round}-${order}`;
      const isWinnersFinal = round === totalWinnersRounds;
      const nextMatchKey = isWinnersFinal
        ? 'GF-1'
        : `W-R${round + 1}-${Math.ceil(order / 2)}`;
      const nextMatchSlot: 'A' | 'B' = isWinnersFinal ? 'A' : order % 2 === 1 ? 'A' : 'B';

      const match: PlannedMatch = {
        key,
        matchNumber: nextMatchNum++,
        roundNumber: round,
        roundLabel,
        bracketSection: 'winners',
        groupName: null,
        matchOrder: order,
        participantAEntryId: null,
        participantBEntryId: null,
        winnerEntryId: null,
        nextMatchKey,
        nextMatchSlot,
        loserNextMatchKey: null,
        loserNextMatchSlot: null,
        isBye: false,
        status: 'scheduled',
        scoreSummary: null,
        notes: '',
      };

      if (round === 1) {
        const slotA = slots[(order - 1) * 2];
        const slotB = slots[(order - 1) * 2 + 1];
        match.participantAEntryId = slotA?.entryId ?? null;
        match.participantBEntryId = slotB?.entryId ?? null;

        const aIsBye = Boolean(slotA?.isBye);
        const bIsBye = Boolean(slotB?.isBye);
        if (aIsBye !== bIsBye) {
          match.isBye = true;
          match.status = 'completed';
          match.winnerEntryId = aIsBye ? match.participantBEntryId : match.participantAEntryId;
          match.scoreSummary = 'BYE';
        }
      }

      matches.push(match);
      keyMap.set(key, match);
    }
  }

  // 2. Losers Bracket
  for (let lRound = 1; lRound <= totalLosersRounds; lRound += 1) {
    // Match count halves every 2 rounds: for S=8 -> L1:2, L2:2, L3:1, L4:1
    const matchCount = drawSize / 2 ** (Math.floor((lRound - 1) / 2) + 2);
    const isLosersFinal = lRound === totalLosersRounds;
    const roundLabel = isLosersFinal ? 'L-F' : `L-R${lRound}`;

    for (let order = 1; order <= matchCount; order += 1) {
      const key = `L-R${lRound}-${order}`;
      let nextMatchKey: string | null = null;
      let nextMatchSlot: 'A' | 'B' | null = null;

      if (isLosersFinal) {
        nextMatchKey = 'GF-1';
        nextMatchSlot = 'B';
      } else if (lRound % 2 === 1) {
        // Odd losers round feeds directly into same-index match of next (even/drop-down) round slot B
        nextMatchKey = `L-R${lRound + 1}-${order}`;
        nextMatchSlot = 'B';
      } else {
        // Even losers round consolidates pairs into next (odd) round
        nextMatchKey = `L-R${lRound + 1}-${Math.ceil(order / 2)}`;
        nextMatchSlot = order % 2 === 1 ? 'A' : 'B';
      }

      const match: PlannedMatch = {
        key,
        matchNumber: nextMatchNum++,
        roundNumber: lRound,
        roundLabel,
        bracketSection: 'losers',
        groupName: null,
        matchOrder: order,
        participantAEntryId: null,
        participantBEntryId: null,
        winnerEntryId: null,
        nextMatchKey,
        nextMatchSlot,
        loserNextMatchKey: null,
        loserNextMatchSlot: null,
        isBye: false,
        status: 'scheduled',
        scoreSummary: null,
        notes: '',
      };
      matches.push(match);
      keyMap.set(key, match);
    }
  }

  // 3. Wire Winners Losers -> Losers Bracket
  // W-R1 losers go into L-R1 pairs
  const wR1Count = drawSize / 2;
  for (let order = 1; order <= wR1Count; order += 1) {
    const wMatch = keyMap.get(`W-R1-${order}`);
    if (!wMatch) continue;
    wMatch.loserNextMatchKey = `L-R1-${Math.ceil(order / 2)}`;
    wMatch.loserNextMatchSlot = order % 2 === 1 ? 'A' : 'B';
  }

  // W-R(k) for k >= 2 losers drop into even losers round lRound = 2*(k-1), reversed order to prevent rematches
  for (let wRound = 2; wRound <= totalWinnersRounds; wRound += 1) {
    const wCount = drawSize / 2 ** wRound;
    const targetLRound = 2 * (wRound - 1);
    for (let order = 1; order <= wCount; order += 1) {
      const wMatch = keyMap.get(`W-R${wRound}-${order}`);
      if (!wMatch) continue;
      const reversedOrder = wCount - order + 1;
      wMatch.loserNextMatchKey = `L-R${targetLRound}-${reversedOrder}`;
      wMatch.loserNextMatchSlot = 'A';
    }
  }

  // 4. Grand Final
  const grandFinal: PlannedMatch = {
    key: 'GF-1',
    matchNumber: nextMatchNum++,
    roundNumber: 1,
    roundLabel: 'GF',
    bracketSection: 'grand_final',
    groupName: null,
    matchOrder: 1,
    participantAEntryId: null,
    participantBEntryId: null,
    winnerEntryId: null,
    nextMatchKey: null,
    nextMatchSlot: null,
    loserNextMatchKey: null,
    loserNextMatchSlot: null,
    isBye: false,
    status: 'scheduled',
    scoreSummary: null,
    notes: 'Grand Final (Winners Champion vs Losers Champion)',
  };
  matches.push(grandFinal);
  keyMap.set('GF-1', grandFinal);

  // Propagate W-R1 Bye winners into W-R2
  for (let order = 1; order <= wR1Count; order += 1) {
    const wMatch = keyMap.get(`W-R1-${order}`);
    if (wMatch?.isBye && wMatch.winnerEntryId && wMatch.nextMatchKey && wMatch.nextMatchSlot) {
      const target = keyMap.get(wMatch.nextMatchKey);
      if (target) {
        if (wMatch.nextMatchSlot === 'A') target.participantAEntryId = wMatch.winnerEntryId;
        else target.participantBEntryId = wMatch.winnerEntryId;
      }
    }
  }

  // Mark L-R1 matches where BOTH feeding W-R1 matches were Byes
  const lR1Count = drawSize / 4;
  for (let order = 1; order <= lR1Count; order += 1) {
    const feederA = keyMap.get(`W-R1-${order * 2 - 1}`);
    const feederB = keyMap.get(`W-R1-${order * 2}`);
    const lMatch = keyMap.get(`L-R1-${order}`);
    if (lMatch && feederA?.isBye && feederB?.isBye) {
      lMatch.isBye = true;
      lMatch.status = 'completed';
      lMatch.scoreSummary = 'BYE';
    }
  }

  return matches;
}

/**
 * Generates balanced Round Robin matches using the Circle Method (Berger Tables).
 * Every pair meets exactly once; no participant plays twice in the same round.
 */
export function buildRoundRobinMatchesForGroup(
  groupParticipants: DrawParticipantInput[],
  options: {
    groupName: string | null;
    bracketSection: BracketSection;
    startingMatchNumber: number;
    keyPrefix: string;
  }
): PlannedMatch[] {
  const n = groupParticipants.length;
  if (n < 2) return [];

  const list: Array<DrawParticipantInput | null> = [...groupParticipants];
  if (list.length % 2 === 1) {
    list.push(null); // Rotating bye sentinel
  }

  const m = list.length;
  const rounds = m - 1;
  const half = m / 2;
  const matches: PlannedMatch[] = [];
  let matchNum = options.startingMatchNumber;

  const rotating = list.slice(1);
  const fixed = list[0];

  for (let r = 1; r <= rounds; r += 1) {
    const roundParticipants = [fixed, ...rotating];
    let matchOrder = 1;
    for (let i = 0; i < half; i += 1) {
      const a = roundParticipants[i];
      const b = roundParticipants[m - 1 - i];
      if (!a || !b) continue;

      const labelPrefix = options.groupName ? `${options.groupName} · R${r}` : `R${r}`;
      matches.push({
        key: `${options.keyPrefix}-R${r}-${matchOrder}`,
        matchNumber: matchNum++,
        roundNumber: r,
        roundLabel: labelPrefix,
        bracketSection: options.bracketSection,
        groupName: options.groupName,
        matchOrder,
        participantAEntryId: a.entryId,
        participantBEntryId: b.entryId,
        winnerEntryId: null,
        nextMatchKey: null,
        nextMatchSlot: null,
        loserNextMatchKey: null,
        loserNextMatchSlot: null,
        isBye: false,
        status: 'scheduled',
        scoreSummary: null,
        notes: '',
      });
      matchOrder += 1;
    }

    // Rotate clockwise: move last element to front of rotating
    const last = rotating.pop()!;
    rotating.unshift(last);
  }

  return matches;
}

/**
 * Distributes participants across groups using BWF snake seeding + club avoidance.
 */
export function assignParticipantsToGroups(
  participants: DrawParticipantInput[],
  groupCount: number,
  seedingRule: SeedingRule,
  rng: () => number
): { groupNames: string[]; groups: Map<string, DrawParticipantInput[]>; slots: PlannedDrawSlot[] } {
  const groupNames = Array.from({ length: groupCount }, (_, i) => {
    const letter = String.fromCharCode(65 + (i % 26));
    const suffix = i >= 26 ? String(Math.floor(i / 26)) : '';
    return `Group ${letter}${suffix}`;
  });

  const groups = new Map<string, DrawParticipantInput[]>();
  for (const name of groupNames) {
    groups.set(name, []);
  }

  let ordered: DrawParticipantInput[];
  if (seedingRule === 'random') {
    ordered = shuffleWithRng(participants, rng);
  } else if (seedingRule === 'manual') {
    ordered = [...participants];
  } else {
    const seeded = participants
      .filter((p) => p.seedNumber !== null)
      .sort((a, b) => (a.seedNumber ?? 999) - (b.seedNumber ?? 999));
    const unseeded = shuffleWithRng(
      participants.filter((p) => p.seedNumber === null),
      rng
    );
    ordered = [...seeded, ...unseeded];
  }

  // Snake seeding for seeded/manual, club-avoidance for unseeded under standard rule
  const seededCount =
    seedingRule === 'standard'
      ? participants.filter((p) => p.seedNumber !== null).length
      : ordered.length;

  for (let i = 0; i < seededCount; i += 1) {
    const p = ordered[i];
    const row = Math.floor(i / groupCount);
    const col = row % 2 === 0 ? i % groupCount : groupCount - 1 - (i % groupCount);
    groups.get(groupNames[col])!.push(p);
  }

  for (let i = seededCount; i < ordered.length; i += 1) {
    const p = ordered[i];
    const pClub = normalizeClub(p.clubName);
    let bestGroup = groupNames[0];
    let bestScore = Number.POSITIVE_INFINITY;

    for (const gName of groupNames) {
      const members = groups.get(gName)!;
      const sameClubCount = pClub
        ? members.filter((m) => normalizeClub(m.clubName) === pClub).length
        : 0;
      // Strongly prefer smaller groups first to guarantee balanced group sizes, then fewer same-club clashes
      const score = members.length * 1000 + sameClubCount * 50 + rng();
      if (score < bestScore) {
        bestScore = score;
        bestGroup = gName;
      }
    }
    groups.get(bestGroup)!.push(p);
  }

  const slots: PlannedDrawSlot[] = [];
  for (const gName of groupNames) {
    const members = groups.get(gName)!;
    members.forEach((p, idx) => {
      slots.push({
        groupName: gName,
        slotNumber: idx + 1,
        entryId: p.entryId,
        isBye: false,
        seedNumber: p.seedNumber,
      });
    });
  }

  return { groupNames, groups, slots };
}

export interface GroupQualifierSeed {
  groupIndex: number;
  groupName: string;
  rank: number; // 1-indexed (1 = group winner, 2 = runner-up, etc.)
  label: string;
}

export interface GroupCrossoverMatchup {
  slotA: GroupQualifierSeed | null;
  slotB: GroupQualifierSeed | null;
  note: string;
}

/**
 * Computes crossover Knockout Round 1 matchups for Group Stage qualifiers.
 * Guarantees group winners occupy top bracket seeds and runners-up are placed
 * in the opposite bracket half from their own group winner (e.g. 1A vs 2B, 1B vs 2A).
 */
export function buildGroupCrossoverMatchups(
  groupNames: string[],
  qualifiersPerGroup: number
): GroupCrossoverMatchup[] {
  const groupCount = groupNames.length;
  const shortCodes = groupNames.map((g) => g.replace(/^Group\s+/i, ''));
  const totalQualifiers = groupCount * qualifiersPerGroup;
  const drawSize = nextPowerOfTwo(Math.max(2, totalQualifiers));
  const matchCount = drawSize / 2;
  const bracketOrder = getStandardBracketSeedOrder(drawSize);

  // Map each seed number (1..drawSize) to its bracket slot index and half (0 = top, 1 = bottom)
  const seedToSlot = new Map<number, number>();
  bracketOrder.forEach((seed, slotIdx) => {
    seedToSlot.set(seed, slotIdx);
  });

  const seedAssignment = new Map<number, GroupQualifierSeed>();
  const groupWinnerHalf = new Map<number, number>();

  // Rank 1 (group winners) take seeds 1..groupCount
  for (let g = 0; g < groupCount; g += 1) {
    const seed = g + 1;
    const slotIdx = seedToSlot.get(seed) ?? 0;
    const half = slotIdx < drawSize / 2 ? 0 : 1;
    groupWinnerHalf.set(g, half);
    seedAssignment.set(seed, {
      groupIndex: g,
      groupName: groupNames[g],
      rank: 1,
      label: `1${shortCodes[g]}`,
    });
  }

  // Subsequent ranks (runners-up, 3rd place, etc.) are placed in the opposite half
  // from their group winner and never paired against their own group in Round 1
  for (let rank = 2; rank <= qualifiersPerGroup; rank += 1) {
    const seedStart = (rank - 1) * groupCount + 1;
    const availableSeeds = Array.from({ length: groupCount }, (_, idx) => seedStart + idx);

    for (let g = 0; g < groupCount; g += 1) {
      const winnerHalf = groupWinnerHalf.get(g) ?? 0;
      const desiredHalf = rank % 2 === 0 ? 1 - winnerHalf : winnerHalf;

      let chosenIdx = availableSeeds.findIndex((candidateSeed) => {
        const slotIdx = seedToSlot.get(candidateSeed) ?? 0;
        const half = slotIdx < drawSize / 2 ? 0 : 1;
        const pairSlotIdx = slotIdx % 2 === 0 ? slotIdx + 1 : slotIdx - 1;
        const oppSeed = bracketOrder[pairSlotIdx];
        const opp = seedAssignment.get(oppSeed);
        return half === desiredHalf && opp?.groupIndex !== g;
      });

      if (chosenIdx === -1) {
        chosenIdx = availableSeeds.findIndex((candidateSeed) => {
          const slotIdx = seedToSlot.get(candidateSeed) ?? 0;
          const pairSlotIdx = slotIdx % 2 === 0 ? slotIdx + 1 : slotIdx - 1;
          const oppSeed = bracketOrder[pairSlotIdx];
          const opp = seedAssignment.get(oppSeed);
          return opp?.groupIndex !== g;
        });
      }
      if (chosenIdx === -1) chosenIdx = 0;

      const [assignedSeed] = availableSeeds.splice(chosenIdx, 1);
      seedAssignment.set(assignedSeed, {
        groupIndex: g,
        groupName: groupNames[g],
        rank,
        label: `${rank}${shortCodes[g]}`,
      });
    }
  }

  const matchups: GroupCrossoverMatchup[] = [];
  for (let m = 0; m < matchCount; m += 1) {
    const seedA = bracketOrder[m * 2];
    const seedB = bracketOrder[m * 2 + 1];
    // List the higher seed (lower seed number) first for clean standard bracket reading (e.g., 1B vs 2A)
    const firstSeed = seedA <= seedB ? seedA : seedB;
    const secondSeed = seedA <= seedB ? seedB : seedA;
    const slotA = seedAssignment.get(firstSeed) ?? null;
    const slotB = seedAssignment.get(secondSeed) ?? null;
    matchups.push({
      slotA,
      slotB,
      note: `${slotA?.label ?? 'BYE'} vs ${slotB?.label ?? 'BYE'}`,
    });
  }
  return matchups;
}

/**
 * Generates crossover labels for Group -> Knockout Round 1 (e.g., 1A vs 2B, 1B vs 2A).
 */
export function buildGroupCrossoverLabels(
  groupNames: string[],
  qualifiersPerGroup: number
): string[] {
  return buildGroupCrossoverMatchups(groupNames, qualifiersPerGroup).map((m) => m.note);
}

/**
 * Master entry point: generates a complete, validated competition draw plan.
 */
export function generateDrawPlan(
  participants: DrawParticipantInput[],
  options: GenerateDrawPlanOptions
): GeneratedDrawPlan {
  if (participants.length < 2) {
    throw new Error('At least 2 confirmed participants are required to generate a draw.');
  }

  const rng = createPrng(options.randomSeed);
  const seedCount = participants.filter((p) => p.seedNumber !== null).length;

  if (options.format === 'round_robin' || options.format === 'league') {
    const ordered =
      options.seedingRule === 'random'
        ? shuffleWithRng(participants, rng)
        : options.seedingRule === 'standard'
          ? [
              ...participants
                .filter((p) => p.seedNumber !== null)
                .sort((a, b) => (a.seedNumber ?? 999) - (b.seedNumber ?? 999)),
              ...shuffleWithRng(
                participants.filter((p) => p.seedNumber === null),
                rng
              ),
            ]
          : [...participants];

    const slots: PlannedDrawSlot[] = ordered.map((p, idx) => ({
      groupName: 'ALL',
      slotNumber: idx + 1,
      entryId: p.entryId,
      isBye: false,
      seedNumber: p.seedNumber,
    }));

    const matches = buildRoundRobinMatchesForGroup(ordered, {
      groupName: null,
      bracketSection: 'group',
      startingMatchNumber: 1,
      keyPrefix: 'RR',
    });

    return {
      format: options.format,
      seedingRule: options.seedingRule,
      drawSize: participants.length,
      participantCount: participants.length,
      seedCount,
      byeCount: 0,
      groupCount: 1,
      qualifiersPerGroup: 1,
      thirdPlacePlayoff: false,
      slots,
      matches,
    };
  }

  if (options.format === 'group_knockout') {
    const requestedGroups = Math.max(1, options.groupCount);
    if (participants.length < requestedGroups * 2) {
      throw new Error(
        `Group Stage requires at least ${requestedGroups * 2} participants for ${requestedGroups} groups (minimum 2 per group).`
      );
    }

    const { groupNames, groups, slots } = assignParticipantsToGroups(
      participants,
      requestedGroups,
      options.seedingRule,
      rng
    );

    const matches: PlannedMatch[] = [];
    let nextMatchNumber = 1;
    for (let gIdx = 0; gIdx < groupNames.length; gIdx += 1) {
      const gName = groupNames[gIdx];
      const groupMembers = groups.get(gName)!;
      const gMatches = buildRoundRobinMatchesForGroup(groupMembers, {
        groupName: gName,
        bracketSection: 'group',
        startingMatchNumber: nextMatchNumber,
        keyPrefix: `G${gIdx + 1}`,
      });
      nextMatchNumber += gMatches.length;
      matches.push(...gMatches);
    }

    const qualifiersPerGroup = Math.max(
      1,
      Math.min(options.qualifiersPerGroup, Math.floor(participants.length / requestedGroups))
    );
    const totalQualifiers = requestedGroups * qualifiersPerGroup;
    const koDrawSize = nextPowerOfTwo(Math.max(2, totalQualifiers));
    const koSlots: PlannedDrawSlot[] = Array.from({ length: koDrawSize }, (_, idx) => ({
      groupName: 'KNOCKOUT',
      slotNumber: idx + 1,
      entryId: null,
      isBye: false,
      seedNumber: null,
    }));

    const crossoverNotes = buildGroupCrossoverLabels(groupNames, qualifiersPerGroup);
    const koMatches = buildSingleEliminationMatchesFromSlots(koSlots, {
      thirdPlacePlayoff: options.thirdPlacePlayoff,
      bracketSection: 'knockout',
      startingMatchNumber: nextMatchNumber,
      keyPrefix: 'KO',
      round1Notes: crossoverNotes,
    });
    matches.push(...koMatches);

    return {
      format: 'group_knockout',
      seedingRule: options.seedingRule,
      drawSize: koDrawSize,
      participantCount: participants.length,
      seedCount,
      byeCount: Math.max(0, koDrawSize - totalQualifiers),
      groupCount: requestedGroups,
      qualifiersPerGroup,
      thirdPlacePlayoff: options.thirdPlacePlayoff,
      slots,
      matches,
    };
  }

  // Single Elimination, Double Elimination, or Custom
  const drawSize = nextPowerOfTwo(participants.length);
  const byeCount = drawSize - participants.length;
  const slots = assignBracketSlots(participants, drawSize, options.seedingRule, rng);

  const matches =
    options.format === 'double_elimination'
      ? buildDoubleEliminationMatchesFromSlots(slots)
      : buildSingleEliminationMatchesFromSlots(slots, {
          thirdPlacePlayoff: options.thirdPlacePlayoff,
          bracketSection: 'main',
          keyPrefix: 'SE',
        });

  return {
    format: options.format,
    seedingRule: options.seedingRule,
    drawSize,
    participantCount: participants.length,
    seedCount,
    byeCount,
    groupCount: 1,
    qualifiersPerGroup: 1,
    thirdPlacePlayoff:
      options.format === 'double_elimination' ? false : options.thirdPlacePlayoff,
    slots,
    matches,
  };
}
