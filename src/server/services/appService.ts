import type { DatabaseManager } from '../db/database';
import type {
  ActivityLogItem,
  AppSettings,
  BackupRecord,
  CategoryDistributionItem,
  DashboardOverview,
  DatabaseStorageInfo,
  GlobalSearchResponse,
  GlobalSearchResultItem,
  IntegrityCheckResult,
  MatchSummaryItem,
  UpdateSettingsPayload,
} from '../../shared/types';
import {
  createBackupSchema,
  markNotificationReadSchema,
  restoreBackupSchema,
  searchQuerySchema,
  updateSettingsSchema,
} from '../../shared/validation';

interface SettingsRow {
  id: number;
  organization_name: string;
  organization_tagline: string;
  organization_logo_data_url: string | null;
  contact_email: string;
  contact_phone: string;
  contact_address: string;
  admin_name: string;
  admin_role: string;
  language: 'id' | 'en';
  date_format: 'DD/MM/YYYY' | 'YYYY-MM-DD' | 'DD MMM YYYY';
  time_format: '24h' | '12h';
  currency: 'IDR' | 'USD' | 'MYR' | 'SGD';
  default_match_best_of: number;
  default_points_to_win: number;
  default_max_points: number;
  default_match_duration_minutes: number;
  default_rest_period_minutes: number;
  default_court_count: number;
  default_court_open_time: string;
  default_court_close_time: string;
  enable_financial_module: number;
  pdf_header_note: string;
  pdf_footer_note: string;
  certificate_signatory_name: string;
  certificate_signatory_title: string;
  updated_at: string;
}

export class AppService {
  constructor(private readonly dbManager: DatabaseManager) {}

  public getSettings(): AppSettings {
    const db = this.dbManager.getConnection();
    const row = db.prepare('SELECT * FROM app_settings WHERE id = 1').get() as SettingsRow;
    return this.mapSettingsRow(row);
  }

  public updateSettings(rawInput: unknown): AppSettings {
    const parsed: UpdateSettingsPayload = updateSettingsSchema.parse(rawInput);
    const db = this.dbManager.getConnection();

    const updateTx = db.transaction(() => {
      db.prepare(
        `UPDATE app_settings
         SET organization_name = ?,
             organization_tagline = ?,
             organization_logo_data_url = ?,
             contact_email = ?,
             contact_phone = ?,
             contact_address = ?,
             admin_name = ?,
             admin_role = ?,
             language = ?,
             date_format = ?,
             time_format = ?,
             currency = ?,
             default_match_best_of = ?,
             default_points_to_win = ?,
             default_max_points = ?,
             default_match_duration_minutes = ?,
             default_rest_period_minutes = ?,
             default_court_count = ?,
             default_court_open_time = ?,
             default_court_close_time = ?,
             enable_financial_module = ?,
             pdf_header_note = ?,
             pdf_footer_note = ?,
             certificate_signatory_name = ?,
             certificate_signatory_title = ?,
             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = 1`
      ).run(
        parsed.organizationName,
        parsed.organizationTagline,
        parsed.organizationLogoDataUrl,
        parsed.contactEmail,
        parsed.contactPhone,
        parsed.contactAddress,
        parsed.adminName,
        parsed.adminRole,
        parsed.language,
        parsed.dateFormat,
        parsed.timeFormat,
        parsed.currency,
        parsed.defaultMatchBestOf,
        parsed.defaultPointsToWin,
        parsed.defaultMaxPoints,
        parsed.defaultMatchDurationMinutes,
        parsed.defaultRestPeriodMinutes,
        parsed.defaultCourtCount,
        parsed.defaultCourtOpenTime,
        parsed.defaultCourtCloseTime,
        parsed.enableFinancialModule ? 1 : 0,
        parsed.pdfHeaderNote,
        parsed.pdfFooterNote,
        parsed.certificateSignatoryName,
        parsed.certificateSignatoryTitle
      );

      this.dbManager.logActivity(
        'info',
        'settings',
        'Application settings updated',
        `${parsed.organizationName} · Language: ${parsed.language.toUpperCase()} · Best of ${parsed.defaultMatchBestOf} (${parsed.defaultPointsToWin}/${parsed.defaultMaxPoints})`
      );
    });

    updateTx();
    return this.getSettings();
  }

