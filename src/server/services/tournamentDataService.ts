import type { DatabaseManager } from '../db/database';
import type {
  CategoryRecord,
  ClubRecord,
  CompetitionFormat,
  CreateEntryPayload,
  CsvImportSummary,
  EntryRecord,
  EntryType,
  EventType,
  GenderCode,
  GenderRestriction,
  PaymentStatus,
  PlayerHistoryItem,
  PlayerRecord,
  RegistrationStatus,
  SeedingRule,
  TeamRecord,
  TeamRosterMember,
  TournamentRecord,
  TournamentStatus,
  UpdateEntryPayload,
  UpsertCategoryPayload,
  UpsertClubPayload,
  UpsertPlayerPayload,
  UpsertTeamPayload,
  UpsertTournamentPayload,
} from '../../shared/types';
import {
  createEntrySchema,
  csvImportPlayersSchema,
  updateEntrySchema,
  upsertCategorySchema,
  upsertClubSchema,
  upsertPlayerSchema,
  upsertTeamSchema,
  upsertTournamentSchema,
} from '../../shared/validation';
import {
  formatCsv,
  parseCsvRows,
  validateEntryEligibility,
  type EligibilityPlayerInfo,
} from './eligibility';

export class DomainValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DomainValidationError';
  }
}

const STANDARD_CATEGORY_PRESETS: Array<{
  code: string;
  name: string;
  eventType: EventType;
  genderRestriction: GenderRestriction;
}> = [
  { code: 'MS', name: "Tunggal Putra (Men's Singles)", eventType: 'MS', genderRestriction: 'M' },
  { code: 'WS', name: "Tunggal Putri (Women's Singles)", eventType: 'WS', genderRestriction: 'F' },
  { code: 'MD', name: "Ganda Putra (Men's Doubles)", eventType: 'MD', genderRestriction: 'M' },
  { code: 'WD', name: "Ganda Putri (Women's Doubles)", eventType: 'WD', genderRestriction: 'F' },
  { code: 'XD', name: 'Ganda Campuran (Mixed Doubles)', eventType: 'XD', genderRestriction: 'mixed' },
];

export class TournamentDataService {
  constructor(private readonly dbManager: DatabaseManager) {}

  // ==================== TOURNAMENTS ====================

  public listTournaments(includeArchived = true): TournamentRecord[] {
    const db = this.dbManager.getConnection();
    const whereClause = includeArchived ? '' : `WHERE t.status != 'archived'`;
    const rows = db
      .prepare(
        `SELECT
           t.*,
           (SELECT COUNT(*) FROM categories c WHERE c.tournament_id = t.id) AS category_count,
           (SELECT COUNT(*) FROM entries e WHERE e.tournament_id = t.id) AS entry_count,
           (SELECT COUNT(*) FROM courts ct WHERE ct.tournament_id = t.id) AS court_count,
           (SELECT COUNT(*) FROM matches m WHERE m.tournament_id = t.id) AS match_count
         FROM tournaments t
         ${whereClause}
         ORDER BY
           CASE t.status
             WHEN 'in_progress' THEN 1
             WHEN 'draw_published' THEN 2
             WHEN 'registration_open' THEN 3
             WHEN 'registration_closed' THEN 4
             WHEN 'draft' THEN 5
             WHEN 'completed' THEN 6
             ELSE 7
           END,
           t.start_date DESC,
           t.id DESC`
      )
      .all() as Array<Record<string, unknown>>;

    return rows.map((r) => this.mapTournamentRow(r));
  }

  public getTournament(id: number): TournamentRecord | null {
    const db = this.dbManager.getConnection();
    const row = db
      .prepare(
        `SELECT
           t.*,
           (SELECT COUNT(*) FROM categories c WHERE c.tournament_id = t.id) AS category_count,
           (SELECT COUNT(*) FROM entries e WHERE e.tournament_id = t.id) AS entry_count,
           (SELECT COUNT(*) FROM courts ct WHERE ct.tournament_id = t.id) AS court_count,
           (SELECT COUNT(*) FROM matches m WHERE m.tournament_id = t.id) AS match_count
         FROM tournaments t
         WHERE t.id = ?`
      )
      .get(id) as Record<string, unknown> | undefined;

    return row ? this.mapTournamentRow(row) : null;
  }

