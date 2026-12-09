import type Database from 'better-sqlite3';
import type {
  BracketSection,
  CategoryDrawOverview,
  CategoryDrawRecord,
  CategoryRecord,
  CompetitionFormat,
  DrawMatchRecord,
  DrawSlotRecord,
  DrawStatus,
  EventType,
  GenderRestriction,
  GroupStandingRow,
  MatchStatus,
  SeedingRule,
  TournamentDrawSummaryItem,
} from '../../shared/types';
import { generateDrawSchema, swapDrawSlotsSchema } from '../../shared/validation';
import type { DatabaseManager } from '../db/database';
import {
  buildDoubleEliminationMatchesFromSlots,
  buildGroupCrossoverLabels,
  buildGroupCrossoverMatchups,
  buildRoundRobinMatchesForGroup,
  buildSingleEliminationMatchesFromSlots,
  generateDrawPlan,
  nextPowerOfTwo,
  type DrawParticipantInput,
  type PlannedDrawSlot,
  type PlannedMatch,
} from './drawEngine';
import { DomainValidationError } from './tournamentDataService';

export class DrawService {
  constructor(private readonly dbManager: DatabaseManager) { }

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
        'INSERT INTO activity_logs (level, category, action, details, is_read) VALUES (?, ?, ?, ?, 0)'
      )
      .run(level, category, action, details);
  }

  private getCategoryOrThrow(categoryId: number): CategoryRecord {
    const row = this.db
      .prepare(
        `
        SELECT
          c.*,
          (SELECT COUNT(*) FROM entries e WHERE e.category_id = c.id) AS entry_count,
          (SELECT COUNT(*) FROM entries e WHERE e.category_id = c.id AND e.registration_status = 'confirmed') AS confirmed_entry_count
        FROM categories c
        WHERE c.id = ?
        `
      )
      .get(categoryId) as Record<string, unknown> | undefined;

    if (!row) {
      throw new DomainValidationError('Category not found.');
    }

    return {
      id: Number(row.id),
      tournamentId: Number(row.tournament_id),
      code: String(row.code),
      name: String(row.name),
      eventType: String(row.event_type) as EventType,
      division: String(row.division),
      competitionFormat: String(row.competition_format) as CompetitionFormat,
      seedingRule: String(row.seeding_rule || 'standard') as SeedingRule,
      minEntries: Number(row.min_entries),
      maxEntries: Number(row.max_entries),
      minAge: row.min_age === null ? null : Number(row.min_age),
      maxAge: row.max_age === null ? null : Number(row.max_age),
      genderRestriction: String(row.gender_restriction) as GenderRestriction,
      entryFee: Number(row.entry_fee),
      qualifiersPerGroup: Number(row.qualifiers_per_group),
      groupCount: Number(row.group_count),
      thirdPlacePlayoff: Number(row.third_place_playoff) === 1,
      matchBestOf: Number(row.match_best_of),
      pointsToWin: Number(row.points_to_win),
      maxPoints: Number(row.max_points),
      drawPublished: Number(row.draw_published) === 1,
      entryCount: Number(row.entry_count ?? 0),
      confirmedEntryCount: Number(row.confirmed_entry_count ?? 0),
      createdAt: String(row.created_at),
    };
  }

  private mapDrawRow(row: Record<string, unknown>): CategoryDrawRecord {
    return {
      id: Number(row.id),
      tournamentId: Number(row.tournament_id),
      categoryId: Number(row.category_id),
      format: String(row.format) as CompetitionFormat,
      seedingRule: String(row.seeding_rule) as SeedingRule,
      drawSize: Number(row.draw_size),
      participantCount: Number(row.participant_count),
      seedCount: Number(row.seed_count),
      byeCount: Number(row.bye_count),
      groupCount: Number(row.group_count),
      qualifiersPerGroup: Number(row.qualifiers_per_group),
      thirdPlacePlayoff: Number(row.third_place_playoff) === 1,
      status: String(row.status) as DrawStatus,
      publishedAt: row.published_at ? String(row.published_at) : null,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  private hasStartedMatches(categoryId: number): boolean {
    const row = this.db
      .prepare(
        `
        SELECT COUNT(*) AS c
        FROM matches
        WHERE category_id = ?
          AND is_bye = 0
          AND status IN ('called', 'on_court', 'in_progress', 'completed', 'walkover', 'retired')
        `
      )
      .get(categoryId) as { c: number };
    return row.c > 0;
  }

  private persistMatchesForCategory(
    tournamentId: number,
    categoryId: number,
    plannedMatches: PlannedMatch[]
  ): void {
    const settings = this.db
      .prepare('SELECT default_match_duration_minutes FROM app_settings WHERE id = 1')
      .get() as { default_match_duration_minutes: number } | undefined;
    const estDuration = settings?.default_match_duration_minutes ?? 30;
    const now = this.nowIso();

    this.db.prepare('DELETE FROM matches WHERE category_id = ?').run(categoryId);

    const insertStmt = this.db.prepare(`
      INSERT INTO matches (
        tournament_id, category_id, match_number, round_number, round_label,
        bracket_section, group_name, match_order,
        participant_a_entry_id, participant_b_entry_id, winner_entry_id,
        estimated_duration_minutes, is_bye, status, score_summary, notes, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const idByKey = new Map<string, number>();
    for (const m of plannedMatches) {
      const info = insertStmt.run(
        tournamentId,
        categoryId,
        m.matchNumber,
        m.roundNumber,
        m.roundLabel,
        m.bracketSection,
        m.groupName,
        m.matchOrder,
        m.participantAEntryId,
        m.participantBEntryId,
        m.winnerEntryId,
        estDuration,
        m.isBye ? 1 : 0,
        m.status,
        m.scoreSummary,
        m.notes,
        now
      );
      idByKey.set(m.key, Number(info.lastInsertRowid));
    }

    const linkStmt = this.db.prepare(`
      UPDATE matches
      SET next_match_id = ?, next_match_slot = ?,
          loser_next_match_id = ?, loser_next_match_slot = ?
      WHERE id = ?
    `);

    for (const m of plannedMatches) {
      const matchId = idByKey.get(m.key)!;
      const nextId = m.nextMatchKey ? idByKey.get(m.nextMatchKey) ?? null : null;
      const loserNextId = m.loserNextMatchKey ? idByKey.get(m.loserNextMatchKey) ?? null : null;
      if (nextId !== null || loserNextId !== null) {
        linkStmt.run(nextId, m.nextMatchSlot, loserNextId, m.loserNextMatchSlot, matchId);
      }
    }
  }

  listTournamentDraws(tournamentId: number): TournamentDrawSummaryItem[] {
    const rows = this.db
      .prepare(
        `
        SELECT
          c.id AS category_id,
          c.code AS category_code,
          c.name AS category_name,
          c.event_type,
          c.competition_format,
          (SELECT COUNT(*) FROM entries e WHERE e.category_id = c.id AND e.registration_status = 'confirmed') AS confirmed_entries_count,
          d.status AS draw_status,
          COALESCE(d.draw_size, 0) AS draw_size,
          COALESCE(d.bye_count, 0) AS bye_count,
          (SELECT COUNT(*) FROM matches m WHERE m.category_id = c.id AND m.is_bye = 0) AS match_count,
          (SELECT COUNT(*) FROM matches m WHERE m.category_id = c.id AND m.is_bye = 0 AND m.status IN ('completed', 'walkover', 'retired')) AS completed_match_count
        FROM categories c
        LEFT JOIN category_draws d ON d.category_id = c.id
        WHERE c.tournament_id = ?
        ORDER BY c.code ASC
        `
      )
      .all(tournamentId) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      categoryId: Number(r.category_id),
      categoryCode: String(r.category_code),
      categoryName: String(r.category_name),
      eventType: String(r.event_type) as EventType,
      competitionFormat: String(r.competition_format) as CompetitionFormat,
      confirmedEntriesCount: Number(r.confirmed_entries_count ?? 0),
      drawStatus: r.draw_status ? (String(r.draw_status) as DrawStatus) : 'none',
      drawSize: Number(r.draw_size ?? 0),
      byeCount: Number(r.bye_count ?? 0),
      matchCount: Number(r.match_count ?? 0),
      completedMatchCount: Number(r.completed_match_count ?? 0),
    }));
  }

  getCategoryDraw(categoryId: number): CategoryDrawOverview {
    const category = this.getCategoryOrThrow(categoryId);
    const drawRow = this.db
      .prepare('SELECT * FROM category_draws WHERE category_id = ?')
      .get(categoryId) as Record<string, unknown> | undefined;
    const draw = drawRow ? this.mapDrawRow(drawRow) : null;

    const slotRows = this.db
      .prepare(
        `
        SELECT
          ds.*,
          e.display_name,
          COALESCE(e.club_name_snapshot, '') AS club_name
        FROM draw_slots ds
        LEFT JOIN entries e ON e.id = ds.entry_id
        WHERE ds.category_id = ?
        ORDER BY ds.group_name ASC, ds.slot_number ASC
        `
      )
      .all(categoryId) as Array<Record<string, unknown>>;

    const slots: DrawSlotRecord[] = slotRows.map((s) => ({
      id: Number(s.id),
      categoryId: Number(s.category_id),
      groupName: String(s.group_name),
      slotNumber: Number(s.slot_number),
      entryId: s.entry_id === null ? null : Number(s.entry_id),
      isBye: Number(s.is_bye) === 1,
      seedNumber: s.seed_number === null ? null : Number(s.seed_number),
      displayName: s.display_name ? String(s.display_name) : null,
      clubName: String(s.club_name ?? ''),
    }));

    const matchRows = this.db
      .prepare(
        `
        SELECT
          m.*,
          ea.display_name AS participant_a_name,
          COALESCE(ea.club_name_snapshot, '') AS participant_a_club,
          ea.seed_number AS participant_a_seed,
          eb.display_name AS participant_b_name,
          COALESCE(eb.club_name_snapshot, '') AS participant_b_club,
          eb.seed_number AS participant_b_seed,
          ct.court_number AS court_number,
          ct.name AS court_name
        FROM matches m
        LEFT JOIN entries ea ON ea.id = m.participant_a_entry_id
        LEFT JOIN entries eb ON eb.id = m.participant_b_entry_id
        LEFT JOIN courts ct ON ct.id = m.court_id
        WHERE m.category_id = ?
        ORDER BY m.bracket_section ASC, COALESCE(m.group_name, '') ASC, m.round_number ASC, m.match_order ASC
        `
      )
      .all(categoryId) as Array<Record<string, unknown>>;

    const matches: DrawMatchRecord[] = matchRows.map((m) => ({
      id: Number(m.id),
      tournamentId: Number(m.tournament_id),
      categoryId: Number(m.category_id),
      matchNumber: m.match_number === null ? null : Number(m.match_number),
      roundNumber: Number(m.round_number),
      roundLabel: String(m.round_label),
      bracketSection: String(m.bracket_section) as BracketSection,
      groupName: m.group_name ? String(m.group_name) : null,
      matchOrder: Number(m.match_order),
      participantAEntryId:
        m.participant_a_entry_id === null ? null : Number(m.participant_a_entry_id),
      participantAName: m.participant_a_name ? String(m.participant_a_name) : null,
      participantAClub: String(m.participant_a_club ?? ''),
      participantASeed: m.participant_a_seed === null ? null : Number(m.participant_a_seed),
      participantBEntryId:
        m.participant_b_entry_id === null ? null : Number(m.participant_b_entry_id),
      participantBName: m.participant_b_name ? String(m.participant_b_name) : null,
      participantBClub: String(m.participant_b_club ?? ''),
      participantBSeed: m.participant_b_seed === null ? null : Number(m.participant_b_seed),
      winnerEntryId: m.winner_entry_id === null ? null : Number(m.winner_entry_id),
      nextMatchId: m.next_match_id === null ? null : Number(m.next_match_id),
      nextMatchSlot: m.next_match_slot ? (String(m.next_match_slot) as 'A' | 'B') : null,
      loserNextMatchId:
        m.loser_next_match_id === null ? null : Number(m.loser_next_match_id),
      loserNextMatchSlot: m.loser_next_match_slot
        ? (String(m.loser_next_match_slot) as 'A' | 'B')
        : null,
      isBye: Number(m.is_bye) === 1,
      status: String(m.status) as MatchStatus,
      scoreSummary: m.score_summary ? String(m.score_summary) : null,
      courtNumber: m.court_number === null || m.court_number === undefined ? null : Number(m.court_number),
      courtName: m.court_name ? String(m.court_name) : null,
      scheduledDate: m.scheduled_date ? String(m.scheduled_date) : null,
      scheduledTime: m.scheduled_time ? String(m.scheduled_time) : null,
      notes: String(m.notes ?? ''),
    }));

    const groupStandings = this.computeGroupStandings(slots, matches);

    return {
      category,
      draw,
      slots,
      matches,
      groupStandings,
      confirmedEntriesCount: category.confirmedEntryCount,
      hasStartedMatches: this.hasStartedMatches(categoryId),
    };
  }

  private computeGroupStandings(
    slots: DrawSlotRecord[],
    matches: DrawMatchRecord[]
  ): Record<string, GroupStandingRow[]> {
    const groupSlots = slots.filter(
      (s) => s.groupName !== 'MAIN' && s.groupName !== 'KNOCKOUT' && s.entryId !== null
    );
    if (groupSlots.length === 0) return {};

    const grouped = new Map<string, Map<number, GroupStandingRow>>();
    for (const s of groupSlots) {
      const gKey = s.groupName;
      if (!grouped.has(gKey)) grouped.set(gKey, new Map());
      grouped.get(gKey)!.set(s.entryId!, {
        groupName: gKey,
        entryId: s.entryId!,
        displayName: s.displayName ?? `Entry #${s.entryId}`,
        clubName: s.clubName,
        seedNumber: s.seedNumber,
        played: 0,
        wins: 0,
        losses: 0,
        rank: 0,
      });
    }

    for (const m of matches) {
      if (m.bracketSection !== 'group' || m.isBye) continue;
      if (!['completed', 'walkover', 'retired'].includes(m.status) || !m.winnerEntryId) continue;

      const gKey = m.groupName ?? 'ALL';
      const table = grouped.get(gKey);
      if (!table) continue;

      if (m.participantAEntryId && table.has(m.participantAEntryId)) {
        const rowA = table.get(m.participantAEntryId)!;
        rowA.played += 1;
        if (m.winnerEntryId === m.participantAEntryId) rowA.wins += 1;
        else rowA.losses += 1;
      }
      if (m.participantBEntryId && table.has(m.participantBEntryId)) {
        const rowB = table.get(m.participantBEntryId)!;
        rowB.played += 1;
        if (m.winnerEntryId === m.participantBEntryId) rowB.wins += 1;
        else rowB.losses += 1;
      }
    }

    const result: Record<string, GroupStandingRow[]> = {};
    for (const [gKey, map] of grouped.entries()) {
      const sorted = Array.from(map.values()).sort((a, b) => {
        if (b.wins !== a.wins) return b.wins - a.wins;
        if (a.losses !== b.losses) return a.losses - b.losses;
        const seedA = a.seedNumber ?? 9999;
        const seedB = b.seedNumber ?? 9999;
        if (seedA !== seedB) return seedA - seedB;
        return a.displayName.localeCompare(b.displayName);
      });
      sorted.forEach((row, idx) => {
        row.rank = idx + 1;
      });
      result[gKey] = sorted;
    }

    return result;
  }

  generateDraw(rawPayload: unknown): CategoryDrawOverview {
    const input = generateDrawSchema.parse(rawPayload);
    const category = this.getCategoryOrThrow(input.categoryId);

    const existingDraw = this.db
      .prepare('SELECT status FROM category_draws WHERE category_id = ?')
      .get(category.id) as { status: string } | undefined;

    if (existingDraw?.status === 'published' || category.drawPublished) {
      throw new DomainValidationError(
        'This category draw is already published. Unlock it back to draft before regenerating.'
      );
    }

    if (this.hasStartedMatches(category.id)) {
      throw new DomainValidationError(
        'Cannot regenerate draw because matches in this category have already started or completed.'
      );
    }

    const confirmedEntries = this.db
      .prepare(
        `
        SELECT id, display_name, club_name_snapshot, seed_number
        FROM entries
        WHERE category_id = ? AND registration_status = 'confirmed'
        ORDER BY COALESCE(seed_number, 9999) ASC, id ASC
        `
      )
      .all(category.id) as Array<{
        id: number;
        display_name: string;
        club_name_snapshot: string;
        seed_number: number | null;
      }>;

    const participants: DrawParticipantInput[] = confirmedEntries.map((e) => ({
      entryId: e.id,
      displayName: e.display_name,
      clubName: e.club_name_snapshot ?? '',
      seedNumber: e.seed_number,
    }));

    const format = input.format ?? category.competitionFormat;
    const seedingRule = input.seedingRule ?? category.seedingRule;
    const groupCount =
      input.groupCount ??
      (format === 'group_knockout' ? Math.max(2, category.groupCount) : 1);
    const qualifiersPerGroup =
      input.qualifiersPerGroup ?? category.qualifiersPerGroup;
    const thirdPlacePlayoff =
      input.thirdPlacePlayoff ?? category.thirdPlacePlayoff;

    let plan;
    try {
      plan = generateDrawPlan(participants, {
        format,
        seedingRule,
        groupCount,
        qualifiersPerGroup,
        thirdPlacePlayoff,
        randomSeed: input.randomSeed,
      });
    } catch (err) {
      throw new DomainValidationError(
        err instanceof Error ? err.message : 'Unable to generate draw'
      );
    }

    const now = this.nowIso();
    const tx = this.db.transaction(() => {
      // Keep category competition config synced with generated draw parameters
      this.db
        .prepare(
          `
          UPDATE categories
          SET competition_format = ?,
              seeding_rule = ?,
              group_count = ?,
              qualifiers_per_group = ?,
              third_place_playoff = ?
          WHERE id = ?
          `
        )
        .run(
          plan.format,
          plan.seedingRule,
          plan.groupCount,
          plan.qualifiersPerGroup,
          plan.thirdPlacePlayoff ? 1 : 0,
          category.id
        );

      this.db.prepare('DELETE FROM draw_slots WHERE category_id = ?').run(category.id);
      this.db.prepare('DELETE FROM category_draws WHERE category_id = ?').run(category.id);

      this.db
        .prepare(
          `
          INSERT INTO category_draws (
            tournament_id, category_id, format, seeding_rule,
            draw_size, participant_count, seed_count, bye_count,
            group_count, qualifiers_per_group, third_place_playoff,
            status, published_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', NULL, ?, ?)
          `
        )
        .run(
          category.tournamentId,
          category.id,
          plan.format,
          plan.seedingRule,
          plan.drawSize,
          plan.participantCount,
          plan.seedCount,
          plan.byeCount,
          plan.groupCount,
          plan.qualifiersPerGroup,
          plan.thirdPlacePlayoff ? 1 : 0,
          now,
          now
        );

      const insertSlot = this.db.prepare(`
        INSERT INTO draw_slots (category_id, group_name, slot_number, entry_id, is_bye, seed_number)
        VALUES (?, ?, ?, ?, ?, ?)
      `);
      for (const slot of plan.slots) {
        insertSlot.run(
          category.id,
          slot.groupName,
          slot.slotNumber,
          slot.entryId,
          slot.isBye ? 1 : 0,
          slot.seedNumber
        );
      }

      this.persistMatchesForCategory(category.tournamentId, category.id, plan.matches);
    });

    tx();

    const realMatchCount = plan.matches.filter((m) => !m.isBye).length;
    this.logActivity(
      'success',
      'draw',
      'Draw generated',
      `${category.code} (${plan.format}, ${plan.participantCount} entries, ${realMatchCount} matches, ${plan.byeCount} byes)`
    );

    return this.getCategoryDraw(category.id);
  }

  swapDrawSlots(rawPayload: unknown): CategoryDrawOverview {
    const input = swapDrawSlotsSchema.parse(rawPayload);
    const overview = this.getCategoryDraw(input.categoryId);

    if (!overview.draw) {
      throw new DomainValidationError('No draw exists for this category.');
    }
    if (overview.draw.status === 'published') {
      throw new DomainValidationError(
        'Published draw is locked. Unlock back to draft before modifying slots.'
      );
    }
    if (overview.hasStartedMatches) {
      throw new DomainValidationError('Cannot modify slots after matches have started.');
    }

    const slotA = overview.slots.find((s) => s.id === input.slotIdA);
    const slotB = overview.slots.find((s) => s.id === input.slotIdB);
    if (!slotA || !slotB) {
      throw new DomainValidationError('Selected draw slots do not belong to this category.');
    }

    // Build proposed post-swap slots to validate invariants (e.g., never Bye vs Bye in R1)
    const updatedSlots: PlannedDrawSlot[] = overview.slots.map((s) => {
      if (s.id === slotA.id) {
        return {
          groupName: s.groupName,
          slotNumber: s.slotNumber,
          entryId: slotB.entryId,
          isBye: slotB.isBye,
          seedNumber: slotB.seedNumber,
        };
      }
      if (s.id === slotB.id) {
        return {
          groupName: s.groupName,
          slotNumber: s.slotNumber,
          entryId: slotA.entryId,
          isBye: slotA.isBye,
          seedNumber: slotA.seedNumber,
        };
      }
      return {
        groupName: s.groupName,
        slotNumber: s.slotNumber,
        entryId: s.entryId,
        isBye: s.isBye,
        seedNumber: s.seedNumber,
      };
    });

    const format = overview.draw.format;
    const isKnockoutSlots =
      format === 'single_elimination' ||
      format === 'double_elimination' ||
      format === 'custom';

    if (isKnockoutSlots) {
      const mainSlots = updatedSlots
        .filter((s) => s.groupName === 'MAIN')
        .sort((a, b) => a.slotNumber - b.slotNumber);
      for (let i = 0; i < mainSlots.length; i += 2) {
        if (mainSlots[i]?.isBye && mainSlots[i + 1]?.isBye) {
          throw new DomainValidationError(
            'Invalid swap: two Byes cannot be paired against each other in Round 1.'
          );
        }
      }
    }

    const now = this.nowIso();
    const tx = this.db.transaction(() => {
      const updateSlot = this.db.prepare(
        'UPDATE draw_slots SET entry_id = ?, is_bye = ?, seed_number = ? WHERE id = ?'
      );
      updateSlot.run(slotB.entryId, slotB.isBye ? 1 : 0, slotB.seedNumber, slotA.id);
      updateSlot.run(slotA.entryId, slotA.isBye ? 1 : 0, slotA.seedNumber, slotB.id);

      // Rebuild matches cleanly from updated slots
      let rebuiltMatches: PlannedMatch[] = [];
      if (format === 'double_elimination') {
        const mainSlots = updatedSlots
          .filter((s) => s.groupName === 'MAIN')
          .sort((a, b) => a.slotNumber - b.slotNumber);
        rebuiltMatches = buildDoubleEliminationMatchesFromSlots(mainSlots);
      } else if (format === 'single_elimination' || format === 'custom') {
        const mainSlots = updatedSlots
          .filter((s) => s.groupName === 'MAIN')
          .sort((a, b) => a.slotNumber - b.slotNumber);
        rebuiltMatches = buildSingleEliminationMatchesFromSlots(mainSlots, {
          thirdPlacePlayoff: overview.draw!.thirdPlacePlayoff,
          bracketSection: 'main',
          keyPrefix: 'SE',
        });
      } else if (format === 'round_robin' || format === 'league') {
        const rrParticipants: DrawParticipantInput[] = updatedSlots
          .filter((s) => s.entryId !== null)
          .sort((a, b) => a.slotNumber - b.slotNumber)
          .map((s) => ({
            entryId: s.entryId!,
            displayName: '',
            clubName: '',
            seedNumber: s.seedNumber,
          }));
        rebuiltMatches = buildRoundRobinMatchesForGroup(rrParticipants, {
          groupName: null,
          bracketSection: 'group',
          startingMatchNumber: 1,
          keyPrefix: 'RR',
        });
      } else if (format === 'group_knockout') {
        const groupNames = Array.from(
          new Set(
            updatedSlots
              .filter((s) => s.groupName !== 'MAIN' && s.groupName !== 'KNOCKOUT')
              .map((s) => s.groupName)
          )
        ).sort();

        let nextNum = 1;
        groupNames.forEach((gName, gIdx) => {
          const members: DrawParticipantInput[] = updatedSlots
            .filter((s) => s.groupName === gName && s.entryId !== null)
            .sort((a, b) => a.slotNumber - b.slotNumber)
            .map((s) => ({
              entryId: s.entryId!,
              displayName: '',
              clubName: '',
              seedNumber: s.seedNumber,
            }));
          const gMatches = buildRoundRobinMatchesForGroup(members, {
            groupName: gName,
            bracketSection: 'group',
            startingMatchNumber: nextNum,
            keyPrefix: `G${gIdx + 1}`,
          });
          nextNum += gMatches.length;
          rebuiltMatches.push(...gMatches);
        });

        const totalQualifiers = groupNames.length * overview.draw!.qualifiersPerGroup;
        const koDrawSize = nextPowerOfTwo(Math.max(2, totalQualifiers));
        const koSlots: PlannedDrawSlot[] = Array.from({ length: koDrawSize }, (_, idx) => ({
          groupName: 'KNOCKOUT',
          slotNumber: idx + 1,
          entryId: null,
          isBye: false,
          seedNumber: null,
        }));
        const crossoverNotes = buildGroupCrossoverLabels(
          groupNames,
          overview.draw!.qualifiersPerGroup
        );
        const koMatches = buildSingleEliminationMatchesFromSlots(koSlots, {
          thirdPlacePlayoff: overview.draw!.thirdPlacePlayoff,
          bracketSection: 'knockout',
          startingMatchNumber: nextNum,
          keyPrefix: 'KO',
          round1Notes: crossoverNotes,
        });
        rebuiltMatches.push(...koMatches);
      }

      this.persistMatchesForCategory(
        overview.category.tournamentId,
        overview.category.id,
        rebuiltMatches
      );

      this.db
        .prepare('UPDATE category_draws SET updated_at = ? WHERE category_id = ?')
        .run(now, overview.category.id);
    });

    tx();

    this.logActivity(
      'info',
      'draw',
      'Draw slots swapped',
      `${overview.category.code}: ${slotA.groupName}#${slotA.slotNumber} ⇄ ${slotB.groupName}#${slotB.slotNumber}`
    );

    return this.getCategoryDraw(overview.category.id);
  }

  publishDraw(categoryId: number): CategoryDrawOverview {
    const overview = this.getCategoryDraw(categoryId);
    if (!overview.draw) {
      throw new DomainValidationError('Generate a draw before publishing.');
    }
    if (overview.draw.status === 'published') {
      return overview;
    }

    const now = this.nowIso();
    const tx = this.db.transaction(() => {
      this.db
        .prepare(
          `UPDATE category_draws SET status = 'published', published_at = ?, updated_at = ? WHERE category_id = ?`
        )
        .run(now, now, categoryId);

      this.db
        .prepare('UPDATE categories SET draw_published = 1 WHERE id = ?')
        .run(categoryId);

      this.db
        .prepare(
          `
          UPDATE tournaments
          SET status = 'draw_published', updated_at = ?
          WHERE id = ? AND status IN ('draft', 'registration_open', 'registration_closed')
          `
        )
        .run(now, overview.category.tournamentId);
    });

    tx();

    this.logActivity(
      'success',
      'draw',
      'Draw published & locked',
      `${overview.category.code} (${overview.draw.format}, ${overview.draw.participantCount} entries)`
    );

    return this.getCategoryDraw(categoryId);
  }

  unpublishDraw(categoryId: number): CategoryDrawOverview {
    const overview = this.getCategoryDraw(categoryId);
    if (!overview.draw) {
      throw new DomainValidationError('No draw found for this category.');
    }
    if (overview.hasStartedMatches) {
      throw new DomainValidationError(
        'Cannot unlock draw because matches in this category have already started or completed.'
      );
    }

    const now = this.nowIso();
    const tx = this.db.transaction(() => {
      this.db
        .prepare(
          `UPDATE category_draws SET status = 'draft', published_at = NULL, updated_at = ? WHERE category_id = ?`
        )
        .run(now, categoryId);

      this.db
        .prepare('UPDATE categories SET draw_published = 0 WHERE id = ?')
        .run(categoryId);
    });

    tx();

    this.logActivity(
      'warning',
      'draw',
      'Draw unlocked to draft',
      `${overview.category.code} unlocked for referee adjustments`
    );

    return this.getCategoryDraw(categoryId);
  }

  resetDraw(categoryId: number): { reset: boolean } {
    const overview = this.getCategoryDraw(categoryId);
    if (!overview.draw) {
      return { reset: false };
    }
    if (overview.draw.status === 'published') {
      throw new DomainValidationError(
        'Published draw cannot be reset. Unlock it to draft first.'
      );
    }
    if (overview.hasStartedMatches) {
      throw new DomainValidationError(
        'Cannot reset draw because matches have already started or completed.'
      );
    }

    const tx = this.db.transaction(() => {
      this.db.prepare('DELETE FROM draw_slots WHERE category_id = ?').run(categoryId);
      this.db.prepare('DELETE FROM matches WHERE category_id = ?').run(categoryId);
      this.db.prepare('DELETE FROM category_draws WHERE category_id = ?').run(categoryId);
      this.db.prepare('UPDATE categories SET draw_published = 0 WHERE id = ?').run(categoryId);
    });

    tx();

    this.logActivity('warning', 'draw', 'Draw reset', `${overview.category.code} draft draw cleared`);
    return { reset: true };
  }

  /**
   * Populates Knockout Stage Round 1 slots from current Group Stage rankings
   * (with crossover seeding so same-group teams don't immediately re-meet).
   */
  advanceGroupQualifiers(categoryId: number): CategoryDrawOverview {
    const overview = this.getCategoryDraw(categoryId);
    if (!overview.draw || overview.draw.format !== 'group_knockout') {
      throw new DomainValidationError(
        'Group qualifier advancement is only available for Group Stage + Knockout categories.'
      );
    }

    const koMatches = overview.matches.filter((m) => m.bracketSection === 'knockout');
    if (koMatches.length === 0) {
      throw new DomainValidationError('Knockout stage matches not found.');
    }

    const koStarted = koMatches.some(
      (m) => !m.isBye && ['called', 'on_court', 'in_progress', 'completed', 'walkover', 'retired'].includes(m.status)
    );
    if (koStarted) {
      throw new DomainValidationError(
        'Cannot re-seed Knockout Stage because knockout matches have already started.'
      );
    }

    const groupNames = Object.keys(overview.groupStandings).sort();
    if (groupNames.length === 0) {
      throw new DomainValidationError('No group standings available.');
    }

    const qualifiersPerGroup = overview.draw.qualifiersPerGroup;
    const crossoverMatchups = buildGroupCrossoverMatchups(groupNames, qualifiersPerGroup);

    const koR1Matches = koMatches
      .filter((m) => m.roundNumber === 1)
      .sort((a, b) => a.matchOrder - b.matchOrder);
    const now = this.nowIso();

    const tx = this.db.transaction(() => {
      // Clear any previous KO assignments
      this.db
        .prepare(
          `
          UPDATE matches
          SET participant_a_entry_id = NULL,
              participant_b_entry_id = NULL,
              winner_entry_id = NULL,
              is_bye = 0,
              status = 'scheduled',
              score_summary = NULL,
              updated_at = ?
          WHERE category_id = ? AND bracket_section IN ('knockout', 'third_place')
          `
        )
        .run(now, categoryId);

      const updateR1 = this.db.prepare(
        `
        UPDATE matches
        SET participant_a_entry_id = ?,
            participant_b_entry_id = ?,
            winner_entry_id = ?,
            is_bye = ?,
            status = ?,
            score_summary = ?,
            updated_at = ?
        WHERE id = ?
        `
      );

      let placedCount = 0;
      for (let i = 0; i < koR1Matches.length; i += 1) {
        const match = koR1Matches[i];
        const matchup = crossoverMatchups[i];
        const entryA = matchup?.slotA
          ? (overview.groupStandings[matchup.slotA.groupName]?.[matchup.slotA.rank - 1]?.entryId ?? null)
          : null;
        const entryB = matchup?.slotB
          ? (overview.groupStandings[matchup.slotB.groupName]?.[matchup.slotB.rank - 1]?.entryId ?? null)
          : null;
        if (entryA !== null) placedCount += 1;
        if (entryB !== null) placedCount += 1;
        const isBye = (entryA !== null && entryB === null) || (entryA === null && entryB !== null);
        const winnerId = isBye ? (entryA ?? entryB) : null;

        updateR1.run(
          entryA,
          entryB,
          winnerId,
          isBye ? 1 : 0,
          isBye ? 'completed' : 'scheduled',
          isBye ? 'BYE' : null,
          now,
          match.id
        );

        if (isBye && winnerId && match.nextMatchId && match.nextMatchSlot) {
          const col = match.nextMatchSlot === 'A' ? 'participant_a_entry_id' : 'participant_b_entry_id';
          this.db
            .prepare(`UPDATE matches SET ${col} = ?, updated_at = ? WHERE id = ?`)
            .run(winnerId, now, match.nextMatchId);
        }
      }
      return placedCount;
    });

    const placedCount = tx();

    this.logActivity(
      'success',
      'draw',
      'Group qualifiers advanced',
      `${overview.category.code}: ${placedCount} qualifiers placed into Knockout Stage`
    );

    return this.getCategoryDraw(categoryId);
  }

  /**
   * Propagates a completed match's winner & loser into linked downstream matches
   * (Single Elimination, Double Elimination Losers Bracket, Third-Place Playoff).
   */
  propagateMatchProgression(
    matchId: number,
    winnerEntryId: number,
    loserEntryId: number | null,
    finalStatus: MatchStatus = 'completed'
  ): void {
    const match = this.db
      .prepare(
        `
        SELECT id, participant_a_entry_id, participant_b_entry_id,
               next_match_id, next_match_slot,
               loser_next_match_id, loser_next_match_slot
        FROM matches
        WHERE id = ?
        `
      )
      .get(matchId) as
      | {
        id: number;
        participant_a_entry_id: number | null;
        participant_b_entry_id: number | null;
        next_match_id: number | null;
        next_match_slot: 'A' | 'B' | null;
        loser_next_match_id: number | null;
        loser_next_match_slot: 'A' | 'B' | null;
      }
      | undefined;

    if (!match) {
      throw new DomainValidationError('Match not found.');
    }

    if (
      winnerEntryId !== match.participant_a_entry_id &&
      winnerEntryId !== match.participant_b_entry_id
    ) {
      throw new DomainValidationError('Winner must be one of the two match participants.');
    }

    const now = this.nowIso();
    const tx = this.db.transaction(() => {
      this.db
        .prepare(
          `UPDATE matches SET winner_entry_id = ?, status = ?, updated_at = ? WHERE id = ?`
        )
        .run(winnerEntryId, finalStatus, now, match.id);

      if (match.next_match_id && match.next_match_slot) {
        const col =
          match.next_match_slot === 'A' ? 'participant_a_entry_id' : 'participant_b_entry_id';
        this.db
          .prepare(`UPDATE matches SET ${col} = ?, updated_at = ? WHERE id = ?`)
          .run(winnerEntryId, now, match.next_match_id);
      }

      if (loserEntryId && match.loser_next_match_id && match.loser_next_match_slot) {
        const col =
          match.loser_next_match_slot === 'A'
            ? 'participant_a_entry_id'
            : 'participant_b_entry_id';
        this.db
          .prepare(`UPDATE matches SET ${col} = ?, updated_at = ? WHERE id = ?`)
          .run(loserEntryId, now, match.loser_next_match_id);
      }
    });

    tx();
  }
}
