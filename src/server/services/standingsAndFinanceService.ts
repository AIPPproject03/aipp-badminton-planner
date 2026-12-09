import type Database from 'better-sqlite3';
import type {
  BwfStandingRow,
  CategoryFeeSummaryRow,
  CategoryPodium,
  ClubMedalRow,
  CourtUtilizationRow,
  EntryFeeStatusRow,
  EntryRecord,
  FinancialOverview,
  FinancialPaymentStatus,
  FinancialRecord,
  FinancialRecordType,
  GroupStandingTable,
  OperationalMatchRecord,
  PaymentStatus,
  PlayerStatRow,
  PodiumPlacement,
  RegistrationStatus,
  TournamentReportBundle,
  TournamentStandingsOverview,
} from '../../shared/types';
import { markEntryPaidSchema, upsertFinancialRecordSchema } from '../../shared/validation';
import type { DatabaseManager } from '../db/database';
import { AppService } from './appService';
import { MatchOperationsService } from './matchOperationsService';
import { DomainValidationError, TournamentDataService } from './tournamentDataService';

const FINALIZED_MATCH_STATUSES = new Set(['completed', 'walkover', 'retired', 'abandoned']);

export interface StandingsEntryInput {
  entryId: number;
  label: string;
  clubName: string;
  seedNumber: number | null;
}

export interface StandingsMatchInput {
  participantAEntryId: number | null;
  participantBEntryId: number | null;
  winnerEntryId: number | null;
  status: string;
  games: Array<{ scoreA: number; scoreB: number }>;
}

interface InternalStandingAccumulator {
  entryId: number;
  label: string;
  clubName: string;
  seedNumber: number | null;
  played: number;
  won: number;
  lost: number;
  walkovers: number;
  gamesWon: number;
  gamesLost: number;
  pointsWon: number;
  pointsLost: number;
  tieBreakNote: string;
}

/**
 * Pure BWF General Competition Regulations (GCR) Standings & Tie-Break Engine.
 *
 * Hierarchy:
 * 1. Most Match Wins (matchPoints = won)
 * 2. If exactly 2 entries are tied on Wins -> Head-to-Head result between them
 * 3. If 3+ entries are tied on Wins -> Game Difference (gamesWon - gamesLost);
 *    if exactly 2 remain tied after Game Difference -> Head-to-Head between them
 * 4. Point Difference (pointsWon - pointsLost);
 *    if exactly 2 remain tied after Point Difference -> Head-to-Head between them
 * 5. Points Won (descending)
 * 6. Seed number (ascending), then alphabetical label
 */
