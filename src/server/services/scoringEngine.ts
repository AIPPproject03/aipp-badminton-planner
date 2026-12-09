import type { MatchGameScore, MatchOutcomeType } from '../../shared/types';

export interface BadmintonScoringRules {
  bestOf: number;
  pointsToWin: number;
  maxPoints: number;
}

export interface EvaluatedGameResult {
  valid: boolean;
  isComplete: boolean;
  winnerSlot: 'A' | 'B' | null;
  error?: string;
}

export interface EvaluatedMatchScore {
  valid: boolean;
  error?: string;
  games: MatchGameScore[];
  winnerSlot: 'A' | 'B' | null;
  gamesWonA: number;
  gamesWonB: number;
  pointsA: number;
  pointsB: number;
  scoreSummary: string;
}

/**
 * Validates a single badminton rally-point game score according to official BWF rules.
 * - Normal game win: winner reaches `pointsToWin` (default 21) with >= 2-point lead and loser <= pointsToWin - 2.
 * - Deuce extension: when both reach >= pointsToWin - 1, winner must win by exactly 2 up to `maxPoints` (default 30).
 * - Cap win: at `maxPoints` (e.g., 30), `30-29` or `30-28` wins immediately.
 */
export function evaluateBadmintonGame(
  scoreA: number,
  scoreB: number,
  rules: Pick<BadmintonScoringRules, 'pointsToWin' | 'maxPoints'>,
  allowIncomplete = false
): EvaluatedGameResult {
  if (!Number.isInteger(scoreA) || !Number.isInteger(scoreB) || scoreA < 0 || scoreB < 0) {
    return { valid: false, isComplete: false, winnerSlot: null, error: 'Scores must be non-negative integers.' };
  }

  const { pointsToWin, maxPoints } = rules;
  const high = Math.max(scoreA, scoreB);
  const low = Math.min(scoreA, scoreB);
  const diff = high - low;

  if (high > maxPoints) {
    return {
      valid: false,
      isComplete: false,
      winnerSlot: null,
      error: `Score ${scoreA}-${scoreB} exceeds maximum points cap (${maxPoints}).`,
    };
  }

  // Still in progress (not yet reached pointsToWin)
  if (high < pointsToWin) {
    if (allowIncomplete) {
      return { valid: true, isComplete: false, winnerSlot: null };
    }
    return {
      valid: false,
      isComplete: false,
      winnerSlot: null,
      error: `Game score ${scoreA}-${scoreB} is incomplete (minimum winning score is ${pointsToWin}).`,
    };
  }

  // Reached maxPoints cap (e.g., 30-29 or 30-28)
  if (high === maxPoints) {
    if (low === maxPoints) {
      return {
        valid: false,
        isComplete: false,
        winnerSlot: null,
        error: `Score cannot be tied at maximum cap (${maxPoints}-${maxPoints}).`,
      };
    }
    if (maxPoints > pointsToWin && diff > 2) {
      return {
        valid: false,
        isComplete: false,
        winnerSlot: null,
        error: `Invalid cap score ${scoreA}-${scoreB}; game would have finished earlier.`,
      };
    }
    if (maxPoints === pointsToWin && diff < 1) {
      return { valid: false, isComplete: false, winnerSlot: null, error: 'Invalid tied score.' };
    }
    return {
      valid: true,
      isComplete: true,
      winnerSlot: scoreA > scoreB ? 'A' : 'B',
    };
  }

  // Standard win at exact pointsToWin (e.g., 21-0 .. 21-19)
  if (high === pointsToWin) {
    if (diff >= 2) {
      return { valid: true, isComplete: true, winnerSlot: scoreA > scoreB ? 'A' : 'B' };
    }
    if (allowIncomplete) {
      return { valid: true, isComplete: false, winnerSlot: null };
    }
    return {
      valid: false,
      isComplete: false,
      winnerSlot: null,
      error: `Deuce score ${scoreA}-${scoreB} requires a 2-point lead (or reaching ${maxPoints}).`,
    };
  }

  // Extended deuce game (pointsToWin < high < maxPoints, e.g., 22-20 .. 29-27)
  if (diff === 2) {
    return { valid: true, isComplete: true, winnerSlot: scoreA > scoreB ? 'A' : 'B' };
  }
  if (diff < 2 && allowIncomplete) {
    return { valid: true, isComplete: false, winnerSlot: null };
  }
  return {
    valid: false,
    isComplete: false,
    winnerSlot: null,
    error: `Invalid extended game score ${scoreA}-${scoreB}; must win by exactly 2 points in deuce.`,
  };
}