  public createTournament(rawInput: unknown): TournamentRecord {
    const parsed: UpsertTournamentPayload = upsertTournamentSchema.parse(rawInput);
    const db = this.dbManager.getConnection();

    const settings = db
      .prepare(
        `SELECT default_court_count, default_court_open_time, default_court_close_time
         FROM app_settings WHERE id = 1`
      )
      .get() as {
      default_court_count: number;
      default_court_open_time: string;
      default_court_close_time: string;
    };

    const createdId = db.transaction(() => {
      const info = db
        .prepare(
          `INSERT INTO tournaments (
             name, logo_data_url, organizer, director, referee, venue, city, country,
             start_date, end_date, registration_open_date, registration_close_date,
             description, contact_info, website, regulations, status
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          parsed.name,
          parsed.logoDataUrl ?? null,
          parsed.organizer,
          parsed.director,
          parsed.referee,
          parsed.venue,
          parsed.city,
          parsed.country,
          parsed.startDate,
          parsed.endDate,
          parsed.registrationOpenDate,
          parsed.registrationCloseDate,
          parsed.description,
          parsed.contactInfo,
          parsed.website,
          parsed.regulations,
          parsed.status
        );

      const tournamentId = Number(info.lastInsertRowid);

      // Provision default courts from application settings so venue capacity is immediately ready
      const courtStmt = db.prepare(
        `INSERT INTO courts (tournament_id, court_number, name, is_enabled, open_time, close_time, status)
         VALUES (?, ?, ?, 1, ?, ?, 'available')`
      );
      const count = Math.max(1, settings?.default_court_count ?? 4);
      const openTime = settings?.default_court_open_time ?? '08:00';
      const closeTime = settings?.default_court_close_time ?? '20:00';
      for (let i = 1; i <= count; i += 1) {
        courtStmt.run(tournamentId, i, `Lapangan ${i}`, openTime, closeTime);
      }

      this.dbManager.logActivity(
        'success',
        'tournament',
        'Tournament created',
        `${parsed.name} (${parsed.startDate} – ${parsed.endDate}) · ${count} courts initialized`
      );

      return tournamentId;
    })();

    return this.getTournament(createdId)!;
  }

  public updateTournament(id: number, rawInput: unknown): TournamentRecord {
    const existing = this.getTournament(id);
    if (!existing) throw new DomainValidationError('Tournament not found.');
    const parsed: UpsertTournamentPayload = upsertTournamentSchema.parse(rawInput);
    const db = this.dbManager.getConnection();

    db.transaction(() => {
      db.prepare(
        `UPDATE tournaments
         SET name = ?, logo_data_url = ?, organizer = ?, director = ?, referee = ?,
             venue = ?, city = ?, country = ?, start_date = ?, end_date = ?,
             registration_open_date = ?, registration_close_date = ?,
             description = ?, contact_info = ?, website = ?, regulations = ?, status = ?,
             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ?`
      ).run(
        parsed.name,
        parsed.logoDataUrl ?? existing.logoDataUrl,
        parsed.organizer,
        parsed.director,
        parsed.referee,
        parsed.venue,
        parsed.city,
        parsed.country,
        parsed.startDate,
        parsed.endDate,
        parsed.registrationOpenDate,
        parsed.registrationCloseDate,
        parsed.description,
        parsed.contactInfo,
        parsed.website,
        parsed.regulations,
        parsed.status,
        id
      );

      this.dbManager.logActivity(
        'info',
        'tournament',
        'Tournament updated',
        `${parsed.name} · Status: ${parsed.status}`
      );
    })();

    return this.getTournament(id)!;
  }

  public duplicateTournament(sourceId: number): TournamentRecord {
    const source = this.getTournament(sourceId);
    if (!source) throw new DomainValidationError('Source tournament not found.');
    const db = this.dbManager.getConnection();

    const newId = db.transaction(() => {
      const copyName = `${source.name} (Salinan)`;
      const info = db
        .prepare(
          `INSERT INTO tournaments (
             name, logo_data_url, organizer, director, referee, venue, city, country,
             start_date, end_date, registration_open_date, registration_close_date,
             description, contact_info, website, regulations, status
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft')`
        )
        .run(
          copyName,
          source.logoDataUrl,
          source.organizer,
          source.director,
          source.referee,
          source.venue,
          source.city,
          source.country,
          source.startDate,
          source.endDate,
          source.registrationOpenDate,
          source.registrationCloseDate,
          source.description,
          source.contactInfo,
          source.website,
          source.regulations
        );

      const targetId = Number(info.lastInsertRowid);

      // Copy categories (reset draw_published = 0)
      db.prepare(
        `INSERT INTO categories (
           tournament_id, code, name, event_type, division, competition_format, seeding_rule,
           min_entries, max_entries, min_age, max_age, gender_restriction, entry_fee,
           qualifiers_per_group, group_count, third_place_playoff, match_best_of,
           points_to_win, max_points, draw_published
         )
         SELECT
           ?, code, name, event_type, division, competition_format, seeding_rule,
           min_entries, max_entries, min_age, max_age, gender_restriction, entry_fee,
           qualifiers_per_group, group_count, third_place_playoff, match_best_of,
           points_to_win, max_points, 0
         FROM categories WHERE tournament_id = ?`
      ).run(targetId, sourceId);

      // Copy courts
      db.prepare(
        `INSERT INTO courts (tournament_id, court_number, name, is_enabled, open_time, close_time, status)
         SELECT ?, court_number, name, is_enabled, open_time, close_time, 'available'
         FROM courts WHERE tournament_id = ?`
      ).run(targetId, sourceId);

      this.dbManager.logActivity(
        'info',
        'tournament',
        'Tournament duplicated',
        `Created "${copyName}" from "${source.name}"`
      );

      return targetId;
    })();

    return this.getTournament(newId)!;
  }

  public setTournamentStatus(id: number, status: TournamentStatus): TournamentRecord {
    const existing = this.getTournament(id);
    if (!existing) throw new DomainValidationError('Tournament not found.');
    const db = this.dbManager.getConnection();

    db.transaction(() => {
      db.prepare(
        `UPDATE tournaments
         SET status = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ?`
      ).run(status, id);

      this.dbManager.logActivity(
        'info',
        'tournament',
        status === 'archived' ? 'Tournament archived' : 'Tournament status updated',
        `${existing.name}: ${existing.status} → ${status}`
      );
    })();

    return this.getTournament(id)!;
  }

  public deleteTournament(id: number): { deleted: boolean } {
    const existing = this.getTournament(id);
    if (!existing) throw new DomainValidationError('Tournament not found.');
    const db = this.dbManager.getConnection();

    if (existing.matchCount > 0) {
      throw new DomainValidationError(
        `Cannot delete "${existing.name}" because ${existing.matchCount} match records exist. Archive it instead.`
      );
    }

    if (existing.entryCount > 0) {
      throw new DomainValidationError(
        `Cannot delete "${existing.name}" while ${existing.entryCount} participant entries are still registered. Remove entries or archive the tournament instead.`
      );
    }

    db.transaction(() => {
      db.prepare('DELETE FROM tournaments WHERE id = ?').run(id);
      this.dbManager.logActivity('warning', 'tournament', 'Tournament deleted', existing.name);
    })();

    return { deleted: true };
  }

  // ==================== CATEGORIES ====================

  public listCategories(tournamentId: number): CategoryRecord[] {
    const db = this.dbManager.getConnection();
    const rows = db
      .prepare(
        `SELECT
           c.*,
           (SELECT COUNT(*) FROM entries e WHERE e.category_id = c.id) AS entry_count,
           (SELECT COUNT(*) FROM entries e WHERE e.category_id = c.id AND e.registration_status = 'confirmed') AS confirmed_entry_count
         FROM categories c
         WHERE c.tournament_id = ?
         ORDER BY c.code ASC`
      )
      .all(tournamentId) as Array<Record<string, unknown>>;

    return rows.map((r) => this.mapCategoryRow(r));
  }

  public getCategory(id: number): CategoryRecord | null {
    const db = this.dbManager.getConnection();
    const row = db
      .prepare(
        `SELECT
           c.*,
           (SELECT COUNT(*) FROM entries e WHERE e.category_id = c.id) AS entry_count,
           (SELECT COUNT(*) FROM entries e WHERE e.category_id = c.id AND e.registration_status = 'confirmed') AS confirmed_entry_count
         FROM categories c
         WHERE c.id = ?`
      )
      .get(id) as Record<string, unknown> | undefined;

    return row ? this.mapCategoryRow(row) : null;
  }

  public createCategory(rawInput: unknown): CategoryRecord {
    const parsed: UpsertCategoryPayload = upsertCategorySchema.parse(rawInput);
    const db = this.dbManager.getConnection();

    const tournament = this.getTournament(parsed.tournamentId);
    if (!tournament) throw new DomainValidationError('Selected tournament does not exist.');

    const dup = db
      .prepare('SELECT id FROM categories WHERE tournament_id = ? AND code = ?')
      .get(parsed.tournamentId, parsed.code);
    if (dup) {
      throw new DomainValidationError(
        `Category code "${parsed.code}" already exists in this tournament.`
      );
    }

    const id = db.transaction(() => {
      const info = db
        .prepare(
          `INSERT INTO categories (
             tournament_id, code, name, event_type, division, competition_format, seeding_rule,
             min_entries, max_entries, min_age, max_age, gender_restriction, entry_fee,
             qualifiers_per_group, group_count, third_place_playoff, match_best_of,
             points_to_win, max_points
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          parsed.tournamentId,
          parsed.code,
          parsed.name,
          parsed.eventType,
          parsed.division,
          parsed.competitionFormat,
          parsed.seedingRule,
          parsed.minEntries,
          parsed.maxEntries,
          parsed.minAge,
          parsed.maxAge,
          parsed.genderRestriction,
          parsed.entryFee,
          parsed.qualifiersPerGroup,
          parsed.groupCount,
          parsed.thirdPlacePlayoff ? 1 : 0,
          parsed.matchBestOf,
          parsed.pointsToWin,
          parsed.maxPoints
        );

      this.dbManager.logActivity(
        'success',
        'category',
        'Category added',
        `${parsed.code} — ${parsed.name} (${tournament.name})`
      );
      return Number(info.lastInsertRowid);
    })();

    return this.getCategory(id)!;
  }

  public createStandardCategories(tournamentId: number): CategoryRecord[] {
    const tournament = this.getTournament(tournamentId);
    if (!tournament) throw new DomainValidationError('Tournament not found.');
    const db = this.dbManager.getConnection();

    const settings = db
      .prepare(
        `SELECT default_match_best_of, default_points_to_win, default_max_points
         FROM app_settings WHERE id = 1`
      )
      .get() as {
      default_match_best_of: number;
      default_points_to_win: number;
      default_max_points: number;
    };

    db.transaction(() => {
      const stmt = db.prepare(
        `INSERT OR IGNORE INTO categories (
           tournament_id, code, name, event_type, division, competition_format, seeding_rule,
           min_entries, max_entries, gender_restriction, entry_fee,
           qualifiers_per_group, group_count, third_place_playoff,
           match_best_of, points_to_win, max_points
         ) VALUES (?, ?, ?, ?, 'Open', 'single_elimination', 'standard', 2, 64, ?, 0, 2, 1, 0, ?, ?, ?)`
      );

      let added = 0;
      for (const preset of STANDARD_CATEGORY_PRESETS) {
        const res = stmt.run(
          tournamentId,
          preset.code,
          preset.name,
          preset.eventType,
          preset.genderRestriction,
          settings?.default_match_best_of ?? 3,
          settings?.default_points_to_win ?? 21,
          settings?.default_max_points ?? 30
        );
        if (res.changes > 0) added += 1;
      }

      if (added > 0) {
        this.dbManager.logActivity(
          'success',
          'category',
          'Standard categories initialized',
          `Added ${added} standard events (MS/WS/MD/WD/XD) to ${tournament.name}`
        );
      }
    })();

    return this.listCategories(tournamentId);
  }

  public updateCategory(id: number, rawInput: unknown): CategoryRecord {
    const existing = this.getCategory(id);
    if (!existing) throw new DomainValidationError('Category not found.');
    const parsed: UpsertCategoryPayload = upsertCategorySchema.parse(rawInput);
    const db = this.dbManager.getConnection();

    if (existing.drawPublished && parsed.competitionFormat !== existing.competitionFormat) {
      throw new DomainValidationError(
        'Cannot change competition format after a draw has been published.'
      );
    }

    const dup = db
      .prepare('SELECT id FROM categories WHERE tournament_id = ? AND code = ? AND id != ?')
      .get(existing.tournamentId, parsed.code, id);
    if (dup) {
      throw new DomainValidationError(`Category code "${parsed.code}" is already in use.`);
    }

    db.transaction(() => {
      db.prepare(
        `UPDATE categories
         SET code = ?, name = ?, event_type = ?, division = ?, competition_format = ?,
             seeding_rule = ?, min_entries = ?, max_entries = ?, min_age = ?, max_age = ?,
             gender_restriction = ?, entry_fee = ?, qualifiers_per_group = ?, group_count = ?,
             third_place_playoff = ?, match_best_of = ?, points_to_win = ?, max_points = ?
         WHERE id = ?`
      ).run(
        parsed.code,
        parsed.name,
        parsed.eventType,
        parsed.division,
        parsed.competitionFormat,
        parsed.seedingRule,
        parsed.minEntries,
        parsed.maxEntries,
        parsed.minAge,
        parsed.maxAge,
        parsed.genderRestriction,
        parsed.entryFee,
        parsed.qualifiersPerGroup,
        parsed.groupCount,
        parsed.thirdPlacePlayoff ? 1 : 0,
        parsed.matchBestOf,
        parsed.pointsToWin,
        parsed.maxPoints,
        id
      );

      this.dbManager.logActivity('info', 'category', 'Category updated', `${parsed.code} — ${parsed.name}`);
    })();

    return this.getCategory(id)!;
  }

  public deleteCategory(id: number): { deleted: boolean } {
    const existing = this.getCategory(id);
    if (!existing) throw new DomainValidationError('Category not found.');
    const db = this.dbManager.getConnection();

    if (existing.entryCount > 0) {
      throw new DomainValidationError(
        `Cannot delete category "${existing.code}" because ${existing.entryCount} entries are registered.`
      );
    }

    const matchCount = (
      db.prepare('SELECT COUNT(*) AS cnt FROM matches WHERE category_id = ?').get(id) as {
        cnt: number;
      }
    ).cnt;
    if (matchCount > 0) {
      throw new DomainValidationError(
        `Cannot delete category "${existing.code}" because ${matchCount} matches exist.`
      );
    }

    db.transaction(() => {
      db.prepare('DELETE FROM categories WHERE id = ?').run(id);
      this.dbManager.logActivity('warning', 'category', 'Category deleted', `${existing.code} — ${existing.name}`);
    })();

    return { deleted: true };
  }

  // ==================== CLUBS ====================

  public listClubs(): ClubRecord[] {
    const db = this.dbManager.getConnection();
    const rows = db
      .prepare(
        `SELECT c.*, (SELECT COUNT(*) FROM players p WHERE p.club_id = c.id) AS player_count
         FROM clubs c
         ORDER BY c.name ASC`
      )
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapClubRow(r));
  }

  public createClub(rawInput: unknown): ClubRecord {
    const parsed: UpsertClubPayload = upsertClubSchema.parse(rawInput);
    const db = this.dbManager.getConnection();

    const dup = db
      .prepare('SELECT id FROM clubs WHERE LOWER(name) = LOWER(?)')
      .get(parsed.name);
    if (dup) {
      throw new DomainValidationError(`Club "${parsed.name}" already exists.`);
    }

    const id = db.transaction(() => {
      const info = db
        .prepare(
          `INSERT INTO clubs (name, short_code, city, country, contact_person, phone, email)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          parsed.name,
          parsed.shortCode,
          parsed.city,
          parsed.country,
          parsed.contactPerson,
          parsed.phone,
          parsed.email
        );

      this.dbManager.logActivity('success', 'club', 'Club registered', parsed.name);
      return Number(info.lastInsertRowid);
    })();

    const row = db
      .prepare(
        `SELECT c.*, (SELECT COUNT(*) FROM players p WHERE p.club_id = c.id) AS player_count
         FROM clubs c WHERE c.id = ?`
      )
      .get(id) as Record<string, unknown>;
    return this.mapClubRow(row);
  }

  public updateClub(id: number, rawInput: unknown): ClubRecord {
    const parsed: UpsertClubPayload = upsertClubSchema.parse(rawInput);
    const db = this.dbManager.getConnection();
    const existing = db.prepare('SELECT id FROM clubs WHERE id = ?').get(id);
    if (!existing) throw new DomainValidationError('Club not found.');

    const dup = db
      .prepare('SELECT id FROM clubs WHERE LOWER(name) = LOWER(?) AND id != ?')
      .get(parsed.name, id);
    if (dup) throw new DomainValidationError(`Club "${parsed.name}" already exists.`);

    db.transaction(() => {
      db.prepare(
        `UPDATE clubs
         SET name = ?, short_code = ?, city = ?, country = ?, contact_person = ?,
             phone = ?, email = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ?`
      ).run(
        parsed.name,
        parsed.shortCode,
        parsed.city,
        parsed.country,
        parsed.contactPerson,
        parsed.phone,
        parsed.email,
        id
      );
      this.dbManager.logActivity('info', 'club', 'Club updated', parsed.name);
    })();

    const row = db
      .prepare(
        `SELECT c.*, (SELECT COUNT(*) FROM players p WHERE p.club_id = c.id) AS player_count
         FROM clubs c WHERE c.id = ?`
      )
      .get(id) as Record<string, unknown>;
    return this.mapClubRow(row);
  }

  public deleteClub(id: number): { deleted: boolean } {
    const db = this.dbManager.getConnection();
    const existing = db.prepare('SELECT name FROM clubs WHERE id = ?').get(id) as
      | { name: string }
      | undefined;
    if (!existing) throw new DomainValidationError('Club not found.');

    db.transaction(() => {
      db.prepare('DELETE FROM clubs WHERE id = ?').run(id);
      this.dbManager.logActivity('warning', 'club', 'Club deleted', existing.name);
    })();
    return { deleted: true };
  }

  // ==================== PLAYERS ====================

  public listPlayers(): PlayerRecord[] {
    const db = this.dbManager.getConnection();
    const rows = db
      .prepare(
        `SELECT
           p.*,
           c.name AS club_name,
           (SELECT COUNT(*) FROM entries e WHERE e.player_a_id = p.id OR e.player_b_id = p.id) AS entry_count
         FROM players p
         LEFT JOIN clubs c ON c.id = p.club_id
         ORDER BY p.full_name ASC`
      )
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapPlayerRow(r));
  }