  public getDashboardOverview(): DashboardOverview {
    const db = this.dbManager.getConnection();

    const tournamentCounts = db
      .prepare(
        `SELECT
           COUNT(*) AS total,
           SUM(CASE WHEN status IN ('registration_open', 'registration_closed', 'draw_published', 'in_progress') THEN 1 ELSE 0 END) AS active,
           SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END) AS upcoming,
           SUM(CASE WHEN status IN ('completed', 'archived') THEN 1 ELSE 0 END) AS completed
         FROM tournaments`
      )
      .get() as { total: number; active: number | null; upcoming: number | null; completed: number | null };

    const playerCount = (db.prepare('SELECT COUNT(*) AS cnt FROM players').get() as { cnt: number }).cnt;
    const clubCount = (db.prepare('SELECT COUNT(*) AS cnt FROM clubs').get() as { cnt: number }).cnt;
    const pairCount = (
      db.prepare(`SELECT COUNT(*) AS cnt FROM entries WHERE entry_type = 'doubles'`).get() as { cnt: number }
    ).cnt;

    const matchCounts = db
      .prepare(
        `SELECT
           COUNT(*) AS total,
           SUM(CASE WHEN status IN ('completed', 'walkover', 'retired') THEN 1 ELSE 0 END) AS completed,
           SUM(CASE WHEN status IN ('scheduled', 'called', 'postponed') THEN 1 ELSE 0 END) AS pending,
           SUM(CASE WHEN status IN ('on_court', 'in_progress') THEN 1 ELSE 0 END) AS running
         FROM matches
         WHERE is_bye = 0`
      )
      .get() as { total: number; completed: number | null; pending: number | null; running: number | null };

    const courtCounts = db
      .prepare(
        `SELECT
           COUNT(*) AS total,
           SUM(CASE WHEN is_enabled = 1 AND status = 'available' THEN 1 ELSE 0 END) AS available
         FROM courts`
      )
      .get() as { total: number; available: number | null };

    const categoryDistribution = db
      .prepare(
        `SELECT c.code, c.name, COUNT(e.id) AS entryCount
         FROM categories c
         LEFT JOIN entries e ON e.category_id = c.id
         GROUP BY c.id
         ORDER BY entryCount DESC, c.code ASC
         LIMIT 8`
      )
      .all() as CategoryDistributionItem[];

    const upcomingMatches = db
      .prepare(
        `SELECT
           m.id,
           t.name AS tournamentName,
           c.name AS categoryName,
           m.round_label AS roundLabel,
           COALESCE(ea.display_name, 'TBD') AS participantA,
           COALESCE(eb.display_name, 'TBD') AS participantB,
           ct.name AS courtName,
           m.scheduled_date AS scheduledDate,
           m.scheduled_time AS scheduledTime,
           m.status,
           m.score_summary AS scoreSummary,
           ew.display_name AS winnerName
         FROM matches m
         INNER JOIN tournaments t ON t.id = m.tournament_id
         INNER JOIN categories c ON c.id = m.category_id
         LEFT JOIN entries ea ON ea.id = m.participant_a_entry_id
         LEFT JOIN entries eb ON eb.id = m.participant_b_entry_id
         LEFT JOIN entries ew ON ew.id = m.winner_entry_id
         LEFT JOIN courts ct ON ct.id = m.court_id
         WHERE m.is_bye = 0
           AND m.status IN ('scheduled', 'called', 'on_court', 'in_progress')
         ORDER BY m.scheduled_date ASC, m.scheduled_time ASC, m.match_order ASC
         LIMIT 6`
      )
      .all() as MatchSummaryItem[];

    const recentResults = db
      .prepare(
        `SELECT
           m.id,
           t.name AS tournamentName,
           c.name AS categoryName,
           m.round_label AS roundLabel,
           COALESCE(ea.display_name, 'TBD') AS participantA,
           COALESCE(eb.display_name, 'TBD') AS participantB,
           ct.name AS courtName,
           m.scheduled_date AS scheduledDate,
           m.scheduled_time AS scheduledTime,
           m.status,
           m.score_summary AS scoreSummary,
           ew.display_name AS winnerName
         FROM matches m
         INNER JOIN tournaments t ON t.id = m.tournament_id
         INNER JOIN categories c ON c.id = m.category_id
         LEFT JOIN entries ea ON ea.id = m.participant_a_entry_id
         LEFT JOIN entries eb ON eb.id = m.participant_b_entry_id
         LEFT JOIN entries ew ON ew.id = m.winner_entry_id
         LEFT JOIN courts ct ON ct.id = m.court_id
         WHERE m.is_bye = 0
           AND m.status IN ('completed', 'walkover', 'retired')
         ORDER BY m.updated_at DESC
         LIMIT 6`
      )
      .all() as MatchSummaryItem[];

    const recentActivity = this.getNotifications(10);

    return {
      metrics: {
        totalTournaments: tournamentCounts.total,
        activeTournaments: tournamentCounts.active ?? 0,
        upcomingTournaments: tournamentCounts.upcoming ?? 0,
        completedTournaments: tournamentCounts.completed ?? 0,
        totalPlayers: playerCount,
        totalPairs: pairCount,
        totalClubs: clubCount,
        totalMatches: matchCounts.total,
        completedMatches: matchCounts.completed ?? 0,
        pendingMatches: matchCounts.pending ?? 0,
        runningMatches: matchCounts.running ?? 0,
        availableCourts: courtCounts.available ?? 0,
        totalCourts: courtCounts.total,
      },
      categoryDistribution,
      upcomingMatches,
      recentResults,
      recentActivity,
      storage: this.dbManager.getStorageInfo(),
    };
  }