export function computeBwfStandings(
  entries: StandingsEntryInput[],
  matches: StandingsMatchInput[],
  qualifiersCount = 0
): BwfStandingRow[] {
  const accMap = new Map<number, InternalStandingAccumulator>();
  for (const e of entries) {
    accMap.set(e.entryId, {
      entryId: e.entryId,
      label: e.label,
      clubName: e.clubName,
      seedNumber: e.seedNumber,
      played: 0,
      won: 0,
      lost: 0,
      walkovers: 0,
      gamesWon: 0,
      gamesLost: 0,
      pointsWon: 0,
      pointsLost: 0,
      tieBreakNote: '',
    });
  }

  // Head-to-head winner map: "minId:maxId" -> winnerEntryId
  const h2hWinner = new Map<string, number>();

  const getH2HKey = (a: number, b: number): string => (a < b ? `${a}:${b}` : `${b}:${a}`);

  for (const m of matches) {
    if (!FINALIZED_MATCH_STATUSES.has(m.status)) continue;
    const idA = m.participantAEntryId;
    const idB = m.participantBEntryId;
    if (idA == null || idB == null || m.winnerEntryId == null) continue;

    const accA = accMap.get(idA);
    const accB = accMap.get(idB);
    if (!accA || !accB) continue;

    accA.played += 1;
    accB.played += 1;

    if (m.winnerEntryId === idA) {
      accA.won += 1;
      accB.lost += 1;
      h2hWinner.set(getH2HKey(idA, idB), idA);
    } else if (m.winnerEntryId === idB) {
      accB.won += 1;
      accA.lost += 1;
      h2hWinner.set(getH2HKey(idA, idB), idB);
    }

    if (m.status === 'walkover') {
      if (m.winnerEntryId === idA) {
        accB.walkovers += 1;
      } else {
        accA.walkovers += 1;
      }
      if (m.games.length === 0) {
        // Standard 2-0 game credit for walkover win when no partial games played
        if (m.winnerEntryId === idA) {
          accA.gamesWon += 2;
          accB.gamesLost += 2;
        } else {
          accB.gamesWon += 2;
          accA.gamesLost += 2;
        }
        continue;
      }
    }

    for (const g of m.games) {
      accA.pointsWon += g.scoreA;
      accA.pointsLost += g.scoreB;
      accB.pointsWon += g.scoreB;
      accB.pointsLost += g.scoreA;

      if (g.scoreA > g.scoreB) {
        accA.gamesWon += 1;
        accB.gamesLost += 1;
      } else if (g.scoreB > g.scoreA) {
        accB.gamesWon += 1;
        accA.gamesLost += 1;
      }
    }
  }

  const fallbackCompare = (a: InternalStandingAccumulator, b: InternalStandingAccumulator): number => {
    const gdA = a.gamesWon - a.gamesLost;
    const gdB = b.gamesWon - b.gamesLost;
    if (gdB !== gdA) return gdB - gdA;

    const pdA = a.pointsWon - a.pointsLost;
    const pdB = b.pointsWon - b.pointsLost;
    if (pdB !== pdA) return pdB - pdA;

    if (b.pointsWon !== a.pointsWon) return b.pointsWon - a.pointsWon;

    const seedA = a.seedNumber ?? Number.MAX_SAFE_INTEGER;
    const seedB = b.seedNumber ?? Number.MAX_SAFE_INTEGER;
    if (seedA !== seedB) return seedA - seedB;

    return a.label.localeCompare(b.label, 'id');
  };

  const resolvePair = (
    pair: [InternalStandingAccumulator, InternalStandingAccumulator],
    notePrefix: string
  ): InternalStandingAccumulator[] => {
    const [a, b] = pair;
    const directWinner = h2hWinner.get(getH2HKey(a.entryId, b.entryId));
    if (directWinner === a.entryId) {
      a.tieBreakNote = notePrefix ? `${notePrefix}+H2H` : 'H2H';
      b.tieBreakNote = notePrefix ? `${notePrefix}+H2H` : 'H2H';
      return [a, b];
    }
    if (directWinner === b.entryId) {
      a.tieBreakNote = notePrefix ? `${notePrefix}+H2H` : 'H2H';
      b.tieBreakNote = notePrefix ? `${notePrefix}+H2H` : 'H2H';
      return [b, a];
    }
    const sorted = [a, b].sort(fallbackCompare);
    const gdDiff = (sorted[0].gamesWon - sorted[0].gamesLost) !== (sorted[1].gamesWon - sorted[1].gamesLost);
    const pdDiff = (sorted[0].pointsWon - sorted[0].pointsLost) !== (sorted[1].pointsWon - sorted[1].pointsLost);
    const note = gdDiff ? 'GD' : pdDiff ? 'PD' : 'PTS';
    sorted[0].tieBreakNote = sorted[0].tieBreakNote || note;
    sorted[1].tieBreakNote = sorted[1].tieBreakNote || note;
    return sorted;
  };

  const resolveTiedGroup = (group: InternalStandingAccumulator[]): InternalStandingAccumulator[] => {
    if (group.length <= 1) return group;
    if (group.length === 2) {
      return resolvePair([group[0], group[1]], '');
    }

    // 3+ way tie: split by Game Difference first
    const byGameDiff = new Map<number, InternalStandingAccumulator[]>();
    for (const item of group) {
      const gd = item.gamesWon - item.gamesLost;
      const bucket = byGameDiff.get(gd) ?? [];
      bucket.push(item);
      byGameDiff.set(gd, bucket);
    }

    const gdKeys = Array.from(byGameDiff.keys()).sort((a, b) => b - a);
    const resolved: InternalStandingAccumulator[] = [];

    for (const gd of gdKeys) {
      const gdBucket = byGameDiff.get(gd)!;
      if (gdBucket.length === 1) {
        if (gdKeys.length > 1) gdBucket[0].tieBreakNote = 'GD';
        resolved.push(gdBucket[0]);
      } else if (gdBucket.length === 2) {
        resolved.push(...resolvePair([gdBucket[0], gdBucket[1]], gdKeys.length > 1 ? 'GD' : ''));
      } else {
        // Still 3+ tied on Game Difference -> split by Point Difference
        const byPointDiff = new Map<number, InternalStandingAccumulator[]>();
        for (const item of gdBucket) {
          const pd = item.pointsWon - item.pointsLost;
          const bucket = byPointDiff.get(pd) ?? [];
          bucket.push(item);
          byPointDiff.set(pd, bucket);
        }

        const pdKeys = Array.from(byPointDiff.keys()).sort((a, b) => b - a);
        for (const pd of pdKeys) {
          const pdBucket = byPointDiff.get(pd)!;
          if (pdBucket.length === 1) {
            pdBucket[0].tieBreakNote = 'PD';
            resolved.push(pdBucket[0]);
          } else if (pdBucket.length === 2) {
            resolved.push(...resolvePair([pdBucket[0], pdBucket[1]], 'PD'));
          } else {
            const subSorted = [...pdBucket].sort(fallbackCompare);
            for (const s of subSorted) s.tieBreakNote = 'PTS';
            resolved.push(...subSorted);
          }
        }
      }
    }

    return resolved;
  };

  // Group all entries by Wins descending
  const byWins = new Map<number, InternalStandingAccumulator[]>();
  for (const item of accMap.values()) {
    const bucket = byWins.get(item.won) ?? [];
    bucket.push(item);
    byWins.set(item.won, bucket);
  }

  const winKeys = Array.from(byWins.keys()).sort((a, b) => b - a);
  const ordered: InternalStandingAccumulator[] = [];

  for (const w of winKeys) {
    const bucket = byWins.get(w)!;
    ordered.push(...resolveTiedGroup(bucket));
  }

  return ordered.map((item, idx) => {
    const rank = idx + 1;
    return {
      rank,
      entryId: item.entryId,
      label: item.label,
      clubName: item.clubName,
      seedNumber: item.seedNumber,
      played: item.played,
      won: item.won,
      lost: item.lost,
      walkovers: item.walkovers,
      gamesWon: item.gamesWon,
      gamesLost: item.gamesLost,
      gameDiff: item.gamesWon - item.gamesLost,
      pointsWon: item.pointsWon,
      pointsLost: item.pointsLost,
      pointDiff: item.pointsWon - item.pointsLost,
      matchPoints: item.won,
      qualified: qualifiersCount > 0 && rank <= qualifiersCount,
      tieBreakNote: item.tieBreakNote,
    };
  });
}

export class StandingsAndFinanceService {
  private readonly dataService: TournamentDataService;
  private readonly matchOpsService: MatchOperationsService;
  private readonly appService: AppService;

  constructor(private readonly dbManager: DatabaseManager) {
    this.dataService = new TournamentDataService(dbManager);
    this.matchOpsService = new MatchOperationsService(dbManager);
    this.appService = new AppService(dbManager);
  }

  private get db(): Database.Database {
    return this.dbManager.getConnection();
  }

  private nowIso(): string {
    return new Date().toISOString();
  }

  private logActivity(
    level: 'info' | 'success' | 'warning' | 'error',
    category: string,
    action: string,
    details: string
  ): void {
    this.db
      .prepare(
        `INSERT INTO activity_logs (level, category, action, details, created_at)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(level, category, action, details, this.nowIso());
  }

  private ensureTournamentExists(tournamentId: number): void {
    const row = this.db
      .prepare('SELECT id FROM tournaments WHERE id = ?')
      .get(tournamentId) as { id: number } | undefined;
    if (!row) {
      throw new DomainValidationError(`Tournament #${tournamentId} not found.`);
    }
  }

