import type Database from 'better-sqlite3';

export interface MigrationDefinition {
  version: number;
  name: string;
  up: (db: Database.Database) => void;
}

export const MIGRATIONS: MigrationDefinition[] = [
  {
    version: 1,
    name: '001_initial_foundation',
    up: (db) => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS app_settings (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          organization_name TEXT NOT NULL DEFAULT 'Panitia Turnamen Bulutangkis',
          organization_tagline TEXT NOT NULL DEFAULT 'Sistem Administrasi Turnamen Resmi',
          organization_logo_data_url TEXT NULL,
          contact_email TEXT NOT NULL DEFAULT '',
          contact_phone TEXT NOT NULL DEFAULT '',
          contact_address TEXT NOT NULL DEFAULT '',
          admin_name TEXT NOT NULL DEFAULT 'Administrator Turnamen',
          admin_role TEXT NOT NULL DEFAULT 'Ketua Panitia',
          language TEXT NOT NULL DEFAULT 'id' CHECK (language IN ('id', 'en')),
          date_format TEXT NOT NULL DEFAULT 'DD/MM/YYYY' CHECK (date_format IN ('DD/MM/YYYY', 'YYYY-MM-DD', 'DD MMM YYYY')),
          time_format TEXT NOT NULL DEFAULT '24h' CHECK (time_format IN ('24h', '12h')),
          currency TEXT NOT NULL DEFAULT 'IDR' CHECK (currency IN ('IDR', 'USD', 'MYR', 'SGD')),
          default_match_best_of INTEGER NOT NULL DEFAULT 3 CHECK (default_match_best_of IN (1, 3, 5)),
          default_points_to_win INTEGER NOT NULL DEFAULT 21 CHECK (default_points_to_win BETWEEN 11 AND 31),
          default_max_points INTEGER NOT NULL DEFAULT 30 CHECK (default_max_points BETWEEN 15 AND 50),
          default_match_duration_minutes INTEGER NOT NULL DEFAULT 30 CHECK (default_match_duration_minutes BETWEEN 10 AND 180),
          default_rest_period_minutes INTEGER NOT NULL DEFAULT 20 CHECK (default_rest_period_minutes BETWEEN 5 AND 120),
          default_court_count INTEGER NOT NULL DEFAULT 4 CHECK (default_court_count BETWEEN 1 AND 40),
          default_court_open_time TEXT NOT NULL DEFAULT '08:00',
          default_court_close_time TEXT NOT NULL DEFAULT '20:00',
          enable_financial_module INTEGER NOT NULL DEFAULT 0 CHECK (enable_financial_module IN (0, 1)),
          pdf_header_note TEXT NOT NULL DEFAULT 'Dokumen Resmi AIPP Badminton Planner',
          pdf_footer_note TEXT NOT NULL DEFAULT 'Dicetak melalui AIPP Badminton Planner',
          certificate_signatory_name TEXT NOT NULL DEFAULT '',
          certificate_signatory_title TEXT NOT NULL DEFAULT 'Ketua Panitia Pelaksana',
          updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );

        INSERT OR IGNORE INTO app_settings (id) VALUES (1);

        CREATE TABLE IF NOT EXISTS activity_logs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          level TEXT NOT NULL DEFAULT 'info' CHECK (level IN ('info', 'success', 'warning', 'error')),
          category TEXT NOT NULL,
          action TEXT NOT NULL,
          details TEXT NOT NULL DEFAULT '',
          is_read INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0, 1)),
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );

        CREATE INDEX IF NOT EXISTS idx_activity_logs_created_at ON activity_logs (created_at DESC);

        CREATE TABLE IF NOT EXISTS db_backups (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          filename TEXT NOT NULL UNIQUE,
          size_bytes INTEGER NOT NULL DEFAULT 0,
          reason TEXT NOT NULL DEFAULT 'Manual backup',
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );
      `);
    },
  },
  {
    version: 2,
    name: '002_tournament_core_schema',
    up: (db) => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS tournaments (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          logo_data_url TEXT NULL,
          organizer TEXT NOT NULL DEFAULT '',
          director TEXT NOT NULL DEFAULT '',
          referee TEXT NOT NULL DEFAULT '',
          venue TEXT NOT NULL DEFAULT '',
          city TEXT NOT NULL DEFAULT '',
          country TEXT NOT NULL DEFAULT 'Indonesia',
          start_date TEXT NOT NULL,
          end_date TEXT NOT NULL,
          registration_open_date TEXT NULL,
          registration_close_date TEXT NULL,
          description TEXT NOT NULL DEFAULT '',
          contact_info TEXT NOT NULL DEFAULT '',
          website TEXT NOT NULL DEFAULT '',
          regulations TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'draft' CHECK (
            status IN ('draft', 'registration_open', 'registration_closed', 'draw_published', 'in_progress', 'completed', 'archived')
          ),
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );

        CREATE TABLE IF NOT EXISTS clubs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL UNIQUE,
          short_code TEXT NOT NULL DEFAULT '',
          city TEXT NOT NULL DEFAULT '',
          country TEXT NOT NULL DEFAULT 'Indonesia',
          contact_person TEXT NOT NULL DEFAULT '',
          phone TEXT NOT NULL DEFAULT '',
          email TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );

        CREATE TABLE IF NOT EXISTS players (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          player_code TEXT NOT NULL UNIQUE,
          full_name TEXT NOT NULL,
          gender TEXT NOT NULL CHECK (gender IN ('M', 'F')),
          date_of_birth TEXT NULL,
          club_id INTEGER NULL REFERENCES clubs(id) ON DELETE SET NULL,
          team_name TEXT NOT NULL DEFAULT '',
          city TEXT NOT NULL DEFAULT '',
          country TEXT NOT NULL DEFAULT 'Indonesia',
          phone TEXT NOT NULL DEFAULT '',
          email TEXT NOT NULL DEFAULT '',
          membership_number TEXT NOT NULL DEFAULT '',
          photo_data_url TEXT NULL,
          status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('pending', 'confirmed', 'waitlisted', 'rejected', 'withdrawn')),
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );

        CREATE TABLE IF NOT EXISTS categories (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          tournament_id INTEGER NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
          code TEXT NOT NULL,
          name TEXT NOT NULL,
          event_type TEXT NOT NULL CHECK (event_type IN ('MS', 'WS', 'MD', 'WD', 'XD', 'MT', 'WT', 'XT', 'CUSTOM')),
          division TEXT NOT NULL DEFAULT 'Open',
          competition_format TEXT NOT NULL DEFAULT 'single_elimination' CHECK (
            competition_format IN ('single_elimination', 'double_elimination', 'round_robin', 'group_knockout', 'league', 'custom')
          ),
          min_entries INTEGER NOT NULL DEFAULT 2,
          max_entries INTEGER NOT NULL DEFAULT 64,
          min_age INTEGER NULL,
          max_age INTEGER NULL,
          gender_restriction TEXT NOT NULL DEFAULT 'any' CHECK (gender_restriction IN ('any', 'M', 'F', 'mixed')),
          entry_fee REAL NOT NULL DEFAULT 0,
          qualifiers_per_group INTEGER NOT NULL DEFAULT 2,
          group_count INTEGER NOT NULL DEFAULT 1,
          third_place_playoff INTEGER NOT NULL DEFAULT 0 CHECK (third_place_playoff IN (0, 1)),
          match_best_of INTEGER NOT NULL DEFAULT 3,
          points_to_win INTEGER NOT NULL DEFAULT 21,
          max_points INTEGER NOT NULL DEFAULT 30,
          draw_published INTEGER NOT NULL DEFAULT 0 CHECK (draw_published IN (0, 1)),
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          UNIQUE (tournament_id, code)
        );

        CREATE TABLE IF NOT EXISTS entries (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          tournament_id INTEGER NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
          category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
          entry_type TEXT NOT NULL CHECK (entry_type IN ('singles', 'doubles', 'team')),
          display_name TEXT NOT NULL,
          player_a_id INTEGER NULL REFERENCES players(id) ON DELETE SET NULL,
          player_b_id INTEGER NULL REFERENCES players(id) ON DELETE SET NULL,
          club_name_snapshot TEXT NOT NULL DEFAULT '',
          seed_number INTEGER NULL,
          registration_status TEXT NOT NULL DEFAULT 'confirmed' CHECK (
            registration_status IN ('pending', 'confirmed', 'waitlisted', 'rejected', 'withdrawn')
          ),
          payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'partial', 'paid', 'waived')),
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );

        CREATE TABLE IF NOT EXISTS courts (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          tournament_id INTEGER NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
          court_number INTEGER NOT NULL,
          name TEXT NOT NULL,
          is_enabled INTEGER NOT NULL DEFAULT 1 CHECK (is_enabled IN (0, 1)),
          open_time TEXT NOT NULL DEFAULT '08:00',
          close_time TEXT NOT NULL DEFAULT '20:00',
          status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'occupied', 'maintenance')),
          UNIQUE (tournament_id, court_number)
        );

        CREATE TABLE IF NOT EXISTS matches (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          tournament_id INTEGER NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
          category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
          round_number INTEGER NOT NULL DEFAULT 1,
          round_label TEXT NOT NULL DEFAULT 'R1',
          bracket_section TEXT NOT NULL DEFAULT 'main',
          group_name TEXT NULL,
          match_order INTEGER NOT NULL DEFAULT 1,
          participant_a_entry_id INTEGER NULL REFERENCES entries(id) ON DELETE SET NULL,
          participant_b_entry_id INTEGER NULL REFERENCES entries(id) ON DELETE SET NULL,
          winner_entry_id INTEGER NULL REFERENCES entries(id) ON DELETE SET NULL,
          next_match_id INTEGER NULL REFERENCES matches(id) ON DELETE SET NULL,
          next_match_slot TEXT NULL CHECK (next_match_slot IN ('A', 'B')),
          court_id INTEGER NULL REFERENCES courts(id) ON DELETE SET NULL,
          scheduled_date TEXT NULL,
          scheduled_time TEXT NULL,
          estimated_duration_minutes INTEGER NOT NULL DEFAULT 30,
          actual_duration_minutes INTEGER NULL,
          umpire_name TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'scheduled' CHECK (
            status IN ('scheduled', 'called', 'on_court', 'in_progress', 'completed', 'walkover', 'retired', 'abandoned', 'postponed')
          ),
          score_summary TEXT NULL,
          notes TEXT NOT NULL DEFAULT '',
          updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );

        CREATE TABLE IF NOT EXISTS match_games (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          match_id INTEGER NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
          game_number INTEGER NOT NULL CHECK (game_number BETWEEN 1 AND 5),
          score_a INTEGER NOT NULL DEFAULT 0,
          score_b INTEGER NOT NULL DEFAULT 0,
          winner_slot TEXT NULL CHECK (winner_slot IN ('A', 'B')),
          UNIQUE (match_id, game_number)
        );

        CREATE TABLE IF NOT EXISTS match_audit_log (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          match_id INTEGER NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
          action TEXT NOT NULL,
          previous_value TEXT NOT NULL DEFAULT '',
          new_value TEXT NOT NULL DEFAULT '',
          actor TEXT NOT NULL DEFAULT 'Administrator',
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );

        CREATE TABLE IF NOT EXISTS financial_records (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          tournament_id INTEGER NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
          record_type TEXT NOT NULL CHECK (record_type IN ('income', 'expense', 'sponsorship', 'registration_fee')),
          category_label TEXT NOT NULL,
          description TEXT NOT NULL,
          amount REAL NOT NULL CHECK (amount >= 0),
          payment_method TEXT NOT NULL DEFAULT 'cash',
          payment_status TEXT NOT NULL DEFAULT 'paid' CHECK (payment_status IN ('paid', 'pending', 'cancelled')),
          reference_entry_id INTEGER NULL REFERENCES entries(id) ON DELETE SET NULL,
          recorded_date TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );

        CREATE INDEX IF NOT EXISTS idx_tournaments_status ON tournaments (status);
        CREATE INDEX IF NOT EXISTS idx_categories_tournament ON categories (tournament_id);
        CREATE INDEX IF NOT EXISTS idx_entries_tournament ON entries (tournament_id);
        CREATE INDEX IF NOT EXISTS idx_entries_category ON entries (category_id);
        CREATE INDEX IF NOT EXISTS idx_matches_tournament_status ON matches (tournament_id, status);
        CREATE INDEX IF NOT EXISTS idx_matches_court ON matches (court_id);
      `);
    },
  },
  {
    version: 3,
    name: '003_phase2_registration_enhancements',
    up: (db) => {
      db.exec(`
        ALTER TABLE categories ADD COLUMN seeding_rule TEXT NOT NULL DEFAULT 'standard' CHECK (
          seeding_rule IN ('standard', 'manual', 'random')
        );

        CREATE TABLE IF NOT EXISTS teams (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          tournament_id INTEGER NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
          club_id INTEGER NULL REFERENCES clubs(id) ON DELETE SET NULL,
          name TEXT NOT NULL,
          manager_name TEXT NOT NULL DEFAULT '',
          contact_phone TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'confirmed' CHECK (
            status IN ('pending', 'confirmed', 'waitlisted', 'rejected', 'withdrawn')
          ),
          notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          UNIQUE (tournament_id, name)
        );

        CREATE TABLE IF NOT EXISTS team_roster (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
          player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
          role TEXT NOT NULL DEFAULT 'player',
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          UNIQUE (team_id, player_id)
        );

        ALTER TABLE entries ADD COLUMN team_id INTEGER NULL REFERENCES teams(id) ON DELETE SET NULL;
        ALTER TABLE entries ADD COLUMN player_a_name_snapshot TEXT NOT NULL DEFAULT '';
        ALTER TABLE entries ADD COLUMN player_b_name_snapshot TEXT NOT NULL DEFAULT '';
        ALTER TABLE entries ADD COLUMN notes TEXT NOT NULL DEFAULT '';
        ALTER TABLE entries ADD COLUMN updated_at TEXT NOT NULL DEFAULT '';

        CREATE INDEX IF NOT EXISTS idx_teams_tournament ON teams (tournament_id);
        CREATE INDEX IF NOT EXISTS idx_team_roster_team ON team_roster (team_id);
        CREATE INDEX IF NOT EXISTS idx_players_club ON players (club_id);
        CREATE INDEX IF NOT EXISTS idx_entries_players ON entries (category_id, player_a_id, player_b_id);
      `);
    },
  },
  {
    version: 4,
    name: '004_phase3_draw_competition_engine',
    up: (db) => {
      db.exec(`
        ALTER TABLE matches ADD COLUMN loser_next_match_id INTEGER NULL REFERENCES matches(id) ON DELETE SET NULL;
        ALTER TABLE matches ADD COLUMN loser_next_match_slot TEXT NULL CHECK (loser_next_match_slot IN ('A', 'B'));
        ALTER TABLE matches ADD COLUMN is_bye INTEGER NOT NULL DEFAULT 0 CHECK (is_bye IN (0, 1));
        ALTER TABLE matches ADD COLUMN match_number INTEGER NULL;

        CREATE TABLE IF NOT EXISTS category_draws (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          tournament_id INTEGER NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
          category_id INTEGER NOT NULL UNIQUE REFERENCES categories(id) ON DELETE CASCADE,
          format TEXT NOT NULL CHECK (
            format IN ('single_elimination', 'double_elimination', 'round_robin', 'group_knockout', 'league', 'custom')
          ),
          seeding_rule TEXT NOT NULL DEFAULT 'standard' CHECK (
            seeding_rule IN ('standard', 'manual', 'random')
          ),
          draw_size INTEGER NOT NULL DEFAULT 0,
          participant_count INTEGER NOT NULL DEFAULT 0,
          seed_count INTEGER NOT NULL DEFAULT 0,
          bye_count INTEGER NOT NULL DEFAULT 0,
          group_count INTEGER NOT NULL DEFAULT 1,
          qualifiers_per_group INTEGER NOT NULL DEFAULT 2,
          third_place_playoff INTEGER NOT NULL DEFAULT 0 CHECK (third_place_playoff IN (0, 1)),
          status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
          published_at TEXT NULL,
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );

        CREATE TABLE IF NOT EXISTS draw_slots (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
          group_name TEXT NOT NULL DEFAULT 'MAIN',
          slot_number INTEGER NOT NULL,
          entry_id INTEGER NULL REFERENCES entries(id) ON DELETE SET NULL,
          is_bye INTEGER NOT NULL DEFAULT 0 CHECK (is_bye IN (0, 1)),
          seed_number INTEGER NULL,
          UNIQUE (category_id, group_name, slot_number)
        );

        CREATE INDEX IF NOT EXISTS idx_category_draws_tournament ON category_draws (tournament_id);
        CREATE INDEX IF NOT EXISTS idx_draw_slots_category ON draw_slots (category_id, group_name, slot_number);
        CREATE INDEX IF NOT EXISTS idx_matches_category_bracket ON matches (category_id, bracket_section, round_number, match_order);
      `);
    },
  },
  {
    version: 5,
    name: '005_phase4_match_operations_scoring',
    up: (db) => {
      db.exec(`
        ALTER TABLE matches ADD COLUMN service_judge_name TEXT NOT NULL DEFAULT '';
        ALTER TABLE matches ADD COLUMN started_at TEXT NULL;
        ALTER TABLE matches ADD COLUMN ended_at TEXT NULL;
        ALTER TABLE matches ADD COLUMN shuttles_used INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE matches ADD COLUMN outcome_type TEXT NOT NULL DEFAULT 'normal' CHECK (
          outcome_type IN ('normal', 'walkover', 'retired', 'abandoned')
        );
        ALTER TABLE matches ADD COLUMN outcome_reason TEXT NOT NULL DEFAULT '';
        ALTER TABLE courts ADD COLUMN notes TEXT NOT NULL DEFAULT '';

        CREATE INDEX IF NOT EXISTS idx_matches_schedule ON matches (tournament_id, scheduled_date, scheduled_time, court_id);
      `);
    },
  },
  {
    version: 6,
    name: '006_phase5_analytics_and_finance_indexes',
    up: (db) => {
      db.exec(`
        CREATE INDEX IF NOT EXISTS idx_financial_records_tournament ON financial_records (tournament_id, recorded_date, record_type);
        CREATE INDEX IF NOT EXISTS idx_entries_payment ON entries (tournament_id, payment_status, category_id);
        UPDATE app_settings SET enable_financial_module = 1 WHERE id = 1;
      `);
    },
  },
];

export function runMigrations(db: Database.Database): {
  schemaVersion: number;
  appliedMigrations: string[];
  newlyApplied: string[];
} {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );
  `);

  const appliedRows = db
    .prepare('SELECT version, name FROM schema_migrations ORDER BY version ASC')
    .all() as Array<{ version: number; name: string }>;

  const appliedVersions = new Set(appliedRows.map((row) => row.version));
  const newlyApplied: string[] = [];

  for (const migration of MIGRATIONS) {
    if (!appliedVersions.has(migration.version)) {
      const applyTx = db.transaction(() => {
        migration.up(db);
        db.prepare('INSERT INTO schema_migrations (version, name) VALUES (?, ?)').run(
          migration.version,
          migration.name
        );
      });
      applyTx();
      newlyApplied.push(migration.name);
      appliedRows.push({ version: migration.version, name: migration.name });
    }
  }

  const schemaVersion = appliedRows.length > 0 ? appliedRows[appliedRows.length - 1].version : 0;
  return {
    schemaVersion,
    appliedMigrations: appliedRows.map((r) => r.name),
    newlyApplied,
  };
}
