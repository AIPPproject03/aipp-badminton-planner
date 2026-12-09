import type Database from 'better-sqlite3';
import type {
  AutoScheduleResult,
  BracketSection,
  CourtRecord,
  CourtStatus,
  EventType,
  LiveControlOverview,
  MatchAuditRecord,
  MatchGameScore,
  MatchOutcomeType,
  MatchStatus,
  OperationalMatchRecord,
  ScheduleConflictItem,
} from '../../shared/types';
import {
  autoScheduleSchema,
  submitMatchScoreSchema,
  updateMatchScheduleSchema,
  updateMatchStatusSchema,
  upsertCourtSchema,
} from '../../shared/validation';
import type { DatabaseManager } from '../db/database';
import { DrawService } from './drawService';
import { computeAutoSchedulePlan, detectScheduleConflicts } from './schedulingEngine';
import { evaluateMatchScore } from './scoringEngine';
import { DomainValidationError } from './tournamentDataService';

export interface MatchListFilters {
  categoryId?: number;
  status?: MatchStatus;
  courtId?: number;
  scheduledDate?: string;
  includeByes?: boolean;
}

export class MatchOperationsService {
  private readonly drawService: DrawService;

  constructor(private readonly dbManager: DatabaseManager) {
    this.drawService = new DrawService(dbManager);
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

  private recordMatchAudit(
    matchId: number,
    action: string,
    previousValue: string,
    newValue: string,
    actor = 'Administrator'
  ): void {
    this.db
      .prepare(
        `INSERT INTO match_audit_log (match_id, action, previous_value, new_value, actor, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(matchId, action, previousValue, newValue, actor, this.nowIso());
  }

  private getDefaultRestMinutes(): number {
    const row = this.db
      .prepare('SELECT default_rest_period_minutes FROM app_settings WHERE id = 1')
      .get() as { default_rest_period_minutes: number } | undefined;
    return row?.default_rest_period_minutes ?? 20;
  }

  private mapCourtRow(r: Record<string, unknown>): CourtRecord {
    return {
      id: Number(r.id),
      tournamentId: Number(r.tournament_id),
      courtNumber: Number(r.court_number),
      name: String(r.name),
      isEnabled: Number(r.is_enabled) === 1,
      openTime: String(r.open_time),
      closeTime: String(r.close_time),
      status: String(r.status) as CourtStatus,
      notes: String(r.notes ?? ''),
    };
  }

  // --- Courts Management ---

  listCourts(tournamentId: number): CourtRecord[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM courts WHERE tournament_id = ? ORDER BY court_number ASC`
      )
      .all(tournamentId) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapCourtRow(r));
  }