  private buildEntryPlayerNames(entry: EntryRecord | undefined, fallbackLabel: string): string[] {
    if (!entry) return [fallbackLabel];
    const names = [entry.playerANameSnapshot, entry.playerBNameSnapshot].filter(
      (n) => typeof n === 'string' && n.trim().length > 0
    );
    return names.length > 0 ? names : [entry.displayName];
  }

  private makePlacement(
    rankLabel: '1' | '2' | '3' | '3-4',
    medal: 'gold' | 'silver' | 'bronze',
    entryId: number,
    entryMap: Map<number, EntryRecord>,
    fallbackName?: string | null,
    fallbackClub?: string
  ): PodiumPlacement {
    const entry = entryMap.get(entryId);
    const label = entry?.displayName ?? fallbackName ?? `Entry #${entryId}`;
    const clubName = entry?.clubNameSnapshot ?? fallbackClub ?? '';
    return {
      rankLabel,
      medal,
      entryId,
      label,
      clubName,
      playerNames: this.buildEntryPlayerNames(entry, label),
    };
  }

  private getMatchLoser(match: OperationalMatchRecord): {
    entryId: number;
    name: string | null;
    club: string;
  } | null {
    if (match.winnerEntryId == null) return null;
    if (match.participantAEntryId === match.winnerEntryId && match.participantBEntryId != null) {
      return {
        entryId: match.participantBEntryId,
        name: match.participantBName,
        club: match.participantBClub,
      };
    }
    if (match.participantBEntryId === match.winnerEntryId && match.participantAEntryId != null) {
      return {
        entryId: match.participantAEntryId,
        name: match.participantAName,
        club: match.participantAClub,
      };
    }
    return null;
  }

  private getMatchWinnerInfo(match: OperationalMatchRecord): {
    entryId: number;
    name: string | null;
    club: string;
  } | null {
    if (match.winnerEntryId == null) return null;
    if (match.participantAEntryId === match.winnerEntryId) {
      return {
        entryId: match.participantAEntryId,
        name: match.participantAName,
        club: match.participantAClub,
      };
    }
    if (match.participantBEntryId === match.winnerEntryId) {
      return {
        entryId: match.participantBEntryId,
        name: match.participantBName,
        club: match.participantBClub,
      };
    }
    return null;
  }

  // ============================================================================
  // STANDINGS, PODIUMS, CLUB MEDALS, PLAYER STATS & COURT UTILIZATION
  // ============================================================================