  public getNotifications(limit = 25): ActivityLogItem[] {
    const db = this.dbManager.getConnection();
    const safeLimit = Math.min(Math.max(1, limit), 100);
    const rows = db
      .prepare(
        `SELECT id, level, category, action, details, is_read, created_at
         FROM activity_logs
         ORDER BY id DESC
         LIMIT ?`
      )
      .all(safeLimit) as Array<{
      id: number;
      level: 'info' | 'success' | 'warning' | 'error';
      category: string;
      action: string;
      details: string;
      is_read: number;
      created_at: string;
    }>;

    return rows.map((row) => ({
      id: row.id,
      level: row.level,
      category: row.category,
      action: row.action,
      details: row.details,
      isRead: row.is_read === 1,
      createdAt: row.created_at,
    }));
  }

  public markNotificationRead(rawInput: unknown): { updated: number } {
    const parsed = markNotificationReadSchema.parse(rawInput);
    const db = this.dbManager.getConnection();

    if (parsed.markAll) {
      const res = db.prepare('UPDATE activity_logs SET is_read = 1 WHERE is_read = 0').run();
      return { updated: res.changes };
    }

    if (parsed.id) {
      const res = db.prepare('UPDATE activity_logs SET is_read = 1 WHERE id = ?').run(parsed.id);
      return { updated: res.changes };
    }

    return { updated: 0 };
  }