  public getPlayer(id: number): PlayerRecord | null {
    const db = this.dbManager.getConnection();
    const row = db
      .prepare(
        `SELECT
           p.*,
           c.name AS club_name,
           (SELECT COUNT(*) FROM entries e WHERE e.player_a_id = p.id OR e.player_b_id = p.id) AS entry_count
         FROM players p
         LEFT JOIN clubs c ON c.id = p.club_id
         WHERE p.id = ?`
      )
      .get(id) as Record<string, unknown> | undefined;
    return row ? this.mapPlayerRow(row) : null;
  }

  public createPlayer(rawInput: unknown): PlayerRecord {
    const parsed: UpsertPlayerPayload = upsertPlayerSchema.parse(rawInput);
    const db = this.dbManager.getConnection();

    const id = db.transaction(() => {
      const code = parsed.playerCode?.trim() || this.generateNextPlayerCode();
      const dupCode = db.prepare('SELECT id FROM players WHERE player_code = ?').get(code);
      if (dupCode) {
        throw new DomainValidationError(`Player ID "${code}" is already registered.`);
      }

      // Duplicate check by full name + date of birth
      if (parsed.dateOfBirth) {
        const dupPerson = db
          .prepare('SELECT id FROM players WHERE LOWER(full_name) = LOWER(?) AND date_of_birth = ?')
          .get(parsed.fullName, parsed.dateOfBirth);
        if (dupPerson) {
          throw new DomainValidationError(
            `Player "${parsed.fullName}" (${parsed.dateOfBirth}) already exists in the player database.`
          );
        }
      }

      const info = db
        .prepare(
          `INSERT INTO players (
             player_code, full_name, gender, date_of_birth, club_id, team_name,
             city, country, phone, email, membership_number, photo_data_url, status
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          code,
          parsed.fullName,
          parsed.gender,
          parsed.dateOfBirth,
          parsed.clubId,
          parsed.teamName,
          parsed.city,
          parsed.country,
          parsed.phone,
          parsed.email,
          parsed.membershipNumber,
          parsed.photoDataUrl ?? null,
          parsed.status
        );

      this.dbManager.logActivity('success', 'player', 'Player added', `${code} — ${parsed.fullName}`);
      return Number(info.lastInsertRowid);
    })();

    return this.getPlayer(id)!;
  }

  public updatePlayer(id: number, rawInput: unknown): PlayerRecord {
    const existing = this.getPlayer(id);
    if (!existing) throw new DomainValidationError('Player not found.');
    const parsed: UpsertPlayerPayload = upsertPlayerSchema.parse(rawInput);
    const db = this.dbManager.getConnection();

    const code = parsed.playerCode?.trim() || existing.playerCode;
    const dupCode = db
      .prepare('SELECT id FROM players WHERE player_code = ? AND id != ?')
      .get(code, id);
    if (dupCode) {
      throw new DomainValidationError(`Player ID "${code}" is already assigned to another player.`);
    }

    // Notice: updating a player profile deliberately does NOT overwrite historical tournament entry snapshots
    db.transaction(() => {
      db.prepare(
        `UPDATE players
         SET player_code = ?, full_name = ?, gender = ?, date_of_birth = ?, club_id = ?,
             team_name = ?, city = ?, country = ?, phone = ?, email = ?,
             membership_number = ?, photo_data_url = ?, status = ?,
             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ?`
      ).run(
        code,
        parsed.fullName,
        parsed.gender,
        parsed.dateOfBirth,
        parsed.clubId,
        parsed.teamName,
        parsed.city,
        parsed.country,
        parsed.phone,
        parsed.email,
        parsed.membershipNumber,
        parsed.photoDataUrl ?? existing.photoDataUrl,
        parsed.status,
        id
      );

      this.dbManager.logActivity('info', 'player', 'Player profile updated', `${code} — ${parsed.fullName}`);
    })();

    return this.getPlayer(id)!;
  }

  public deletePlayer(id: number): { deleted: boolean } {
    const existing = this.getPlayer(id);
    if (!existing) throw new DomainValidationError('Player not found.');
    if (existing.entryCount > 0) {
      throw new DomainValidationError(
        `Cannot delete "${existing.fullName}" because the player is referenced in ${existing.entryCount} tournament registrations.`
      );
    }

    const db = this.dbManager.getConnection();
    db.transaction(() => {
      db.prepare('DELETE FROM players WHERE id = ?').run(id);
      this.dbManager.logActivity(
        'warning',
        'player',
        'Player removed',
        `${existing.playerCode} — ${existing.fullName}`
      );
    })();
    return { deleted: true };
  }

  public getPlayerHistory(playerId: number): PlayerHistoryItem[] {
    const db = this.dbManager.getConnection();
    const rows = db
      .prepare(
        `SELECT
           e.id AS entry_id,
           t.id AS tournament_id,
           t.name AS tournament_name,
           t.start_date AS tournament_start_date,
           t.status AS tournament_status,
           c.code AS category_code,
           c.name AS category_name,
           e.entry_type,
           e.display_name AS display_name_snapshot,
           e.club_name_snapshot,
           e.seed_number,
           e.registration_status,
           e.payment_status
         FROM entries e
         INNER JOIN tournaments t ON t.id = e.tournament_id
         INNER JOIN categories c ON c.id = e.category_id
         WHERE e.player_a_id = ? OR e.player_b_id = ?
         ORDER BY t.start_date DESC, e.id DESC`
      )
      .all(playerId, playerId) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      entryId: Number(r.entry_id),
      tournamentId: Number(r.tournament_id),
      tournamentName: String(r.tournament_name),
      tournamentStartDate: String(r.tournament_start_date),
      tournamentStatus: r.tournament_status as TournamentStatus,
      categoryCode: String(r.category_code),
      categoryName: String(r.category_name),
      entryType: r.entry_type as EntryType,
      displayNameSnapshot: String(r.display_name_snapshot),
      clubNameSnapshot: String(r.club_name_snapshot ?? ''),
      seedNumber: r.seed_number !== null ? Number(r.seed_number) : null,
      registrationStatus: r.registration_status as RegistrationStatus,
      paymentStatus: r.payment_status as PaymentStatus,
    }));
  }

  public importPlayersCsv(rawInput: unknown): CsvImportSummary {
    const { csvText } = csvImportPlayersSchema.parse(rawInput);
    const rows = parseCsvRows(csvText);
    if (rows.length < 2) {
      throw new DomainValidationError(
        'CSV file must contain a header row and at least one player data row.'
      );
    }

    const headerMap = new Map<string, number>();
    rows[0].forEach((header, idx) => {
      headerMap.set(header.toLowerCase().replace(/[^a-z0-9]/g, ''), idx);
    });

    const getCol = (row: string[], ...aliases: string[]): string => {
      for (const alias of aliases) {
        const idx = headerMap.get(alias);
        if (idx !== undefined && row[idx] !== undefined) {
          return row[idx].trim();
        }
      }
      return '';
    };

    const db = this.dbManager.getConnection();
    const summary: CsvImportSummary = {
      totalRows: rows.length - 1,
      importedCount: 0,
      skippedDuplicates: 0,
      errors: [],
    };

    db.transaction(() => {
      for (let i = 1; i < rows.length; i += 1) {
        const row = rows[i];
        const rowNumber = i + 1;
        const fullName = getCol(row, 'fullname', 'name', 'nama', 'namalengkap');
        const rawGender = getCol(row, 'gender', 'jeniskelamin', 'sex').toUpperCase();
        const gender: GenderCode | null =
          rawGender === 'M' || rawGender === 'MALE' || rawGender === 'L' || rawGender === 'LAKI-LAKI'
            ? 'M'
            : rawGender === 'F' || rawGender === 'FEMALE' || rawGender === 'P' || rawGender === 'PEREMPUAN'
              ? 'F'
              : null;

        if (!fullName || fullName.length < 2) {
          summary.errors.push({ rowNumber, message: 'Missing or invalid full name.' });
          continue;
        }
        if (!gender) {
          summary.errors.push({ rowNumber, message: `Invalid gender "${rawGender}" (use M or F).` });
          continue;
        }

        const dateOfBirth = getCol(row, 'dateofbirth', 'dob', 'tanggallahir') || null;
        if (dateOfBirth && !/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)) {
          summary.errors.push({
            rowNumber,
            message: `Invalid date of birth "${dateOfBirth}" (use YYYY-MM-DD).`,
          });
          continue;
        }

        const playerCode = getCol(row, 'playercode', 'id', 'kodepemain');
        const clubName = getCol(row, 'club', 'klub', 'clubname');
        const city = getCol(row, 'city', 'kota');
        const country = getCol(row, 'country', 'negara') || 'Indonesia';
        const phone = getCol(row, 'phone', 'telepon', 'hp');
        const email = getCol(row, 'email');
        const membershipNumber = getCol(row, 'membershipnumber', 'noanggota', 'pbsiid');

        // Duplicate detection
        if (playerCode) {
          const existsCode = db
            .prepare('SELECT id FROM players WHERE player_code = ?')
            .get(playerCode);
          if (existsCode) {
            summary.skippedDuplicates += 1;
            continue;
          }
        }
        const existsPerson = dateOfBirth
          ? db
              .prepare('SELECT id FROM players WHERE LOWER(full_name) = LOWER(?) AND date_of_birth = ?')
              .get(fullName, dateOfBirth)
          : db
              .prepare('SELECT id FROM players WHERE LOWER(full_name) = LOWER(?) AND gender = ?')
              .get(fullName, gender);

        if (existsPerson) {
          summary.skippedDuplicates += 1;
          continue;
        }

        let clubId: number | null = null;
        if (clubName) {
          const foundClub = db
            .prepare('SELECT id FROM clubs WHERE LOWER(name) = LOWER(?)')
            .get(clubName) as { id: number } | undefined;
          if (foundClub) {
            clubId = foundClub.id;
          } else {
            const clubInfo = db
              .prepare('INSERT INTO clubs (name, short_code, city, country) VALUES (?, ?, ?, ?)')
              .run(clubName, clubName.slice(0, 4).toUpperCase(), city, country);
            clubId = Number(clubInfo.lastInsertRowid);
          }
        }

        const assignedCode = playerCode || this.generateNextPlayerCode();
        db.prepare(
          `INSERT INTO players (
             player_code, full_name, gender, date_of_birth, club_id, city, country,
             phone, email, membership_number, status
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed')`
        ).run(
          assignedCode,
          fullName,
          gender,
          dateOfBirth,
          clubId,
          city,
          country,
          phone,
          email,
          membershipNumber
        );
        summary.importedCount += 1;
      }

      this.dbManager.logActivity(
        'info',
        'player',
        'CSV player import completed',
        `Imported ${summary.importedCount}, skipped ${summary.skippedDuplicates} duplicates, ${summary.errors.length} errors`
      );
    })();

    return summary;
  }