  public getTournamentStandings(tournamentId: number): TournamentStandingsOverview {
    this.ensureTournamentExists(tournamentId);

    const categories = this.dataService.listCategories(tournamentId);
    const entries = this.dataService.listEntries(tournamentId);
    const courts = this.matchOpsService.listCourts(tournamentId);
    const allMatches = this.matchOpsService.listTournamentMatches(tournamentId, { includeByes: false });

    const entryMap = new Map<number, EntryRecord>();
    for (const e of entries) {
      entryMap.set(e.id, e);
    }

    // Load draw_slots to preserve complete group rosters even before matches finish
    const drawSlotRows = this.db
      .prepare(
        `SELECT ds.category_id, ds.group_name, ds.entry_id, ds.seed_number
         FROM draw_slots ds
         JOIN categories c ON c.id = ds.category_id
         WHERE c.tournament_id = ? AND ds.entry_id IS NOT NULL AND ds.is_bye = 0
         ORDER BY ds.category_id ASC, ds.group_name ASC, ds.slot_number ASC`
      )
      .all(tournamentId) as Array<{
      category_id: number;
      group_name: string;
      entry_id: number;
      seed_number: number | null;
    }>;

    const slotsByCategoryGroup = new Map<string, Array<{ entryId: number; seedNumber: number | null }>>();
    for (const row of drawSlotRows) {
      const key = `${row.category_id}::${row.group_name}`;
      const list = slotsByCategoryGroup.get(key) ?? [];
      list.push({ entryId: Number(row.entry_id), seedNumber: row.seed_number != null ? Number(row.seed_number) : null });
      slotsByCategoryGroup.set(key, list);
    }

    const groupStandings: GroupStandingTable[] = [];
    const podiums: CategoryPodium[] = [];

    for (const cat of categories) {
      const catMatches = allMatches.filter((m) => m.categoryId === cat.id);
      const completedCatMatches = catMatches.filter((m) => FINALIZED_MATCH_STATUSES.has(m.status));
      const catEntries = entries.filter(
        (e) => e.categoryId === cat.id && e.registrationStatus !== 'rejected' && e.registrationStatus !== 'withdrawn'
      );

      // 1. Build Group / Round-Robin / League Standings Tables
      const isLeagueOrRR = cat.competitionFormat === 'round_robin' || cat.competitionFormat === 'league';
      const groupMatches = catMatches.filter(
        (m) => m.bracketSection === 'group' || (isLeagueOrRR && m.bracketSection !== 'third_place')
      );

      if (groupMatches.length > 0 || isLeagueOrRR || cat.competitionFormat === 'group_knockout') {
        const groupNamesSet = new Set<string>();
        for (const m of groupMatches) {
          groupNamesSet.add(m.groupName || 'MAIN');
        }
        for (const key of slotsByCategoryGroup.keys()) {
          if (key.startsWith(`${cat.id}::`)) {
            const gName = key.slice(`${cat.id}::`.length);
            if (isLeagueOrRR || gName !== 'MAIN') {
              groupNamesSet.add(gName);
            }
          }
        }
        if (groupNamesSet.size === 0 && isLeagueOrRR && catEntries.length > 0) {
          groupNamesSet.add('MAIN');
        }

        const sortedGroupNames = Array.from(groupNamesSet).sort((a, b) => a.localeCompare(b, 'id'));
        for (const gName of sortedGroupNames) {
          const gMatches = groupMatches.filter((m) => (m.groupName || 'MAIN') === gName);
          const slotEntries = slotsByCategoryGroup.get(`${cat.id}::${gName}`) ?? [];

          const groupEntryIds = new Set<number>();
          for (const s of slotEntries) groupEntryIds.add(s.entryId);
          for (const m of gMatches) {
            if (m.participantAEntryId != null) groupEntryIds.add(m.participantAEntryId);
            if (m.participantBEntryId != null) groupEntryIds.add(m.participantBEntryId);
          }
          if (groupEntryIds.size === 0 && isLeagueOrRR) {
            for (const e of catEntries) groupEntryIds.add(e.id);
          }

          if (groupEntryIds.size === 0) continue;

          const standingInputs: StandingsEntryInput[] = Array.from(groupEntryIds).map((eid) => {
            const e = entryMap.get(eid);
            return {
              entryId: eid,
              label: e?.displayName ?? `Entry #${eid}`,
              clubName: e?.clubNameSnapshot ?? '',
              seedNumber: e?.seedNumber ?? null,
            };
          });

          const qualifiersCount =
            cat.competitionFormat === 'group_knockout' ? Math.max(1, cat.qualifiersPerGroup) : 0;

          const rows = computeBwfStandings(
            standingInputs,
            gMatches.map((m) => ({
              participantAEntryId: m.participantAEntryId,
              participantBEntryId: m.participantBEntryId,
              winnerEntryId: m.winnerEntryId,
              status: m.status,
              games: m.games.map((g) => ({ scoreA: g.scoreA, scoreB: g.scoreB })),
            })),
            qualifiersCount
          );

          groupStandings.push({
            categoryId: cat.id,
            categoryCode: cat.code,
            categoryName: cat.name,
            format: cat.competitionFormat,
            groupName: gName,
            qualifiersCount,
            rows,
          });
        }
      }

      // 2. Build Category Podiums (Gold / Silver / Bronze)
      const placements: PodiumPlacement[] = [];
      let isFinalized = false;

      if (isLeagueOrRR) {
        const table = groupStandings.find((g) => g.categoryId === cat.id);
        isFinalized = catMatches.length > 0 && completedCatMatches.length === catMatches.length;
        if (table && isFinalized) {
          if (table.rows[0]) {
            placements.push(this.makePlacement('1', 'gold', table.rows[0].entryId, entryMap, table.rows[0].label, table.rows[0].clubName));
          }
          if (table.rows[1]) {
            placements.push(this.makePlacement('2', 'silver', table.rows[1].entryId, entryMap, table.rows[1].label, table.rows[1].clubName));
          }
          if (table.rows[2]) {
            placements.push(this.makePlacement('3', 'bronze', table.rows[2].entryId, entryMap, table.rows[2].label, table.rows[2].clubName));
          }
        }
      } else if (cat.competitionFormat === 'double_elimination') {
        const grandFinals = catMatches
          .filter((m) => m.bracketSection === 'grand_final')
          .sort((a, b) => b.roundNumber - a.roundNumber);
        const finalMatch = grandFinals[0] ?? null;

        if (finalMatch && FINALIZED_MATCH_STATUSES.has(finalMatch.status) && finalMatch.winnerEntryId != null) {
          isFinalized = true;
          const winner = this.getMatchWinnerInfo(finalMatch);
          const runnerUp = this.getMatchLoser(finalMatch);
          if (winner) {
            placements.push(this.makePlacement('1', 'gold', winner.entryId, entryMap, winner.name, winner.club));
          }
          if (runnerUp) {
            placements.push(this.makePlacement('2', 'silver', runnerUp.entryId, entryMap, runnerUp.name, runnerUp.club));
          }
          const losersMatches = catMatches
            .filter((m) => m.bracketSection === 'losers')
            .sort((a, b) => b.roundNumber - a.roundNumber);
          const losersFinal = losersMatches[0];
          if (losersFinal && FINALIZED_MATCH_STATUSES.has(losersFinal.status)) {
            const third = this.getMatchLoser(losersFinal);
            if (third && !placements.some((p) => p.entryId === third.entryId)) {
              placements.push(this.makePlacement('3', 'bronze', third.entryId, entryMap, third.name, third.club));
            }
          }
        }
      } else {
        // Single Elimination, Group + Knockout, or Custom knockout stage
        const knockoutMain = catMatches.filter(
          (m) => m.bracketSection === 'main' || m.bracketSection === 'winners'
        );
        const thirdPlaceMatch = catMatches.find((m) => m.bracketSection === 'third_place') ?? null;

        if (knockoutMain.length > 0) {
          const maxRound = Math.max(...knockoutMain.map((m) => m.roundNumber));
          const finalMatch =
            knockoutMain.find((m) => m.roundNumber === maxRound && m.nextMatchId == null) ??
            knockoutMain.find((m) => m.roundNumber === maxRound) ??
            null;

          if (finalMatch && FINALIZED_MATCH_STATUSES.has(finalMatch.status) && finalMatch.winnerEntryId != null) {
            const thirdReady = !thirdPlaceMatch || FINALIZED_MATCH_STATUSES.has(thirdPlaceMatch.status);
            isFinalized = thirdReady;

            const winner = this.getMatchWinnerInfo(finalMatch);
            const runnerUp = this.getMatchLoser(finalMatch);
            if (winner) {
              placements.push(this.makePlacement('1', 'gold', winner.entryId, entryMap, winner.name, winner.club));
            }
            if (runnerUp) {
              placements.push(this.makePlacement('2', 'silver', runnerUp.entryId, entryMap, runnerUp.name, runnerUp.club));
            }

            if (thirdPlaceMatch) {
              if (FINALIZED_MATCH_STATUSES.has(thirdPlaceMatch.status)) {
                const thirdWinner = this.getMatchWinnerInfo(thirdPlaceMatch);
                if (thirdWinner && !placements.some((p) => p.entryId === thirdWinner.entryId)) {
                  placements.push(
                    this.makePlacement('3', 'bronze', thirdWinner.entryId, entryMap, thirdWinner.name, thirdWinner.club)
                  );
                }
              }
            } else {
              // Standard BWF Joint 3rd Place (Semifinal losers both earn Bronze)
              const semis = knockoutMain.filter(
                (m) => m.nextMatchId === finalMatch.id || m.roundNumber === maxRound - 1
              );
              for (const sf of semis) {
                if (FINALIZED_MATCH_STATUSES.has(sf.status)) {
                  const sfLoser = this.getMatchLoser(sf);
                  if (sfLoser && !placements.some((p) => p.entryId === sfLoser.entryId)) {
                    placements.push(
                      this.makePlacement('3-4', 'bronze', sfLoser.entryId, entryMap, sfLoser.name, sfLoser.club)
                    );
                  }
                }
              }
            }
          }
        }
      }

      podiums.push({
        categoryId: cat.id,
        categoryCode: cat.code,
        categoryName: cat.name,
        eventType: cat.eventType,
        format: cat.competitionFormat,
        isFinalized,
        totalMatches: catMatches.length,
        completedMatches: completedCatMatches.length,
        placements,
      });
    }

    // 3. Club Medal Table
    const clubMap = new Map<
      string,
      {
        clubName: string;
        gold: number;
        silver: number;
        bronze: number;
        entriesCount: number;
        matchesWon: number;
        matchesPlayed: number;
      }
    >();

    const ensureClub = (rawClub: string) => {
      const clubName = rawClub.trim() || 'Independen';
      let item = clubMap.get(clubName);
      if (!item) {
        item = {
          clubName,
          gold: 0,
          silver: 0,
          bronze: 0,
          entriesCount: 0,
          matchesWon: 0,
          matchesPlayed: 0,
        };
        clubMap.set(clubName, item);
      }
      return item;
    };

    for (const e of entries) {
      if (e.registrationStatus === 'rejected' || e.registrationStatus === 'withdrawn') continue;
      ensureClub(e.clubNameSnapshot).entriesCount += 1;
    }

    for (const p of podiums) {
      for (const pl of p.placements) {
        const club = ensureClub(pl.clubName);
        if (pl.medal === 'gold') club.gold += 1;
        else if (pl.medal === 'silver') club.silver += 1;
        else if (pl.medal === 'bronze') club.bronze += 1;
      }
    }

    for (const m of allMatches) {
      if (!FINALIZED_MATCH_STATUSES.has(m.status) || m.winnerEntryId == null) continue;
      if (m.participantAEntryId != null) {
        const cA = ensureClub(m.participantAClub);
        cA.matchesPlayed += 1;
        if (m.winnerEntryId === m.participantAEntryId) cA.matchesWon += 1;
      }
      if (m.participantBEntryId != null) {
        const cB = ensureClub(m.participantBClub);
        cB.matchesPlayed += 1;
        if (m.winnerEntryId === m.participantBEntryId) cB.matchesWon += 1;
      }
    }

    const clubMedals: ClubMedalRow[] = Array.from(clubMap.values())
      .sort((a, b) => {
        if (b.gold !== a.gold) return b.gold - a.gold;
        if (b.silver !== a.silver) return b.silver - a.silver;
        if (b.bronze !== a.bronze) return b.bronze - a.bronze;
        if (b.matchesWon !== a.matchesWon) return b.matchesWon - a.matchesWon;
        return a.clubName.localeCompare(b.clubName, 'id');
      })
      .map((c, idx) => ({
        rank: idx + 1,
        clubName: c.clubName,
        gold: c.gold,
        silver: c.silver,
        bronze: c.bronze,
        totalMedals: c.gold + c.silver + c.bronze,
        entriesCount: c.entriesCount,
        matchesWon: c.matchesWon,
        matchesPlayed: c.matchesPlayed,
      }));

    // 4. Individual Player Performance Statistics
    const playerStatMap = new Map<
      string,
      {
        playerId: number | null;
        playerName: string;
        clubName: string;
        categories: Set<string>;
        matchesPlayed: number;
        matchesWon: number;
        matchesLost: number;
        gamesWon: number;
        gamesLost: number;
        pointsWon: number;
        pointsLost: number;
        durationSum: number;
        durationCount: number;
      }
    >();

    const recordSidePlayerStats = (
      entryId: number | null,
      fallbackName: string | null,
      fallbackClub: string,
      categoryCode: string,
      isWinner: boolean,
      gamesWon: number,
      gamesLost: number,
      pointsWon: number,
      pointsLost: number,
      durationMinutes: number | null
    ) => {
      if (entryId == null) return;
      const entry = entryMap.get(entryId);
      const playersOnSide: Array<{ id: number | null; name: string; club: string }> = [];

      if (entry) {
        if (entry.playerAId != null || entry.playerANameSnapshot) {
          playersOnSide.push({
            id: entry.playerAId,
            name: entry.playerANameSnapshot || entry.displayName,
            club: entry.clubNameSnapshot || fallbackClub,
          });
        }
        if (entry.playerBId != null || entry.playerBNameSnapshot) {
          playersOnSide.push({
            id: entry.playerBId,
            name: entry.playerBNameSnapshot,
            club: entry.clubNameSnapshot || fallbackClub,
          });
        }
      }
      if (playersOnSide.length === 0 && fallbackName) {
        playersOnSide.push({ id: null, name: fallbackName, club: fallbackClub });
      }

      for (const p of playersOnSide) {
        const key = p.id != null ? `id:${p.id}` : `name:${p.name.toLowerCase()}`;
        let acc = playerStatMap.get(key);
        if (!acc) {
          acc = {
            playerId: p.id,
            playerName: p.name,
            clubName: p.club || 'Independen',
            categories: new Set<string>(),
            matchesPlayed: 0,
            matchesWon: 0,
            matchesLost: 0,
            gamesWon: 0,
            gamesLost: 0,
            pointsWon: 0,
            pointsLost: 0,
            durationSum: 0,
            durationCount: 0,
          };
          playerStatMap.set(key, acc);
        }
        acc.categories.add(categoryCode);
        acc.matchesPlayed += 1;
        if (isWinner) acc.matchesWon += 1;
        else acc.matchesLost += 1;
        acc.gamesWon += gamesWon;
        acc.gamesLost += gamesLost;
        acc.pointsWon += pointsWon;
        acc.pointsLost += pointsLost;
        if (durationMinutes != null && durationMinutes > 0) {
          acc.durationSum += durationMinutes;
          acc.durationCount += 1;
        }
      }
    };

    for (const m of allMatches) {
      if (!FINALIZED_MATCH_STATUSES.has(m.status) || m.winnerEntryId == null) continue;
      let gamesA = 0;
      let gamesB = 0;
      let ptsA = 0;
      let ptsB = 0;
      for (const g of m.games) {
        ptsA += g.scoreA;
        ptsB += g.scoreB;
        if (g.scoreA > g.scoreB) gamesA += 1;
        else if (g.scoreB > g.scoreA) gamesB += 1;
      }

      recordSidePlayerStats(
        m.participantAEntryId,
        m.participantAName,
        m.participantAClub,
        m.categoryCode,
        m.winnerEntryId === m.participantAEntryId,
        gamesA,
        gamesB,
        ptsA,
        ptsB,
        m.actualDurationMinutes
      );
      recordSidePlayerStats(
        m.participantBEntryId,
        m.participantBName,
        m.participantBClub,
        m.categoryCode,
        m.winnerEntryId === m.participantBEntryId,
        gamesB,
        gamesA,
        ptsB,
        ptsA,
        m.actualDurationMinutes
      );
    }

    const playerStats: PlayerStatRow[] = Array.from(playerStatMap.values())
      .map((p) => ({
        playerId: p.playerId,
        playerName: p.playerName,
        clubName: p.clubName,
        categories: Array.from(p.categories).sort(),
        matchesPlayed: p.matchesPlayed,
        matchesWon: p.matchesWon,
        matchesLost: p.matchesLost,
        winRatePct: p.matchesPlayed > 0 ? Math.round((p.matchesWon / p.matchesPlayed) * 100) : 0,
        gamesWon: p.gamesWon,
        gamesLost: p.gamesLost,
        pointsWon: p.pointsWon,
        pointsLost: p.pointsLost,
        pointDiff: p.pointsWon - p.pointsLost,
        avgMatchDurationMinutes:
          p.durationCount > 0 ? Math.round(p.durationSum / p.durationCount) : null,
      }))
      .sort((a, b) => {
        if (b.matchesWon !== a.matchesWon) return b.matchesWon - a.matchesWon;
        if (b.winRatePct !== a.winRatePct) return b.winRatePct - a.winRatePct;
        if (b.pointDiff !== a.pointDiff) return b.pointDiff - a.pointDiff;
        return a.playerName.localeCompare(b.playerName, 'id');
      });

    // 5. Court Utilization Analytics
    const courtUtilization: CourtUtilizationRow[] = courts.map((court) => {
      const assigned = allMatches.filter((m) => m.courtId === court.id);
      const completed = assigned.filter((m) => FINALIZED_MATCH_STATUSES.has(m.status));
      const inProg = assigned.filter(
        (m) => m.status === 'in_progress' || m.status === 'on_court' || m.status === 'called'
      );
      const sched = assigned.filter((m) => m.status === 'scheduled' || m.status === 'postponed');

      let totalDuration = 0;
      let durCount = 0;
      let totalShuttles = 0;
      for (const m of assigned) {
        totalShuttles += m.shuttlesUsed || 0;
        if (m.actualDurationMinutes != null && m.actualDurationMinutes > 0) {
          totalDuration += m.actualDurationMinutes;
          durCount += 1;
        }
      }

      return {
        courtId: court.id,
        courtNumber: court.courtNumber,
        courtName: court.name,
        totalAssigned: assigned.length,
        completedMatches: completed.length,
        inProgressMatches: inProg.length,
        scheduledMatches: sched.length,
        totalDurationMinutes: totalDuration,
        avgDurationMinutes: durCount > 0 ? Math.round(totalDuration / durCount) : null,
        totalShuttlesUsed: totalShuttles,
      };
    });

    const totalShuttlesUsed = allMatches.reduce((acc, m) => acc + (m.shuttlesUsed || 0), 0);
    const durations = allMatches
      .map((m) => m.actualDurationMinutes)
      .filter((d): d is number => d != null && d > 0);
    const avgMatchDurationMinutes =
      durations.length > 0 ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : null;

    return {
      tournamentId,
      generatedAt: this.nowIso(),
      summary: {
        totalCategories: categories.length,
        finalizedCategories: podiums.filter((p) => p.isFinalized).length,
        totalMatches: allMatches.length,
        completedMatches: allMatches.filter((m) => FINALIZED_MATCH_STATUSES.has(m.status)).length,
        totalShuttlesUsed,
        avgMatchDurationMinutes,
      },
      podiums,
      groupStandings,
      clubMedals,
      playerStats,
      courtUtilization,
    };
  }