  public globalSearch(rawInput: unknown): GlobalSearchResponse {
    const { q } = searchQuerySchema.parse(rawInput);
    if (q.length < 2) {
      return { query: q, results: [], totalCount: 0 };
    }

    const db = this.dbManager.getConnection();
    const likePattern = `%${q}%`;
    const results: GlobalSearchResultItem[] = [];

    const tournaments = db
      .prepare(
        `SELECT id, name, city, status FROM tournaments
         WHERE name LIKE ? OR organizer LIKE ? OR venue LIKE ? OR city LIKE ?
         ORDER BY updated_at DESC LIMIT 6`
      )
      .all(likePattern, likePattern, likePattern, likePattern) as Array<{
      id: number;
      name: string;
      city: string;
      status: string;
    }>;

    for (const t of tournaments) {
      results.push({
        id: `tournament-${t.id}`,
        entityType: 'tournament',
        title: t.name,
        subtitle: `${t.city || '—'} · ${t.status}`,
        section: 'tournaments',
      });
    }

    const players = db
      .prepare(
        `SELECT id, player_code, full_name, city FROM players
         WHERE full_name LIKE ? OR player_code LIKE ? OR city LIKE ?
         ORDER BY full_name ASC LIMIT 6`
      )
      .all(likePattern, likePattern, likePattern) as Array<{
      id: number;
      player_code: string;
      full_name: string;
      city: string;
    }>;

    for (const p of players) {
      results.push({
        id: `player-${p.id}`,
        entityType: 'player',
        title: p.full_name,
        subtitle: `${p.player_code} · ${p.city || '—'}`,
        section: 'participants',
      });
    }

    const clubs = db
      .prepare(
        `SELECT id, name, city FROM clubs
         WHERE name LIKE ? OR short_code LIKE ? OR city LIKE ?
         ORDER BY name ASC LIMIT 6`
      )
      .all(likePattern, likePattern, likePattern) as Array<{
      id: number;
      name: string;
      city: string;
    }>;

    for (const c of clubs) {
      results.push({
        id: `club-${c.id}`,
        entityType: 'club',
        title: c.name,
        subtitle: c.city || '—',
        section: 'participants',
      });
    }

    const categories = db
      .prepare(
        `SELECT c.id, c.code, c.name, t.name AS tournamentName
         FROM categories c
         INNER JOIN tournaments t ON t.id = c.tournament_id
         WHERE c.name LIKE ? OR c.code LIKE ?
         ORDER BY c.name ASC LIMIT 6`
      )
      .all(likePattern, likePattern) as Array<{
      id: number;
      code: string;
      name: string;
      tournamentName: string;
    }>;

    for (const cat of categories) {
      results.push({
        id: `category-${cat.id}`,
        entityType: 'category',
        title: `${cat.code} — ${cat.name}`,
        subtitle: cat.tournamentName,
        section: 'categories',
      });
    }

    return {
      query: q,
      results,
      totalCount: results.length,
    };
  }

  public getStorageInfo(): DatabaseStorageInfo {
    return this.dbManager.getStorageInfo();
  }

  public runIntegrityCheck(): IntegrityCheckResult {
    return this.dbManager.runIntegrityCheck(true);
  }

  public listBackups(): BackupRecord[] {
    return this.dbManager.listBackups();
  }

  public async createBackup(rawInput: unknown): Promise<BackupRecord> {
    const parsed = createBackupSchema.parse(rawInput ?? {});
    return this.dbManager.createBackup(parsed.reason);
  }

  public async restoreBackup(rawInput: unknown): Promise<{ restoredFrom: string; safetyBackup: string }> {
    const parsed = restoreBackupSchema.parse(rawInput);
    return this.dbManager.restoreBackup(parsed.filename);
  }

  private mapSettingsRow(row: SettingsRow): AppSettings {
    return {
      id: row.id,
      organizationName: row.organization_name,
      organizationTagline: row.organization_tagline,
      organizationLogoDataUrl: row.organization_logo_data_url,
      contactEmail: row.contact_email,
      contactPhone: row.contact_phone,
      contactAddress: row.contact_address,
      adminName: row.admin_name,
      adminRole: row.admin_role,
      language: row.language,
      dateFormat: row.date_format,
      timeFormat: row.time_format,
      currency: row.currency,
      defaultMatchBestOf: row.default_match_best_of,
      defaultPointsToWin: row.default_points_to_win,
      defaultMaxPoints: row.default_max_points,
      defaultMatchDurationMinutes: row.default_match_duration_minutes,
      defaultRestPeriodMinutes: row.default_rest_period_minutes,
      defaultCourtCount: row.default_court_count,
      defaultCourtOpenTime: row.default_court_open_time,
      defaultCourtCloseTime: row.default_court_close_time,
      enableFinancialModule: row.enable_financial_module === 1,
      pdfHeaderNote: row.pdf_header_note,
      pdfFooterNote: row.pdf_footer_note,
      certificateSignatoryName: row.certificate_signatory_name,
      certificateSignatoryTitle: row.certificate_signatory_title,
      updatedAt: row.updated_at,
    };
  }
}