  public exportPlayersCsv(): string {
    const players = this.listPlayers();
    return formatCsv(
      [
        'player_code',
        'full_name',
        'gender',
        'date_of_birth',
        'club',
        'city',
        'country',
        'phone',
        'email',
        'membership_number',
        'status',
      ],
      players.map((p) => [
        p.playerCode,
        p.fullName,
        p.gender,
        p.dateOfBirth ?? '',
        p.clubName ?? '',
        p.city,
        p.country,
        p.phone,
        p.email,
        p.membershipNumber,
        p.status,
      ])
    );
  }

  // ==================== TEAMS ====================

  public listTeams(tournamentId: number): TeamRecord[] {
    const db = this.dbManager.getConnection();
    const rows = db
      .prepare(
        `SELECT t.*, c.name AS club_name
         FROM teams t
         LEFT JOIN clubs c ON c.id = t.club_id
         WHERE t.tournament_id = ?
         ORDER BY t.name ASC`
      )
      .all(tournamentId) as Array<Record<string, unknown>>;

    return rows.map((row) => {
      const teamId = Number(row.id);
      const rosterRows = db
        .prepare(
          `SELECT r.player_id, p.player_code, p.full_name, p.gender, r.role
           FROM team_roster r
           INNER JOIN players p ON p.id = r.player_id
           WHERE r.team_id = ?
           ORDER BY p.full_name ASC`
        )
        .all(teamId) as Array<Record<string, unknown>>;

      const roster: TeamRosterMember[] = rosterRows.map((rr) => ({
        playerId: Number(rr.player_id),
        playerCode: String(rr.player_code),
        fullName: String(rr.full_name),
        gender: rr.gender as GenderCode,
        role: String(rr.role),
      }));

      return {
        id: teamId,
        tournamentId: Number(row.tournament_id),
        clubId: row.club_id !== null ? Number(row.club_id) : null,
        clubName: row.club_name ? String(row.club_name) : null,
        name: String(row.name),
        managerName: String(row.manager_name ?? ''),
        contactPhone: String(row.contact_phone ?? ''),
        status: row.status as RegistrationStatus,
        notes: String(row.notes ?? ''),
        roster,
        createdAt: String(row.created_at),
        updatedAt: String(row.updated_at),
      };
    });
  }