  // ============================================================================
  // FINANCIAL MANAGEMENT MODULE
  // ============================================================================

  private mapFinancialRecordRow(row: Record<string, unknown>): FinancialRecord {
    return {
      id: Number(row.id),
      tournamentId: Number(row.tournament_id),
      recordType: String(row.record_type) as FinancialRecordType,
      categoryLabel: String(row.category_label),
      description: String(row.description),
      amount: Number(row.amount),
      paymentMethod: String(row.payment_method ?? 'transfer'),
      paymentStatus: String(row.payment_status) as FinancialPaymentStatus,
      referenceEntryId: row.reference_entry_id != null ? Number(row.reference_entry_id) : null,
      referenceEntryLabel: String(row.reference_entry_label ?? ''),
      recordedDate: String(row.recorded_date),
      createdAt: String(row.created_at),
    };
  }

  public getFinancialOverview(tournamentId: number): FinancialOverview {
    this.ensureTournamentExists(tournamentId);

    const recordRows = this.db
      .prepare(
        `SELECT
           fr.*,
           COALESCE(e.display_name, '') AS reference_entry_label
         FROM financial_records fr
         LEFT JOIN entries e ON e.id = fr.reference_entry_id
         WHERE fr.tournament_id = ?
         ORDER BY fr.recorded_date DESC, fr.id DESC`
      )
      .all(tournamentId) as Array<Record<string, unknown>>;

    const records = recordRows.map((r) => this.mapFinancialRecordRow(r));

    const linkedRecordByEntry = new Map<number, number>();
    for (const r of records) {
      if (r.referenceEntryId != null && r.paymentStatus !== 'cancelled' && !linkedRecordByEntry.has(r.referenceEntryId)) {
        linkedRecordByEntry.set(r.referenceEntryId, r.id);
      }
    }

    const categories = this.dataService.listCategories(tournamentId);
    const entries = this.dataService.listEntries(tournamentId);

    const catById = new Map(categories.map((c) => [c.id, c]));

    const entryFees: EntryFeeStatusRow[] = entries
      .filter((e) => e.registrationStatus !== 'rejected' && e.registrationStatus !== 'withdrawn')
      .map((e) => {
        const cat = catById.get(e.categoryId);
        return {
          entryId: e.id,
          categoryId: e.categoryId,
          categoryCode: e.categoryCode,
          categoryName: e.categoryName,
          entryLabel: e.displayName,
          clubName: e.clubNameSnapshot,
          feeAmount: cat?.entryFee ?? 0,
          paymentStatus: e.paymentStatus as PaymentStatus,
          registrationStatus: e.registrationStatus as RegistrationStatus,
          linkedRecordId: linkedRecordByEntry.get(e.id) ?? null,
        };
      });

    const categoryFeeSummary: CategoryFeeSummaryRow[] = categories.map((cat) => {
      const catEntryFees = entryFees.filter((ef) => ef.categoryId === cat.id);
      const paidEntries = catEntryFees.filter((ef) => ef.paymentStatus === 'paid').length;
      const waivedEntries = catEntryFees.filter((ef) => ef.paymentStatus === 'waived').length;
      const unpaidEntries = catEntryFees.length - paidEntries - waivedEntries;
      const billableCount = catEntryFees.length - waivedEntries;
      const expectedAmount = billableCount * cat.entryFee;
      const collectedAmount = paidEntries * cat.entryFee;
      const outstandingAmount = Math.max(0, expectedAmount - collectedAmount);

      return {
        categoryId: cat.id,
        categoryCode: cat.code,
        categoryName: cat.name,
        feePerEntry: cat.entryFee,
        totalEntries: catEntryFees.length,
        paidEntries,
        unpaidEntries,
        waivedEntries,
        expectedAmount,
        collectedAmount,
        outstandingAmount,
      };
    });

    let registrationCollected = 0;
    let sponsorshipIncome = 0;
    let otherIncome = 0;
    let totalExpense = 0;
    let pendingReceivables = 0;
    let pendingPayables = 0;

    for (const r of records) {
      if (r.paymentStatus === 'cancelled') continue;
      if (r.recordType === 'expense') {
        if (r.paymentStatus === 'paid') totalExpense += r.amount;
        else if (r.paymentStatus === 'pending') pendingPayables += r.amount;
      } else {
        if (r.paymentStatus === 'paid') {
          if (r.recordType === 'registration_fee') registrationCollected += r.amount;
          else if (r.recordType === 'sponsorship') sponsorshipIncome += r.amount;
          else otherIncome += r.amount;
        } else if (r.paymentStatus === 'pending') {
          pendingReceivables += r.amount;
        }
      }
    }

    const totalIncome = registrationCollected + sponsorshipIncome + otherIncome;
    const netBalance = totalIncome - totalExpense;
    const registrationExpected = categoryFeeSummary.reduce((sum, c) => sum + c.expectedAmount, 0);
    const registrationOutstanding = categoryFeeSummary.reduce((sum, c) => sum + c.outstandingAmount, 0);

    return {
      tournamentId,
      currency: 'IDR',
      summary: {
        totalIncome,
        registrationCollected,
        sponsorshipIncome,
        otherIncome,
        totalExpense,
        netBalance,
        pendingReceivables,
        pendingPayables,
        registrationExpected,
        registrationOutstanding,
      },
      records,
      categoryFeeSummary,
      entryFees,
    };
  }