export function formatScoreSummary(
  games: MatchGameScore[],
  outcomeType: MatchOutcomeType
): string {
  const nonEmpty = games.filter((g) => g.scoreA > 0 || g.scoreB > 0);
  const gameStr = nonEmpty.map((g) => `${g.scoreA}-${g.scoreB}`).join(', ');

  if (outcomeType === 'walkover') {
    return gameStr ? `${gameStr} W/O` : 'W/O';
  }
  if (outcomeType === 'retired') {
    return gameStr ? `${gameStr} Ret.` : 'Ret.';
  }
  if (outcomeType === 'abandoned') {
    return gameStr ? `${gameStr} ABD` : 'ABD';
  }
  return gameStr;
}

/**
 * Evaluates a full match's games and outcome according to BWF Best-of-N rules.
 */
export function evaluateMatchScore(
  rawGames: Array<{ gameNumber: number; scoreA: number; scoreB: number }>,
  rules: BadmintonScoringRules,
  options: {
    outcomeType: MatchOutcomeType;
    winnerSlot?: 'A' | 'B' | null;
    finalize: boolean;
  }
): EvaluatedMatchScore {
  const sorted = [...rawGames]
    .sort((a, b) => a.gameNumber - b.gameNumber)
    .filter((g) => g.scoreA > 0 || g.scoreB > 0);

  if (sorted.length > rules.bestOf) {
    return {
      valid: false,
      error: `Too many games provided (${sorted.length}) for Best-of-${rules.bestOf}.`,
      games: [],
      winnerSlot: null,
      gamesWonA: 0,
      gamesWonB: 0,
      pointsA: 0,
      pointsB: 0,
      scoreSummary: '',
    };
  }

  const gamesToWin = Math.ceil(rules.bestOf / 2);

  // Walkover: no game scores required, explicit winnerSlot required when finalizing
  if (options.outcomeType === 'walkover') {
    if (options.finalize && !options.winnerSlot) {
      return {
        valid: false,
        error: 'Walkover requires selecting the winning side (A or B).',
        games: [],
        winnerSlot: null,
        gamesWonA: 0,
        gamesWonB: 0,
        pointsA: 0,
        pointsB: 0,
        scoreSummary: '',
      };
    }
    const normalized: MatchGameScore[] = sorted.map((g, idx) => ({
      gameNumber: idx + 1,
      scoreA: g.scoreA,
      scoreB: g.scoreB,
      winnerSlot: null,
    }));
    return {
      valid: true,
      games: normalized,
      winnerSlot: options.winnerSlot ?? null,
      gamesWonA: options.winnerSlot === 'A' ? gamesToWin : 0,
      gamesWonB: options.winnerSlot === 'B' ? gamesToWin : 0,
      pointsA: normalized.reduce((s, g) => s + g.scoreA, 0),
      pointsB: normalized.reduce((s, g) => s + g.scoreB, 0),
      scoreSummary: formatScoreSummary(normalized, 'walkover'),
    };
  }

  // Retired or Abandoned: allow incomplete final game scores; retired requires explicit winnerSlot
  if (options.outcomeType === 'retired' || options.outcomeType === 'abandoned') {
    if (options.outcomeType === 'retired' && options.finalize && !options.winnerSlot) {
      return {
        valid: false,
        error: 'Retired match requires selecting the winning side (A or B).',
        games: [],
        winnerSlot: null,
        gamesWonA: 0,
        gamesWonB: 0,
        pointsA: 0,
        pointsB: 0,
        scoreSummary: '',
      };
    }

    const normalized: MatchGameScore[] = [];
    let gamesWonA = 0;
    let gamesWonB = 0;
    let pointsA = 0;
    let pointsB = 0;

    for (let i = 0; i < sorted.length; i += 1) {
      const g = sorted[i];
      const isLast = i === sorted.length - 1;
      const evalGame = evaluateBadmintonGame(g.scoreA, g.scoreB, rules, isLast || !options.finalize);
      if (!evalGame.valid) {
        return {
          valid: false,
          error: `Game ${i + 1}: ${evalGame.error}`,
          games: [],
          winnerSlot: null,
          gamesWonA: 0,
          gamesWonB: 0,
          pointsA: 0,
          pointsB: 0,
          scoreSummary: '',
        };
      }
      if (evalGame.winnerSlot === 'A') gamesWonA += 1;
      if (evalGame.winnerSlot === 'B') gamesWonB += 1;
      pointsA += g.scoreA;
      pointsB += g.scoreB;
      normalized.push({
        gameNumber: i + 1,
        scoreA: g.scoreA,
        scoreB: g.scoreB,
        winnerSlot: evalGame.winnerSlot,
      });
    }

    return {
      valid: true,
      games: normalized,
      winnerSlot: options.outcomeType === 'retired' ? (options.winnerSlot ?? null) : null,
      gamesWonA,
      gamesWonB,
      pointsA,
      pointsB,
      scoreSummary: formatScoreSummary(normalized, options.outcomeType),
    };
  }

  // Normal match scoring
  const normalized: MatchGameScore[] = [];
  let gamesWonA = 0;
  let gamesWonB = 0;
  let pointsA = 0;
  let pointsB = 0;

  for (let i = 0; i < sorted.length; i += 1) {
    if (gamesWonA >= gamesToWin || gamesWonB >= gamesToWin) {
      return {
        valid: false,
        error: `Game ${i + 1} is invalid because the match was already decided after Game ${i}.`,
        games: [],
        winnerSlot: null,
        gamesWonA: 0,
        gamesWonB: 0,
        pointsA: 0,
        pointsB: 0,
        scoreSummary: '',
      };
    }

    const g = sorted[i];
    const isLast = i === sorted.length - 1;
    const allowIncomplete = !options.finalize && isLast;
    const evalGame = evaluateBadmintonGame(g.scoreA, g.scoreB, rules, allowIncomplete);
    if (!evalGame.valid) {
      return {
        valid: false,
        error: `Game ${i + 1}: ${evalGame.error}`,
        games: [],
        winnerSlot: null,
        gamesWonA: 0,
        gamesWonB: 0,
        pointsA: 0,
        pointsB: 0,
        scoreSummary: '',
      };
    }

    if (evalGame.winnerSlot === 'A') gamesWonA += 1;
    if (evalGame.winnerSlot === 'B') gamesWonB += 1;
    pointsA += g.scoreA;
    pointsB += g.scoreB;
    normalized.push({
      gameNumber: i + 1,
      scoreA: g.scoreA,
      scoreB: g.scoreB,
      winnerSlot: evalGame.winnerSlot,
    });
  }

  const decidedWinner: 'A' | 'B' | null =
    gamesWonA >= gamesToWin ? 'A' : gamesWonB >= gamesToWin ? 'B' : null;

  if (options.finalize && !decidedWinner) {
    return {
      valid: false,
      error: `Match is not decided yet: a participant must win ${gamesToWin} game(s) in Best-of-${rules.bestOf}.`,
      games: normalized,
      winnerSlot: null,
      gamesWonA,
      gamesWonB,
      pointsA,
      pointsB,
      scoreSummary: formatScoreSummary(normalized, 'normal'),
    };
  }

  return {
    valid: true,
    games: normalized,
    winnerSlot: decidedWinner,
    gamesWonA,
    gamesWonB,
    pointsA,
    pointsB,
    scoreSummary: formatScoreSummary(normalized, 'normal'),
  };
}