  public createTeam(rawInput: unknown): TeamRecord {
    const parsed: UpsertTeamPayload = upsertTeamSchema.parse(rawInput);
    const db = this.dbManager.getConnection();

    const dup = db
      .prepare('SELECT id FROM teams WHERE tournament_id = ? AND LOWER(name) = LOWER(?)')
      .get(parsed.tournamentId, parsed.name);
    if (dup) {
      throw new DomainValidationError(`Team "${parsed.name}" already exists in this tournament.`);
    }

    const teamId = db.transaction(() => {
      const info = db
        .prepare(
          `INSERT INTO teams (tournament_id, club_id, name, manager_name, contact_phone, status, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          parsed.tournamentId,
          parsed.clubId,
          parsed.name,
          parsed.managerName,
          parsed.contactPhone,
          parsed.status,
          parsed.notes
        );

      const id = Number(info.lastInsertRowid);
      const rosterStmt = db.prepare(
        `INSERT OR IGNORE INTO team_roster (team_id, player_id, role) VALUES (?, ?, 'player')`
      );
      for (const playerId of parsed.playerIds) {
        rosterStmt.run(id, playerId);
      }

      this.dbManager.logActivity(
        'success',
        'team',
        'Team created',
        `${parsed.name} (${parsed.playerIds.length} players)`
      );
      return id;
    })();

    return this.listTeams(parsed.tournamentId).find((t) => t.id === teamId)!;
  }

  public updateTeam(id: number, rawInput: unknown): TeamRecord {
    const parsed: UpsertTeamPayload = upsertTeamSchema.parse(rawInput);
    const db = this.dbManager.getConnection();
    const existing = db.prepare('SELECT id, tournament_id FROM teams WHERE id = ?').get(id) as
      | { id: number; tournament_id: number }
      | undefined;
    if (!existing) throw new DomainValidationError('Team not found.');

    db.transaction(() => {
      db.prepare(
        `UPDATE teams
         SET club_id = ?, name = ?, manager_name = ?, contact_phone = ?, status = ?, notes = ?,
             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ?`
      ).run(
        parsed.clubId,
        parsed.name,
        parsed.managerName,
        parsed.contactPhone,
        parsed.status,
        parsed.notes,
        id
      );

      db.prepare('DELETE FROM team_roster WHERE team_id = ?').run(id);
      const rosterStmt = db.prepare(
        `INSERT OR IGNORE INTO team_roster (team_id, player_id, role) VALUES (?, ?, 'player')`
      );
      for (const playerId of parsed.playerIds) {
        rosterStmt.run(id, playerId);
      }
      this.dbManager.logActivity('info', 'team', 'Team updated', parsed.name);
    })();

    return this.listTeams(existing.tournament_id).find((t) => t.id === id)!;
  }

  public deleteTeam(id: number): { deleted: boolean } {
    const db = this.dbManager.getConnection();
    const existing = db.prepare('SELECT name FROM teams WHERE id = ?').get(id) as
      | { name: string }
      | undefined;
    if (!existing) throw new DomainValidationError('Team not found.');

    const entryRef = (
      db.prepare('SELECT COUNT(*) AS cnt FROM entries WHERE team_id = ?').get(id) as { cnt: number }
    ).cnt;
    if (entryRef > 0) {
      throw new DomainValidationError(
        `Cannot delete team "${existing.name}" while it is registered in ${entryRef} tournament categories.`
      );
    }

    db.transaction(() => {
      db.prepare('DELETE FROM teams WHERE id = ?').run(id);
      this.dbManager.logActivity('warning', 'team', 'Team deleted', existing.name);
    })();
    return { deleted: true };
  }

  // ==================== ENTRIES (REGISTRATIONS) ====================

  public listEntries(tournamentId: number, categoryId?: number): EntryRecord[] {
    const db = this.dbManager.getConnection();
    const filterSql = categoryId ? 'AND e.category_id = ?' : '';
    const params = categoryId ? [tournamentId, categoryId] : [tournamentId];

    const rows = db
      .prepare(
        `SELECT
           e.*,
           c.code AS category_code,
           c.name AS category_name,
           c.event_type AS category_event_type,
           c.draw_published AS category_draw_published
         FROM entries e
         INNER JOIN categories c ON c.id = e.category_id
         WHERE e.tournament_id = ? ${filterSql}
         ORDER BY c.code ASC, COALESCE(e.seed_number, 9999) ASC, e.display_name ASC`
      )
      .all(...params) as Array<Record<string, unknown>>;

    return rows.map((r) => this.mapEntryRow(r));
  }

  public createEntry(rawInput: unknown): EntryRecord {
    const parsed: CreateEntryPayload = createEntrySchema.parse(rawInput);
    const db = this.dbManager.getConnection();

    const tournament = this.getTournament(parsed.tournamentId);
    if (!tournament) throw new DomainValidationError('Tournament not found.');
    const category = this.getCategory(parsed.categoryId);
    if (!category || category.tournamentId !== parsed.tournamentId) {
      throw new DomainValidationError('Category does not belong to the selected tournament.');
    }

    const playerA = parsed.playerAId ? this.getPlayer(parsed.playerAId) : null;
    const playerB = parsed.playerBId ? this.getPlayer(parsed.playerBId) : null;
    const team = parsed.teamId
      ? this.listTeams(parsed.tournamentId).find((t) => t.id === parsed.teamId) ?? null
      : null;

    if (parsed.playerAId && !playerA) throw new DomainValidationError('Player A was not found.');
    if (parsed.playerBId && !playerB) throw new DomainValidationError('Player B was not found.');
    if (parsed.teamId && !team) throw new DomainValidationError('Selected team was not found.');

    const teamRosterInfos: EligibilityPlayerInfo[] = team
      ? team.roster.map((m) => {
          const full = this.getPlayer(m.playerId);
          return {
            id: m.playerId,
            fullName: m.fullName,
            gender: m.gender,
            dateOfBirth: full?.dateOfBirth ?? null,
          };
        })
      : [];

    const existingEntries = this.listEntries(parsed.tournamentId, parsed.categoryId).map((e) => ({
      id: e.id,
      playerAId: e.playerAId,
      playerBId: e.playerBId,
      teamId: e.teamId,
      seedNumber: e.seedNumber,
      registrationStatus: e.registrationStatus,
    }));

    const eligibility = validateEntryEligibility({
      category: {
        code: category.code,
        name: category.name,
        eventType: category.eventType,
        genderRestriction: category.genderRestriction,
        minAge: category.minAge,
        maxAge: category.maxAge,
        maxEntries: category.maxEntries,
        drawPublished: category.drawPublished,
      },
      tournamentStartDate: tournament.startDate,
      entryType: parsed.entryType,
      playerA: playerA
        ? {
            id: playerA.id,
            fullName: playerA.fullName,
            gender: playerA.gender,
            dateOfBirth: playerA.dateOfBirth,
          }
        : null,
      playerB: playerB
        ? {
            id: playerB.id,
            fullName: playerB.fullName,
            gender: playerB.gender,
            dateOfBirth: playerB.dateOfBirth,
          }
        : null,
      teamId: team?.id ?? null,
      teamRoster: teamRosterInfos,
      seedNumber: parsed.seedNumber,
      registrationStatus: parsed.registrationStatus,
      existingEntries,
    });

    if (!eligibility.valid) {
      throw new DomainValidationError(eligibility.errors.join(' '));
    }

    // Build immutable tournament-specific snapshots
    let displayName = parsed.displayName?.trim() || '';
    if (!displayName) {
      if (parsed.entryType === 'singles' && playerA) {
        displayName = playerA.fullName;
      } else if (parsed.entryType === 'doubles' && playerA && playerB) {
        displayName = `${playerA.fullName} / ${playerB.fullName}`;
      } else if (parsed.entryType === 'team' && team) {
        displayName = team.name;
      }
    }

    const clubSnapshot =
      parsed.clubNameSnapshot?.trim() ||
      (parsed.entryType === 'team'
        ? team?.clubName || team?.name || ''
        : parsed.entryType === 'doubles'
          ? playerA?.clubName && playerB?.clubName && playerA.clubName !== playerB.clubName
            ? `${playerA.clubName} / ${playerB.clubName}`
            : playerA?.clubName || playerB?.clubName || ''
          : playerA?.clubName || '');

    const entryId = db.transaction(() => {
      const info = db
        .prepare(
          `INSERT INTO entries (
             tournament_id, category_id, entry_type, display_name,
             player_a_id, player_b_id, team_id,
             player_a_name_snapshot, player_b_name_snapshot, club_name_snapshot,
             seed_number, registration_status, payment_status, notes, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`
        )
        .run(
          parsed.tournamentId,
          parsed.categoryId,
          parsed.entryType,
          displayName,
          parsed.playerAId,
          parsed.playerBId,
          parsed.teamId,
          playerA?.fullName ?? '',
          playerB?.fullName ?? '',
          clubSnapshot,
          parsed.seedNumber,
          parsed.registrationStatus,
          parsed.paymentStatus,
          parsed.notes
        );

      this.dbManager.logActivity(
        'success',
        'registration',
        'Participant registered',
        `${displayName} → ${category.code} (${tournament.name})`
      );

      return Number(info.lastInsertRowid);
    })();

    return this.listEntries(parsed.tournamentId, parsed.categoryId).find((e) => e.id === entryId)!;
  }

  public updateEntry(id: number, rawInput: unknown): EntryRecord {
    const parsed: UpdateEntryPayload = updateEntrySchema.parse(rawInput);
    const db = this.dbManager.getConnection();

    const row = db
      .prepare(
        `SELECT e.*, c.code AS category_code, c.name AS category_name, c.event_type AS category_event_type,
                c.draw_published AS category_draw_published, c.max_entries
         FROM entries e
         INNER JOIN categories c ON c.id = e.category_id
         WHERE e.id = ?`
      )
      .get(id) as Record<string, unknown> | undefined;
    if (!row) throw new DomainValidationError('Registration entry not found.');

    const drawPublished = Number(row.category_draw_published) === 1;
    const categoryId = Number(row.category_id);
    const tournamentId = Number(row.tournament_id);

    if (drawPublished) {
      if (parsed.seedNumber !== (row.seed_number !== null ? Number(row.seed_number) : null)) {
        throw new DomainValidationError(
          'Cannot modify seed assignments after the tournament draw has been published.'
        );
      }
      if (
        parsed.registrationStatus !== row.registration_status &&
        parsed.registrationStatus !== 'withdrawn'
      ) {
        throw new DomainValidationError(
          'After draw publication, participant status can only be changed to Withdrawn.'
        );
      }
    }

    // Check seed uniqueness against other active entries in same category
    if (parsed.seedNumber !== null && parsed.registrationStatus !== 'withdrawn' && parsed.registrationStatus !== 'rejected') {
      const seedConflict = db
        .prepare(
          `SELECT id FROM entries
           WHERE category_id = ? AND id != ? AND seed_number = ?
             AND registration_status NOT IN ('rejected', 'withdrawn')`
        )
        .get(categoryId, id, parsed.seedNumber);
      if (seedConflict) {
        throw new DomainValidationError(`Seed #${parsed.seedNumber} is already assigned in this category.`);
      }
    }

    // Check max confirmed entries if transitioning to confirmed
    if (parsed.registrationStatus === 'confirmed' && row.registration_status !== 'confirmed') {
      const confirmedCount = (
        db
          .prepare(
            `SELECT COUNT(*) AS cnt FROM entries WHERE category_id = ? AND id != ? AND registration_status = 'confirmed'`
          )
          .get(categoryId, id) as { cnt: number }
      ).cnt;
      if (confirmedCount >= Number(row.max_entries)) {
        throw new DomainValidationError(
          `Category has reached maximum confirmed capacity (${row.max_entries}).`
        );
      }
    }

    const nextDisplayName =
      !drawPublished && parsed.displayName?.trim() ? parsed.displayName.trim() : String(row.display_name);

    db.transaction(() => {
      db.prepare(
        `UPDATE entries
         SET display_name = ?, seed_number = ?, registration_status = ?, payment_status = ?,
             notes = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ?`
      ).run(
        nextDisplayName,
        parsed.seedNumber,
        parsed.registrationStatus,
        parsed.paymentStatus,
        parsed.notes,
        id
      );

      this.dbManager.logActivity(
        'info',
        'registration',
        'Registration updated',
        `${nextDisplayName} (${String(row.category_code)}) · Status: ${parsed.registrationStatus}`
      );
    })();

    return this.listEntries(tournamentId, categoryId).find((e) => e.id === id)!;
  }

  public deleteEntry(id: number): { deleted: boolean } {
    const db = this.dbManager.getConnection();
    const row = db
      .prepare(
        `SELECT e.display_name, c.code, c.draw_published
         FROM entries e
         INNER JOIN categories c ON c.id = e.category_id
         WHERE e.id = ?`
      )
      .get(id) as { display_name: string; code: string; draw_published: number } | undefined;

    if (!row) throw new DomainValidationError('Registration entry not found.');
    if (row.draw_published === 1) {
      throw new DomainValidationError(
        'Cannot delete a participant after the draw is published. Mark the entry as Withdrawn instead to preserve bracket integrity.'
      );
    }

    db.transaction(() => {
      db.prepare('DELETE FROM entries WHERE id = ?').run(id);
      this.dbManager.logActivity(
        'warning',
        'registration',
        'Registration deleted',
        `${row.display_name} (${row.code})`
      );
    })();
    return { deleted: true };
  }

  public exportEntriesCsv(tournamentId: number, categoryId?: number): string {
    const entries = this.listEntries(tournamentId, categoryId);
    return formatCsv(
      [
        'category_code',
        'category_name',
        'entry_type',
        'participant_name',
        'club_snapshot',
        'seed',
        'registration_status',
        'payment_status',
        'notes',
      ],
      entries.map((e) => [
        e.categoryCode,
        e.categoryName,
        e.entryType,
        e.displayName,
        e.clubNameSnapshot,
        e.seedNumber ?? '',
        e.registrationStatus,
        e.paymentStatus,
        e.notes,
      ])
    );
  }

  // ==================== HELPERS ====================

  private generateNextPlayerCode(): string {
    const db = this.dbManager.getConnection();
    const row = db
      .prepare('SELECT COALESCE(MAX(id), 0) AS max_id FROM players')
      .get() as { max_id: number };
    let seq = row.max_id + 1;
    let candidate = `PL-${String(seq).padStart(4, '0')}`;
    while (db.prepare('SELECT 1 FROM players WHERE player_code = ?').get(candidate)) {
      seq += 1;
      candidate = `PL-${String(seq).padStart(4, '0')}`;
    }
    return candidate;
  }

  private mapTournamentRow(r: Record<string, unknown>): TournamentRecord {
    return {
      id: Number(r.id),
      name: String(r.name),
      logoDataUrl: r.logo_data_url ? String(r.logo_data_url) : null,
      organizer: String(r.organizer ?? ''),
      director: String(r.director ?? ''),
      referee: String(r.referee ?? ''),
      venue: String(r.venue ?? ''),
      city: String(r.city ?? ''),
      country: String(r.country ?? 'Indonesia'),
      startDate: String(r.start_date),
      endDate: String(r.end_date),
      registrationOpenDate: r.registration_open_date ? String(r.registration_open_date) : null,
      registrationCloseDate: r.registration_close_date ? String(r.registration_close_date) : null,
      description: String(r.description ?? ''),
      contactInfo: String(r.contact_info ?? ''),
      website: String(r.website ?? ''),
      regulations: String(r.regulations ?? ''),
      status: r.status as TournamentStatus,
      categoryCount: Number(r.category_count ?? 0),
      entryCount: Number(r.entry_count ?? 0),
      courtCount: Number(r.court_count ?? 0),
      matchCount: Number(r.match_count ?? 0),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    };
  }

  private mapCategoryRow(r: Record<string, unknown>): CategoryRecord {
    return {
      id: Number(r.id),
      tournamentId: Number(r.tournament_id),
      code: String(r.code),
      name: String(r.name),
      eventType: r.event_type as EventType,
      division: String(r.division ?? 'Open'),
      competitionFormat: r.competition_format as CompetitionFormat,
      seedingRule: (r.seeding_rule as SeedingRule) || 'standard',
      minEntries: Number(r.min_entries),
      maxEntries: Number(r.max_entries),
      minAge: r.min_age !== null && r.min_age !== undefined ? Number(r.min_age) : null,
      maxAge: r.max_age !== null && r.max_age !== undefined ? Number(r.max_age) : null,
      genderRestriction: r.gender_restriction as GenderRestriction,
      entryFee: Number(r.entry_fee ?? 0),
      qualifiersPerGroup: Number(r.qualifiers_per_group ?? 2),
      groupCount: Number(r.group_count ?? 1),
      thirdPlacePlayoff: Number(r.third_place_playoff) === 1,
      matchBestOf: Number(r.match_best_of ?? 3),
      pointsToWin: Number(r.points_to_win ?? 21),
      maxPoints: Number(r.max_points ?? 30),
      drawPublished: Number(r.draw_published) === 1,
      entryCount: Number(r.entry_count ?? 0),
      confirmedEntryCount: Number(r.confirmed_entry_count ?? 0),
      createdAt: String(r.created_at),
    };
  }

  private mapClubRow(r: Record<string, unknown>): ClubRecord {
    return {
      id: Number(r.id),
      name: String(r.name),
      shortCode: String(r.short_code ?? ''),
      city: String(r.city ?? ''),
      country: String(r.country ?? 'Indonesia'),
      contactPerson: String(r.contact_person ?? ''),
      phone: String(r.phone ?? ''),
      email: String(r.email ?? ''),
      playerCount: Number(r.player_count ?? 0),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    };
  }

  private mapPlayerRow(r: Record<string, unknown>): PlayerRecord {
    return {
      id: Number(r.id),
      playerCode: String(r.player_code),
      fullName: String(r.full_name),
      gender: r.gender as GenderCode,
      dateOfBirth: r.date_of_birth ? String(r.date_of_birth) : null,
      clubId: r.club_id !== null && r.club_id !== undefined ? Number(r.club_id) : null,
      clubName: r.club_name ? String(r.club_name) : null,
      teamName: String(r.team_name ?? ''),
      city: String(r.city ?? ''),
      country: String(r.country ?? 'Indonesia'),
      phone: String(r.phone ?? ''),
      email: String(r.email ?? ''),
      membershipNumber: String(r.membership_number ?? ''),
      photoDataUrl: r.photo_data_url ? String(r.photo_data_url) : null,
      status: r.status as RegistrationStatus,
      entryCount: Number(r.entry_count ?? 0),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    };
  }

  private mapEntryRow(r: Record<string, unknown>): EntryRecord {
    return {
      id: Number(r.id),
      tournamentId: Number(r.tournament_id),
      categoryId: Number(r.category_id),
      categoryCode: String(r.category_code),
      categoryName: String(r.category_name),
      categoryEventType: r.category_event_type as EventType,
      categoryDrawPublished: Number(r.category_draw_published) === 1,
      entryType: r.entry_type as EntryType,
      displayName: String(r.display_name),
      playerAId: r.player_a_id !== null && r.player_a_id !== undefined ? Number(r.player_a_id) : null,
      playerBId: r.player_b_id !== null && r.player_b_id !== undefined ? Number(r.player_b_id) : null,
      teamId: r.team_id !== null && r.team_id !== undefined ? Number(r.team_id) : null,
      playerANameSnapshot: String(r.player_a_name_snapshot ?? ''),
      playerBNameSnapshot: String(r.player_b_name_snapshot ?? ''),
      clubNameSnapshot: String(r.club_name_snapshot ?? ''),
      seedNumber: r.seed_number !== null && r.seed_number !== undefined ? Number(r.seed_number) : null,
      registrationStatus: r.registration_status as RegistrationStatus,
      paymentStatus: r.payment_status as PaymentStatus,
      notes: String(r.notes ?? ''),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at || r.created_at),
    };
  }
}