  createCourt(rawPayload: unknown): CourtRecord {
    const input = upsertCourtSchema.parse(rawPayload);

    const dup = this.db
      .prepare('SELECT id FROM courts WHERE tournament_id = ? AND court_number = ?')
      .get(input.tournamentId, input.courtNumber) as { id: number } | undefined;
    if (dup) {
      throw new DomainValidationError(`Court #${input.courtNumber} already exists in this tournament.`);
    }

    const res = this.db
      .prepare(
        `INSERT INTO courts (tournament_id, court_number, name, is_enabled, open_time, close_time, status, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.tournamentId,
        input.courtNumber,
        input.name,
        input.isEnabled ? 1 : 0,
        input.openTime,
        input.closeTime,
        input.status,
        input.notes
      );

    const created = this.db
      .prepare('SELECT * FROM courts WHERE id = ?')
      .get(Number(res.lastInsertRowid)) as Record<string, unknown>;

    this.logActivity('success', 'court', 'Court added', `${input.name} (#${input.courtNumber})`);
    return this.mapCourtRow(created);
  }

  updateCourt(courtId: number, rawPayload: unknown): CourtRecord {
    const existing = this.db
      .prepare('SELECT * FROM courts WHERE id = ?')
      .get(courtId) as Record<string, unknown> | undefined;
    if (!existing) {
      throw new DomainValidationError('Court not found.');
    }

    const input = upsertCourtSchema.parse(rawPayload);
    const dup = this.db
      .prepare('SELECT id FROM courts WHERE tournament_id = ? AND court_number = ? AND id != ?')
      .get(input.tournamentId, input.courtNumber, courtId) as { id: number } | undefined;
    if (dup) {
      throw new DomainValidationError(`Court #${input.courtNumber} already exists in this tournament.`);
    }

    if ((!input.isEnabled || input.status === 'maintenance')) {
      const running = this.db
        .prepare(
          `SELECT id FROM matches WHERE court_id = ? AND status IN ('on_court', 'in_progress') LIMIT 1`
        )
        .get(courtId) as { id: number } | undefined;
      if (running) {
        throw new DomainValidationError(
          'Cannot disable or set court to maintenance while a match is currently running on it.'
        );
      }
    }

    this.db
      .prepare(
        `UPDATE courts
         SET court_number = ?, name = ?, is_enabled = ?, open_time = ?, close_time = ?, status = ?, notes = ?
         WHERE id = ?`
      )
      .run(
        input.courtNumber,
        input.name,
        input.isEnabled ? 1 : 0,
        input.openTime,
        input.closeTime,
        input.status,
        input.notes,
        courtId
      );

    const updated = this.db
      .prepare('SELECT * FROM courts WHERE id = ?')
      .get(courtId) as Record<string, unknown>;

    this.logActivity('info', 'court', 'Court updated', `${input.name} (${input.status})`);
    return this.mapCourtRow(updated);
  }

  deleteCourt(courtId: number): { deleted: boolean } {
    const existing = this.db
      .prepare('SELECT * FROM courts WHERE id = ?')
      .get(courtId) as Record<string, unknown> | undefined;
    if (!existing) {
      throw new DomainValidationError('Court not found.');
    }

    const activeMatch = this.db
      .prepare(
        `SELECT id FROM matches WHERE court_id = ? AND status IN ('called', 'on_court', 'in_progress') LIMIT 1`
      )
      .get(courtId) as { id: number } | undefined;
    if (activeMatch) {
      throw new DomainValidationError(
        'Cannot delete court while a match is called or running on it.'
      );
    }

    const tx = this.db.transaction(() => {
      this.db.prepare('UPDATE matches SET court_id = NULL WHERE court_id = ?').run(courtId);
      this.db.prepare('DELETE FROM courts WHERE id = ?').run(courtId);
    });
    tx();

    this.logActivity('warning', 'court', 'Court deleted', String(existing.name));
    return { deleted: true };
  }

  // --- Operational Match Queries ---

  private hydrateMatches(matchRows: Array<Record<string, unknown>>): OperationalMatchRecord[] {
    if (matchRows.length === 0) return [];

    const matchIds = matchRows.map((r) => Number(r.id));
    const placeholders = matchIds.map(() => '?').join(',');
    const gameRows = this.db
      .prepare(
        `SELECT match_id, game_number, score_a, score_b, winner_slot
         FROM match_games
         WHERE match_id IN (${placeholders})
         ORDER BY game_number ASC`
      )
      .all(...matchIds) as Array<Record<string, unknown>>;

    const gamesByMatch = new Map<number, MatchGameScore[]>();
    for (const g of gameRows) {
      const mid = Number(g.match_id);
      if (!gamesByMatch.has(mid)) gamesByMatch.set(mid, []);
      gamesByMatch.get(mid)!.push({
        gameNumber: Number(g.game_number),
        scoreA: Number(g.score_a),
        scoreB: Number(g.score_b),
        winnerSlot: g.winner_slot ? (String(g.winner_slot) as 'A' | 'B') : null,
      });
    }

    return matchRows.map((r) => {
      const mid = Number(r.id);
      const aPlayerIds: number[] = [];
      if (r.ea_player_a_id !== null && r.ea_player_a_id !== undefined) aPlayerIds.push(Number(r.ea_player_a_id));
      if (r.ea_player_b_id !== null && r.ea_player_b_id !== undefined) aPlayerIds.push(Number(r.ea_player_b_id));

      const bPlayerIds: number[] = [];
      if (r.eb_player_a_id !== null && r.eb_player_a_id !== undefined) bPlayerIds.push(Number(r.eb_player_a_id));
      if (r.eb_player_b_id !== null && r.eb_player_b_id !== undefined) bPlayerIds.push(Number(r.eb_player_b_id));

      const aName = r.ea_display_name ? String(r.ea_display_name) : null;
      const bName = r.eb_display_name ? String(r.eb_display_name) : null;
      const aP1 = r.ea_player_a_name ? String(r.ea_player_a_name) : aName;
      const aP2 = r.ea_player_b_name ? String(r.ea_player_b_name) : null;
      const bP1 = r.eb_player_a_name ? String(r.eb_player_a_name) : bName;
      const bP2 = r.eb_player_b_name ? String(r.eb_player_b_name) : null;

      return {
        id: mid,
        tournamentId: Number(r.tournament_id),
        tournamentName: String(r.tournament_name ?? ''),
        categoryId: Number(r.category_id),
        categoryCode: String(r.category_code ?? ''),
        categoryName: String(r.category_name ?? ''),
        categoryEventType: String(r.category_event_type ?? 'MS') as EventType,
        matchBestOf: Number(r.match_best_of ?? 3),
        pointsToWin: Number(r.points_to_win ?? 21),
        maxPoints: Number(r.max_points ?? 30),
        matchNumber: r.match_number !== null && r.match_number !== undefined ? Number(r.match_number) : null,
        roundNumber: Number(r.round_number),
        roundLabel: String(r.round_label),
        bracketSection: String(r.bracket_section) as BracketSection,
        groupName: r.group_name ? String(r.group_name) : null,
        matchOrder: Number(r.match_order),
        participantAEntryId: r.participant_a_entry_id !== null ? Number(r.participant_a_entry_id) : null,
        participantAName: aName,
        participantAPlayer1: aP1 && aP1.trim() ? aP1 : aName,
        participantAPlayer2: aP2 && aP2.trim() ? aP2 : null,
        participantAClub: String(r.ea_club ?? ''),
        participantASeed: r.ea_seed !== null && r.ea_seed !== undefined ? Number(r.ea_seed) : null,
        participantAPlayerIds: aPlayerIds,
        participantBEntryId: r.participant_b_entry_id !== null ? Number(r.participant_b_entry_id) : null,
        participantBName: bName,
        participantBPlayer1: bP1 && bP1.trim() ? bP1 : bName,
        participantBPlayer2: bP2 && bP2.trim() ? bP2 : null,
        participantBClub: String(r.eb_club ?? ''),
        participantBSeed: r.eb_seed !== null && r.eb_seed !== undefined ? Number(r.eb_seed) : null,
        participantBPlayerIds: bPlayerIds,
        winnerEntryId: r.winner_entry_id !== null ? Number(r.winner_entry_id) : null,
        nextMatchId: r.next_match_id !== null ? Number(r.next_match_id) : null,
        nextMatchSlot: r.next_match_slot ? (String(r.next_match_slot) as 'A' | 'B') : null,
        loserNextMatchId: r.loser_next_match_id !== null ? Number(r.loser_next_match_id) : null,
        loserNextMatchSlot: r.loser_next_match_slot ? (String(r.loser_next_match_slot) as 'A' | 'B') : null,
        courtId: r.court_id !== null ? Number(r.court_id) : null,
        courtNumber: r.court_number !== null && r.court_number !== undefined ? Number(r.court_number) : null,
        courtName: r.court_name ? String(r.court_name) : null,
        scheduledDate: r.scheduled_date ? String(r.scheduled_date) : null,
        scheduledTime: r.scheduled_time ? String(r.scheduled_time) : null,
        estimatedDurationMinutes: Number(r.estimated_duration_minutes ?? 30),
        actualDurationMinutes:
          r.actual_duration_minutes !== null && r.actual_duration_minutes !== undefined
            ? Number(r.actual_duration_minutes)
            : null,
        umpireName: String(r.umpire_name ?? ''),
        serviceJudgeName: String(r.service_judge_name ?? ''),
        startedAt: r.started_at ? String(r.started_at) : null,
        endedAt: r.ended_at ? String(r.ended_at) : null,
        shuttlesUsed: Number(r.shuttles_used ?? 0),
        outcomeType: String(r.outcome_type ?? 'normal') as MatchOutcomeType,
        outcomeReason: String(r.outcome_reason ?? ''),
        isBye: Number(r.is_bye ?? 0) === 1,
        status: String(r.status) as MatchStatus,
        scoreSummary: r.score_summary ? String(r.score_summary) : null,
        notes: String(r.notes ?? ''),
        games: gamesByMatch.get(mid) ?? [],
        updatedAt: String(r.updated_at ?? ''),
      };
    });
  }

  private baseMatchSelectSql(): string {
    return `
      SELECT m.*,
             t.name AS tournament_name,
             c.code AS category_code,
             c.name AS category_name,
             c.event_type AS category_event_type,
             c.match_best_of,
             c.points_to_win,
             c.max_points,
             ea.display_name AS ea_display_name,
             ea.player_a_name_snapshot AS ea_player_a_name,
             ea.player_b_name_snapshot AS ea_player_b_name,
             ea.club_name_snapshot AS ea_club,
             ea.seed_number AS ea_seed,
             ea.player_a_id AS ea_player_a_id,
             ea.player_b_id AS ea_player_b_id,
             eb.display_name AS eb_display_name,
             eb.player_a_name_snapshot AS eb_player_a_name,
             eb.player_b_name_snapshot AS eb_player_b_name,
             eb.club_name_snapshot AS eb_club,
             eb.seed_number AS eb_seed,
             eb.player_a_id AS eb_player_a_id,
             eb.player_b_id AS eb_player_b_id,
             ct.court_number,
             ct.name AS court_name
      FROM matches m
      JOIN tournaments t ON t.id = m.tournament_id
      JOIN categories c ON c.id = m.category_id
      LEFT JOIN entries ea ON ea.id = m.participant_a_entry_id
      LEFT JOIN entries eb ON eb.id = m.participant_b_entry_id
      LEFT JOIN courts ct ON ct.id = m.court_id
    `;
  }

  listTournamentMatches(
    tournamentId: number,
    filters: MatchListFilters = {}
  ): OperationalMatchRecord[] {
    const clauses: string[] = ['m.tournament_id = ?'];
    const params: unknown[] = [tournamentId];

    if (!filters.includeByes) {
      clauses.push('m.is_bye = 0');
    }
    if (filters.categoryId) {
      clauses.push('m.category_id = ?');
      params.push(filters.categoryId);
    }
    if (filters.status) {
      clauses.push('m.status = ?');
      params.push(filters.status);
    }
    if (filters.courtId) {
      clauses.push('m.court_id = ?');
      params.push(filters.courtId);
    }
    if (filters.scheduledDate) {
      clauses.push('m.scheduled_date = ?');
      params.push(filters.scheduledDate);
    }

    const rows = this.db
      .prepare(
        `${this.baseMatchSelectSql()}
         WHERE ${clauses.join(' AND ')}
         ORDER BY
           CASE WHEN m.scheduled_date IS NULL THEN 1 ELSE 0 END ASC,
           m.scheduled_date ASC,
           CASE WHEN m.scheduled_time IS NULL THEN 1 ELSE 0 END ASC,
           m.scheduled_time ASC,
           c.code ASC,
           m.round_number ASC,
           COALESCE(m.match_number, m.match_order) ASC`
      )
      .all(...params) as Array<Record<string, unknown>>;

    return this.hydrateMatches(rows);
  }

  getMatchDetail(matchId: number): {
    match: OperationalMatchRecord;
    auditLog: MatchAuditRecord[];
  } {
    const row = this.db
      .prepare(`${this.baseMatchSelectSql()} WHERE m.id = ?`)
      .get(matchId) as Record<string, unknown> | undefined;

    if (!row) {
      throw new DomainValidationError('Match not found.');
    }

    const [match] = this.hydrateMatches([row]);
    const auditRows = this.db
      .prepare(
        `SELECT * FROM match_audit_log WHERE match_id = ? ORDER BY created_at DESC, id DESC LIMIT 50`
      )
      .all(matchId) as Array<Record<string, unknown>>;

    const auditLog: MatchAuditRecord[] = auditRows.map((a) => ({
      id: Number(a.id),
      matchId: Number(a.match_id),
      action: String(a.action),
      previousValue: String(a.previous_value ?? ''),
      newValue: String(a.new_value ?? ''),
      actor: String(a.actor ?? 'Administrator'),
      createdAt: String(a.created_at),
    }));

    return { match, auditLog };
  }

  // --- Scheduling & Conflict Detection ---

  listScheduleConflicts(tournamentId: number): ScheduleConflictItem[] {
    const matches = this.listTournamentMatches(tournamentId, { includeByes: false });
    const courts = this.listCourts(tournamentId);
    const restMinutes = this.getDefaultRestMinutes();
    return detectScheduleConflicts(matches, courts, restMinutes);
  }

  updateMatchSchedule(
    matchId: number,
    rawPayload: unknown
  ): { match: OperationalMatchRecord; conflicts: ScheduleConflictItem[] } {
    const input = updateMatchScheduleSchema.parse(rawPayload);
    const { match: existing } = this.getMatchDetail(matchId);

    if (existing.isBye) {
      throw new DomainValidationError('Cannot schedule a Bye placeholder match.');
    }

    if (input.courtId !== null) {
      const court = this.db
        .prepare('SELECT id, tournament_id FROM courts WHERE id = ?')
        .get(input.courtId) as { id: number; tournament_id: number } | undefined;
      if (!court || court.tournament_id !== existing.tournamentId) {
        throw new DomainValidationError('Selected court does not belong to this tournament.');
      }
    }

    const now = this.nowIso();
    const prevSummary = `${existing.courtName ?? 'No Court'} ${existing.scheduledDate ?? ''} ${existing.scheduledTime ?? ''}`.trim();

    this.db
      .prepare(
        `UPDATE matches
         SET court_id = ?,
             scheduled_date = ?,
             scheduled_time = ?,
             estimated_duration_minutes = COALESCE(?, estimated_duration_minutes),
             umpire_name = COALESCE(?, umpire_name),
             service_judge_name = COALESCE(?, service_judge_name),
             notes = COALESCE(?, notes),
             updated_at = ?
         WHERE id = ?`
      )
      .run(
        input.courtId,
        input.scheduledDate,
        input.scheduledTime,
        input.estimatedDurationMinutes ?? null,
        input.umpireName ?? null,
        input.serviceJudgeName ?? null,
        input.notes ?? null,
        now,
        matchId
      );

    const { match: updated } = this.getMatchDetail(matchId);
    const nextSummary = `${updated.courtName ?? 'No Court'} ${updated.scheduledDate ?? ''} ${updated.scheduledTime ?? ''}`.trim();
    this.recordMatchAudit(matchId, 'schedule_updated', prevSummary, nextSummary);

    const conflicts = this.listScheduleConflicts(existing.tournamentId);
    return { match: updated, conflicts };
  }

  autoScheduleMatches(rawPayload: unknown): AutoScheduleResult {
    const input = autoScheduleSchema.parse(rawPayload);
    const courts = this.listCourts(input.tournamentId);
    const usableCourts = courts.filter((c) => c.isEnabled && c.status !== 'maintenance');
    if (usableCourts.length === 0) {
      throw new DomainValidationError(
        'No active courts available for scheduling. Enable at least one court first.'
      );
    }

    const matches = this.listTournamentMatches(input.tournamentId, { includeByes: false });
    const plan = computeAutoSchedulePlan(matches, courts, {
      startDate: input.startDate,
      startTime: input.startTime,
      endTime: input.endTime,
      matchDurationMinutes: input.matchDurationMinutes,
      restPeriodMinutes: input.restPeriodMinutes,
      onlyUnscheduled: input.onlyUnscheduled,
      categoryIds: input.categoryIds,
    });

    const now = this.nowIso();
    const tx = this.db.transaction(() => {
      const stmt = this.db.prepare(
        `UPDATE matches
         SET court_id = ?,
             scheduled_date = ?,
             scheduled_time = ?,
             estimated_duration_minutes = ?,
             updated_at = ?
         WHERE id = ?`
      );
      for (const a of plan.assignments) {
        stmt.run(
          a.courtId,
          a.scheduledDate,
          a.scheduledTime,
          a.estimatedDurationMinutes,
          now,
          a.matchId
        );
      }
    });
    tx();

    const remainingConflicts = this.listScheduleConflicts(input.tournamentId);
    this.logActivity(
      'success',
      'schedule',
      'Auto-schedule generated',
      `${plan.assignments.length} matches scheduled across ${usableCourts.length} courts (${remainingConflicts.length} conflicts)`
    );

    return {
      scheduledCount: plan.assignments.length,
      unscheduledCount: plan.unscheduledMatchIds.length,
      conflictsRemaining: remainingConflicts.length,
    };
  }

  clearTournamentSchedule(tournamentId: number): { clearedCount: number } {
    const res = this.db
      .prepare(
        `UPDATE matches
         SET court_id = NULL, scheduled_date = NULL, scheduled_time = NULL, updated_at = ?
         WHERE tournament_id = ?
           AND is_bye = 0
           AND status IN ('scheduled', 'postponed')`
      )
      .run(this.nowIso(), tournamentId);

    this.logActivity(
      'warning',
      'schedule',
      'Schedule cleared',
      `${res.changes} unstarted matches cleared`
    );
    return { clearedCount: res.changes };
  }

  // --- Match Lifecycle & Court State Sync ---

  private syncCourtOccupancy(courtId: number | null): void {
    if (!courtId) return;
    const court = this.db
      .prepare('SELECT status FROM courts WHERE id = ?')
      .get(courtId) as { status: CourtStatus } | undefined;
    if (!court || court.status === 'maintenance') return;

    const active = this.db
      .prepare(
        `SELECT id FROM matches WHERE court_id = ? AND status IN ('on_court', 'in_progress') LIMIT 1`
      )
      .get(courtId) as { id: number } | undefined;

    const nextStatus: CourtStatus = active ? 'occupied' : 'available';
    if (court.status !== nextStatus) {
      this.db.prepare('UPDATE courts SET status = ? WHERE id = ?').run(nextStatus, courtId);
    }
  }

  updateMatchStatus(matchId: number, rawPayload: unknown): OperationalMatchRecord {
    const input = updateMatchStatusSchema.parse(rawPayload);
    const { match: existing } = this.getMatchDetail(matchId);

    if (existing.isBye) {
      throw new DomainValidationError('Cannot change status of a Bye match.');
    }

    const targetCourtId = input.courtId !== undefined ? input.courtId : existing.courtId;
    const startingStates: MatchStatus[] = ['on_court', 'in_progress'];

    if (startingStates.includes(input.status)) {
      if (!existing.participantAEntryId || !existing.participantBEntryId) {
        throw new DomainValidationError(
          'Both participants must be determined before placing a match on court.'
        );
      }
      if (targetCourtId) {
        const court = this.db
          .prepare('SELECT * FROM courts WHERE id = ?')
          .get(targetCourtId) as Record<string, unknown> | undefined;
        if (!court || Number(court.tournament_id) !== existing.tournamentId) {
          throw new DomainValidationError('Invalid court selected.');
        }
        if (Number(court.is_enabled) !== 1 || String(court.status) === 'maintenance') {
          throw new DomainValidationError('Selected court is disabled or under maintenance.');
        }
        const otherActive = this.db
          .prepare(
            `SELECT id FROM matches WHERE court_id = ? AND id != ? AND status IN ('on_court', 'in_progress') LIMIT 1`
          )
          .get(targetCourtId, matchId) as { id: number } | undefined;
        if (otherActive) {
          throw new DomainValidationError(
            `${String(court.name)} is currently occupied by another active match.`
          );
        }
      }
    }

    const now = this.nowIso();
    const shouldSetStartedAt =
      (input.status === 'in_progress' || input.status === 'on_court') && !existing.startedAt;

    const tx = this.db.transaction(() => {
      this.db
        .prepare(
          `UPDATE matches
           SET status = ?,
               court_id = ?,
               umpire_name = COALESCE(?, umpire_name),
               service_judge_name = COALESCE(?, service_judge_name),
               notes = COALESCE(?, notes),
               started_at = CASE WHEN ? = 1 THEN ? ELSE started_at END,
               updated_at = ?
           WHERE id = ?`
        )
        .run(
          input.status,
          targetCourtId,
          input.umpireName ?? null,
          input.serviceJudgeName ?? null,
          input.notes ?? null,
          shouldSetStartedAt ? 1 : 0,
          now,
          now,
          matchId
        );

      // Sync old & new court occupancy
      if (existing.courtId && existing.courtId !== targetCourtId) {
        this.syncCourtOccupancy(existing.courtId);
      }
      this.syncCourtOccupancy(targetCourtId);

      // Auto-promote tournament status to in_progress once a match goes live
      if (input.status === 'in_progress') {
        this.db
          .prepare(
            `UPDATE tournaments
             SET status = 'in_progress', updated_at = ?
             WHERE id = ? AND status IN ('draft', 'registration_open', 'registration_closed', 'draw_published')`
          )
          .run(now, existing.tournamentId);
      }

      this.recordMatchAudit(matchId, 'status_changed', existing.status, input.status);
    });
    tx();

    const { match: updated } = this.getMatchDetail(matchId);
    this.logActivity(
      'info',
      'match',
      `Match ${updated.categoryCode} M${updated.matchNumber ?? updated.matchOrder} -> ${input.status}`,
      `${updated.participantAName ?? 'TBD'} vs ${updated.participantBName ?? 'TBD'}`
    );
    return updated;
  }

  // --- Official BWF Score Entry & Progression ---

  submitMatchScore(matchId: number, rawPayload: unknown): OperationalMatchRecord {
    const input = submitMatchScoreSchema.parse(rawPayload);
    const { match: existing } = this.getMatchDetail(matchId);

    if (existing.isBye) {
      throw new DomainValidationError('Cannot enter scores for a Bye match.');
    }

    if (input.outcomeType !== 'abandoned' && (!existing.participantAEntryId || !existing.participantBEntryId)) {
      throw new DomainValidationError(
        'Both participants must be assigned before recording scores.'
      );
    }

    const evaluation = evaluateMatchScore(
      input.games,
      {
        bestOf: existing.matchBestOf,
        pointsToWin: existing.pointsToWin,
        maxPoints: existing.maxPoints,
      },
      {
        outcomeType: input.outcomeType,
        winnerSlot: input.winnerSlot ?? null,
        finalize: input.finalize,
      }
    );

    if (!evaluation.valid) {
      throw new DomainValidationError(evaluation.error ?? 'Invalid badminton score.');
    }

    const winnerEntryId =
      evaluation.winnerSlot === 'A'
        ? existing.participantAEntryId
        : evaluation.winnerSlot === 'B'
          ? existing.participantBEntryId
          : null;
    const loserEntryId =
      evaluation.winnerSlot === 'A'
        ? existing.participantBEntryId
        : evaluation.winnerSlot === 'B'
          ? existing.participantAEntryId
          : null;

    // Guard against changing winner if a downstream match already started/completed
    if (
      input.finalize &&
      existing.winnerEntryId !== null &&
      existing.winnerEntryId !== winnerEntryId
    ) {
      const downstreamIds = [existing.nextMatchId, existing.loserNextMatchId].filter(
        (id): id is number => id !== null
      );
      if (downstreamIds.length > 0) {
        const ph = downstreamIds.map(() => '?').join(',');
        const startedDownstream = this.db
          .prepare(
            `SELECT id, round_label FROM matches
             WHERE id IN (${ph})
               AND status IN ('on_court', 'in_progress', 'completed', 'walkover', 'retired')
             LIMIT 1`
          )
          .get(...downstreamIds) as { id: number; round_label: string } | undefined;
        if (startedDownstream) {
          throw new DomainValidationError(
            `Cannot change winner because downstream match (${startedDownstream.round_label}) has already started or finished.`
          );
        }
      }
    }

    const now = this.nowIso();
    const startedAt = existing.startedAt ?? now;
    const endedAt = input.finalize ? (existing.endedAt ?? now) : null;

    let computedDuration = input.actualDurationMinutes ?? existing.actualDurationMinutes;
    if (input.finalize && computedDuration === null && startedAt && endedAt) {
      const diffMin = Math.max(
        1,
        Math.round((new Date(endedAt).getTime() - new Date(startedAt).getTime()) / 60000)
      );
      computedDuration = Number.isFinite(diffMin) ? diffMin : null;
    }

    const nextStatus: MatchStatus = input.finalize
      ? input.outcomeType === 'walkover'
        ? 'walkover'
        : input.outcomeType === 'retired'
          ? 'retired'
          : input.outcomeType === 'abandoned'
            ? 'abandoned'
            : 'completed'
      : 'in_progress';

    const prevSummary = `${existing.status} | ${existing.scoreSummary ?? 'no score'}`;
    const newSummary = `${nextStatus} | ${evaluation.scoreSummary || 'live'}`;

    const tx = this.db.transaction(() => {
      // Persist game-by-game scores
      this.db.prepare('DELETE FROM match_games WHERE match_id = ?').run(matchId);
      const insertGame = this.db.prepare(
        `INSERT INTO match_games (match_id, game_number, score_a, score_b, winner_slot)
         VALUES (?, ?, ?, ?, ?)`
      );
      for (const g of evaluation.games) {
        insertGame.run(matchId, g.gameNumber, g.scoreA, g.scoreB, g.winnerSlot);
      }

      this.db
        .prepare(
          `UPDATE matches
           SET winner_entry_id = ?,
               status = ?,
               outcome_type = ?,
               outcome_reason = ?,
               score_summary = ?,
               shuttles_used = ?,
               umpire_name = COALESCE(?, umpire_name),
               service_judge_name = COALESCE(?, service_judge_name),
               started_at = ?,
               ended_at = ?,
               actual_duration_minutes = ?,
               notes = COALESCE(?, notes),
               updated_at = ?
           WHERE id = ?`
        )
        .run(
          input.finalize ? winnerEntryId : null,
          nextStatus,
          input.outcomeType,
          input.outcomeReason ?? '',
          evaluation.scoreSummary || null,
          input.shuttlesUsed ?? existing.shuttlesUsed,
          input.umpireName ?? null,
          input.serviceJudgeName ?? null,
          startedAt,
          endedAt,
          computedDuration,
          input.notes ?? null,
          now,
          matchId
        );

      // Propagate bracket advancement when finalized with a winner
      if (input.finalize && winnerEntryId !== null) {
        this.drawService.propagateMatchProgression(matchId, winnerEntryId, loserEntryId, nextStatus);
      }

      // Sync court availability
      this.syncCourtOccupancy(existing.courtId);

      // Ensure tournament is marked in_progress when scoring begins
      this.db
        .prepare(
          `UPDATE tournaments
           SET status = 'in_progress', updated_at = ?
           WHERE id = ? AND status IN ('draft', 'registration_open', 'registration_closed', 'draw_published')`
        )
        .run(now, existing.tournamentId);

      this.recordMatchAudit(
        matchId,
        input.finalize ? 'score_finalized' : 'score_live_saved',
        prevSummary,
        newSummary,
        input.actor ?? 'Administrator'
      );
    });
    tx();

    const { match: updated } = this.getMatchDetail(matchId);
    if (input.finalize) {
      this.logActivity(
        'success',
        'match',
        `Match completed: ${updated.categoryCode} M${updated.matchNumber ?? updated.matchOrder}`,
        `${updated.participantAName ?? 'TBD'} vs ${updated.participantBName ?? 'TBD'} (${updated.scoreSummary ?? nextStatus})`
      );
    }

    return updated;
  }

  // --- Live Control Center ---

  getLiveControlOverview(tournamentId: number): LiveControlOverview {
    const courts = this.listCourts(tournamentId);
    const matches = this.listTournamentMatches(tournamentId, { includeByes: false });
    const conflicts = detectScheduleConflicts(matches, courts, this.getDefaultRestMinutes());

    const activeStatuses: MatchStatus[] = ['in_progress', 'on_court', 'called'];
    const finishedStatuses: MatchStatus[] = ['completed', 'walkover', 'retired', 'abandoned'];

    const courtCards = courts.map((court) => {
      const courtMatches = matches.filter((m) => m.courtId === court.id);
      const activeMatch =
        courtMatches.find((m) => m.status === 'in_progress') ??
        courtMatches.find((m) => m.status === 'on_court') ??
        courtMatches.find((m) => m.status === 'called') ??
        null;

      const nextMatch =
        courtMatches.find(
          (m) =>
            m.id !== activeMatch?.id &&
            m.status === 'scheduled' &&
            m.participantAEntryId !== null &&
            m.participantBEntryId !== null
        ) ?? null;

      return { court, activeMatch, nextMatch };
    });

    const readyQueue = matches.filter(
      (m) =>
        (m.status === 'scheduled' || m.status === 'called') &&
        m.participantAEntryId !== null &&
        m.participantBEntryId !== null
    );

    const inProgressCount = matches.filter((m) =>
      activeStatuses.includes(m.status)
    ).length;
    const completedCount = matches.filter((m) =>
      finishedStatuses.includes(m.status)
    ).length;
    const pendingCount = matches.length - inProgressCount - completedCount;

    return {
      tournamentId,
      courts: courtCards,
      readyQueue,
      inProgressCount,
      completedCount,
      pendingCount,
      conflicts,
    };
  }
}