  public createFinancialRecord(rawPayload: unknown): FinancialRecord {
    const input = upsertFinancialRecordSchema.parse(rawPayload);
    this.ensureTournamentExists(input.tournamentId);

    if (input.referenceEntryId != null) {
      const entryRow = this.db
        .prepare('SELECT id, tournament_id FROM entries WHERE id = ?')
        .get(input.referenceEntryId) as { id: number; tournament_id: number } | undefined;
      if (!entryRow || entryRow.tournament_id !== input.tournamentId) {
        throw new DomainValidationError('Referenced participant entry does not belong to this tournament.');
      }
    }

    const res = this.db
      .prepare(
        `INSERT INTO financial_records (
           tournament_id, record_type, category_label, description, amount,
           payment_method, payment_status, reference_entry_id, recorded_date, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.tournamentId,
        input.recordType,
        input.categoryLabel,
        input.description,
        input.amount,
        input.paymentMethod,
        input.paymentStatus,
        input.referenceEntryId ?? null,
        input.recordedDate,
        this.nowIso()
      );

    const newId = Number(res.lastInsertRowid);
    this.logActivity(
      'success',
      'finance',
      'Transaksi keuangan dicatat',
      `[${input.recordType}] ${input.categoryLabel}: ${input.description} (${input.amount})`
    );

    const row = this.db
      .prepare(
        `SELECT fr.*, COALESCE(e.display_name, '') AS reference_entry_label
         FROM financial_records fr
         LEFT JOIN entries e ON e.id = fr.reference_entry_id
         WHERE fr.id = ?`
      )
      .get(newId) as Record<string, unknown>;

    return this.mapFinancialRecordRow(row);
  }

  public updateFinancialRecord(id: number, rawPayload: unknown): FinancialRecord {
    const input = upsertFinancialRecordSchema.parse(rawPayload);
    const existing = this.db
      .prepare('SELECT id, tournament_id FROM financial_records WHERE id = ?')
      .get(id) as { id: number; tournament_id: number } | undefined;
    if (!existing) {
      throw new DomainValidationError(`Financial record #${id} not found.`);
    }

    if (input.referenceEntryId != null) {
      const entryRow = this.db
        .prepare('SELECT id, tournament_id FROM entries WHERE id = ?')
        .get(input.referenceEntryId) as { id: number; tournament_id: number } | undefined;
      if (!entryRow || entryRow.tournament_id !== input.tournamentId) {
        throw new DomainValidationError('Referenced participant entry does not belong to this tournament.');
      }
    }

    this.db
      .prepare(
        `UPDATE financial_records
         SET record_type = ?, category_label = ?, description = ?, amount = ?,
             payment_method = ?, payment_status = ?, reference_entry_id = ?, recorded_date = ?
         WHERE id = ?`
      )
      .run(
        input.recordType,
        input.categoryLabel,
        input.description,
        input.amount,
        input.paymentMethod,
        input.paymentStatus,
        input.referenceEntryId ?? null,
        input.recordedDate,
        id
      );

    this.logActivity(
      'info',
      'finance',
      'Transaksi keuangan diperbarui',
      `ID #${id} — ${input.categoryLabel}: ${input.description} (${input.amount})`
    );

    const row = this.db
      .prepare(
        `SELECT fr.*, COALESCE(e.display_name, '') AS reference_entry_label
         FROM financial_records fr
         LEFT JOIN entries e ON e.id = fr.reference_entry_id
         WHERE fr.id = ?`
      )
      .get(id) as Record<string, unknown>;

    return this.mapFinancialRecordRow(row);
  }

  public deleteFinancialRecord(id: number): { deletedId: number } {
    const existing = this.db
      .prepare('SELECT id, description FROM financial_records WHERE id = ?')
      .get(id) as { id: number; description: string } | undefined;
    if (!existing) {
      throw new DomainValidationError(`Financial record #${id} not found.`);
    }

    this.db.prepare('DELETE FROM financial_records WHERE id = ?').run(id);
    this.logActivity('warning', 'finance', 'Transaksi keuangan dihapus', `ID #${id} — ${existing.description}`);
    return { deletedId: id };
  }

  public markEntryPaid(entryId: number, rawPayload: unknown): FinancialOverview {
    const input = markEntryPaidSchema.parse(rawPayload);

    const entryRow = this.db
      .prepare(
        `SELECT
           e.id, e.tournament_id, e.category_id, e.display_name, e.club_name_snapshot,
           c.code AS category_code, c.name AS category_name, c.entry_fee
         FROM entries e
         JOIN categories c ON c.id = e.category_id
         WHERE e.id = ?`
      )
      .get(entryId) as
      | {
          id: number;
          tournament_id: number;
          category_id: number;
          display_name: string;
          club_name_snapshot: string;
          category_code: string;
          category_name: string;
          entry_fee: number;
        }
      | undefined;

    if (!entryRow) {
      throw new DomainValidationError(`Entry #${entryId} not found.`);
    }

    const amount = input.amount != null ? input.amount : Number(entryRow.entry_fee ?? 0);
    const now = this.nowIso();

    const tx = this.db.transaction(() => {
      this.db
        .prepare(`UPDATE entries SET payment_status = 'paid', updated_at = ? WHERE id = ?`)
        .run(now, entryId);

      const existingRecord = this.db
        .prepare(
          `SELECT id FROM financial_records
           WHERE reference_entry_id = ? AND payment_status != 'cancelled'
           ORDER BY id DESC LIMIT 1`
        )
        .get(entryId) as { id: number } | undefined;

      const description =
        input.notes && input.notes.trim().length > 0
          ? `Biaya Pendaftaran ${entryRow.category_code} — ${entryRow.display_name} (${input.notes.trim()})`
          : `Biaya Pendaftaran ${entryRow.category_code} — ${entryRow.display_name}`;

      if (existingRecord) {
        this.db
          .prepare(
            `UPDATE financial_records
             SET amount = ?, payment_method = ?, payment_status = 'paid',
                 recorded_date = ?, description = ?
             WHERE id = ?`
          )
          .run(amount, input.paymentMethod, input.recordedDate, description, existingRecord.id);
      } else {
        this.db
          .prepare(
            `INSERT INTO financial_records (
               tournament_id, record_type, category_label, description, amount,
               payment_method, payment_status, reference_entry_id, recorded_date, created_at
             ) VALUES (?, 'registration_fee', ?, ?, ?, ?, 'paid', ?, ?, ?)`
          )
          .run(
            entryRow.tournament_id,
            `Registrasi ${entryRow.category_code}`,
            description,
            amount,
            input.paymentMethod,
            entryId,
            input.recordedDate,
            now
          );
      }

      this.logActivity(
        'success',
        'finance',
        'Pembayaran peserta dicatat lunas',
        `${entryRow.display_name} (${entryRow.category_code}) — ${amount}`
      );
    });

    tx();
    return this.getFinancialOverview(entryRow.tournament_id);
  }

  // ============================================================================
  // UNIFIED OFFICIAL REPORT BUNDLE
  // ============================================================================

  public getTournamentReportBundle(tournamentId: number): TournamentReportBundle {
    const tournament = this.dataService.getTournament(tournamentId);
    if (!tournament) {
      throw new DomainValidationError(`Tournament #${tournamentId} not found.`);
    }

    const settings = this.appService.getSettings();
    const categories = this.dataService.listCategories(tournamentId);
    const entries = this.dataService.listEntries(tournamentId);
    const courts = this.matchOpsService.listCourts(tournamentId);
    const matches = this.matchOpsService.listTournamentMatches(tournamentId, { includeByes: false });
    const standings = this.getTournamentStandings(tournamentId);
    const finance = this.getFinancialOverview(tournamentId);

    return {
      generatedAt: this.nowIso(),
      organizationName: settings.organizationName,
      tournament,
      categories,
      entries,
      courts,
      matches,
      standings,
      finance,
    };
  }
}
