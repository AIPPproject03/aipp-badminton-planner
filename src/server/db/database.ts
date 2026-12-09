import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { runMigrations } from './migrations';
import type { BackupRecord, DatabaseStorageInfo, IntegrityCheckResult } from '../../shared/types';

const SQLITE_HEADER_MAGIC = 'SQLite format 3\0';
const BACKUP_NAME_ALLOWLIST = /^aipp-backup-[\w.-]+\.sqlite$/;

export interface DatabaseManagerOptions {
  dataDir?: string;
  dbFilename?: string;
  runtimeMode?: 'electron' | 'web-local';
  appVersion?: string;
}

export class DatabaseManager {
  private db: Database.Database;
  private readonly dataDir: string;
  private readonly backupsDir: string;
  private readonly dbPath: string;
  private readonly runtimeMode: 'electron' | 'web-local';
  private readonly appVersion: string;
  private schemaVersion = 0;
  private appliedMigrations: string[] = [];
  private lastIntegrityStatus: 'ok' | 'unchecked' | 'error' = 'unchecked';

  constructor(options: DatabaseManagerOptions = {}) {
    this.dataDir = path.resolve(options.dataDir ?? path.join(process.cwd(), 'data'));
    this.backupsDir = path.join(this.dataDir, 'backups');
    this.dbPath = path.join(this.dataDir, options.dbFilename ?? 'aipp-badminton-planner.sqlite');
    this.runtimeMode = options.runtimeMode ?? 'web-local';
    this.appVersion = options.appVersion ?? '1.0.0';

    fs.mkdirSync(this.dataDir, { recursive: true });
    fs.mkdirSync(this.backupsDir, { recursive: true });

    this.db = this.openDatabase();
    this.initialize();
  }

  private openDatabase(): Database.Database {
    const instance = new Database(this.dbPath);
    instance.pragma('foreign_keys = ON');
    instance.pragma('journal_mode = WAL');
    instance.pragma('synchronous = NORMAL');
    instance.pragma('busy_timeout = 5000');
    return instance;
  }

  private initialize(): void {
    const migrationState = runMigrations(this.db);
    this.schemaVersion = migrationState.schemaVersion;
    this.appliedMigrations = migrationState.appliedMigrations;

    const integrity = this.runIntegrityCheck(false);
    this.lastIntegrityStatus = integrity.ok ? 'ok' : 'error';

    if (migrationState.newlyApplied.length > 0) {
      this.logActivity(
        'success',
        'database',
        'Database initialized',
        `Applied migrations: ${migrationState.newlyApplied.join(', ')}`
      );
    }
  }

  public getConnection(): Database.Database {
    return this.db;
  }

  public getDbPath(): string {
    return this.dbPath;
  }

  public getBackupsDir(): string {
    return this.backupsDir;
  }

  public logActivity(
    level: 'info' | 'success' | 'warning' | 'error',
    category: string,
    action: string,
    details: string
  ): void {
    this.db
      .prepare(
        `INSERT INTO activity_logs (level, category, action, details) VALUES (?, ?, ?, ?)`
      )
      .run(level, category, action, details);
  }

  public runIntegrityCheck(logResult = true): IntegrityCheckResult {
    const rows = this.db.pragma('integrity_check') as Array<{ integrity_check: string }>;
    const messages = rows.map((row) => row.integrity_check);
    const ok = messages.length === 1 && messages[0].toLowerCase() === 'ok';
    this.lastIntegrityStatus = ok ? 'ok' : 'error';

    if (logResult) {
      this.logActivity(
        ok ? 'success' : 'error',
        'database',
        ok ? 'Integrity check passed' : 'Integrity check reported issues',
        messages.join('; ')
      );
    }

    return {
      ok,
      messages,
      checkedAt: new Date().toISOString(),
    };
  }

  public getStorageInfo(): DatabaseStorageInfo {
    let dbSizeBytes = 0;
    for (const candidate of [this.dbPath, `${this.dbPath}-wal`, `${this.dbPath}-shm`]) {
      try {
        dbSizeBytes += fs.statSync(candidate).size;
      } catch {
        // Sidecar file may not exist yet
      }
    }

    const journalRow = this.db.pragma('journal_mode', { simple: true }) as string;
    const lastBackupRow = this.db
      .prepare('SELECT created_at FROM db_backups ORDER BY id DESC LIMIT 1')
      .get() as { created_at: string } | undefined;
    const backupCountRow = this.db
      .prepare('SELECT COUNT(*) as cnt FROM db_backups')
      .get() as { cnt: number };

    const trackedTables = [
      'tournaments',
      'categories',
      'clubs',
      'players',
      'entries',
      'courts',
      'matches',
      'financial_records',
    ];

    const tableCounts: Record<string, number> = {};
    for (const table of trackedTables) {
      const row = this.db.prepare(`SELECT COUNT(*) as cnt FROM ${table}`).get() as { cnt: number };
      tableCounts[table] = row.cnt;
    }

    return {
      dbPath: this.dbPath,
      dbSizeBytes,
      journalMode: String(journalRow ?? 'wal'),
      schemaVersion: this.schemaVersion,
      appliedMigrations: [...this.appliedMigrations],
      lastBackupAt: lastBackupRow?.created_at ?? null,
      backupCount: backupCountRow.cnt,
      appVersion: this.appVersion,
      runtimeMode: this.runtimeMode,
      integrityStatus: this.lastIntegrityStatus,
      tableCounts,
    };
  }

  public async createBackup(reason = 'Manual backup'): Promise<BackupRecord> {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const safeFilename = `aipp-backup-${stamp}.sqlite`;
    const destinationPath = this.resolveConfinedBackupPath(safeFilename);

    await this.db.backup(destinationPath);
    const sizeBytes = fs.statSync(destinationPath).size;

    const info = this.db
      .prepare(
        `INSERT INTO db_backups (filename, size_bytes, reason) VALUES (?, ?, ?)`
      )
      .run(safeFilename, sizeBytes, reason);

    const row = this.db
      .prepare('SELECT id, filename, size_bytes, reason, created_at FROM db_backups WHERE id = ?')
      .get(info.lastInsertRowid) as {
      id: number;
      filename: string;
      size_bytes: number;
      reason: string;
      created_at: string;
    };

    this.logActivity(
      'success',
      'backup',
      'Database backup created',
      `${safeFilename} (${sizeBytes} bytes) — ${reason}`
    );

    return {
      id: row.id,
      filename: row.filename,
      sizeBytes: row.size_bytes,
      reason: row.reason,
      createdAt: row.created_at,
      existsOnDisk: true,
    };
  }

  public listBackups(): BackupRecord[] {
    const rows = this.db
      .prepare('SELECT id, filename, size_bytes, reason, created_at FROM db_backups ORDER BY id DESC LIMIT 50')
      .all() as Array<{
      id: number;
      filename: string;
      size_bytes: number;
      reason: string;
      created_at: string;
    }>;

    return rows.map((row) => {
      let existsOnDisk = false;
      try {
        const resolved = this.resolveConfinedBackupPath(row.filename);
        existsOnDisk = fs.existsSync(resolved);
      } catch {
        existsOnDisk = false;
      }

      return {
        id: row.id,
        filename: row.filename,
        sizeBytes: row.size_bytes,
        reason: row.reason,
        createdAt: row.created_at,
        existsOnDisk,
      };
    });
  }

  public async restoreBackup(filename: string): Promise<{ restoredFrom: string; safetyBackup: string }> {
    const sourcePath = this.resolveConfinedBackupPath(filename);

    if (!fs.existsSync(sourcePath)) {
      throw new Error(`Backup file not found: ${filename}`);
    }

    if (!this.isValidSqliteFile(sourcePath)) {
      throw new Error('Selected file is not a valid SQLite 3 database.');
    }

    const safetyRecord = await this.createBackup(`Pre-restore safety snapshot before ${filename}`);

    this.db.close();

    try {
      for (const suffix of ['-wal', '-shm']) {
        const sidecar = `${this.dbPath}${suffix}`;
        if (fs.existsSync(sidecar)) {
          fs.unlinkSync(sidecar);
        }
      }

      fs.copyFileSync(sourcePath, this.dbPath);
      this.db = this.openDatabase();
      const migrationState = runMigrations(this.db);
      this.schemaVersion = migrationState.schemaVersion;
      this.appliedMigrations = migrationState.appliedMigrations;

      const integrity = this.runIntegrityCheck(false);
      if (!integrity.ok) {
        throw new Error('Restored database failed integrity verification.');
      }

      this.logActivity(
        'warning',
        'backup',
        'Database restored from backup',
        `Restored from ${filename}. Safety copy: ${safetyRecord.filename}`
      );

      return {
        restoredFrom: filename,
        safetyBackup: safetyRecord.filename,
      };
    } catch (error) {
      // Attempt recovery from the safety snapshot if restore fails mid-way
      const safetyPath = this.resolveConfinedBackupPath(safetyRecord.filename);
      if (fs.existsSync(safetyPath)) {
        fs.copyFileSync(safetyPath, this.dbPath);
      }
      this.db = this.openDatabase();
      this.initialize();
      throw error;
    }
  }

  private resolveConfinedBackupPath(filename: string): string {
    const cleanName = path.basename(filename);
    if (!BACKUP_NAME_ALLOWLIST.test(cleanName)) {
      throw new Error('Invalid backup filename');
    }
    const resolved = path.resolve(this.backupsDir, cleanName);
    if (!resolved.startsWith(this.backupsDir + path.sep)) {
      throw new Error('Path traversal rejected');
    }
    return resolved;
  }

  private isValidSqliteFile(filePath: string): boolean {
    const fd = fs.openSync(filePath, 'r');
    try {
      const buffer = Buffer.alloc(16);
      const bytesRead = fs.readSync(fd, buffer, 0, 16, 0);
      return bytesRead === 16 && buffer.toString('utf8') === SQLITE_HEADER_MAGIC;
    } finally {
      fs.closeSync(fd);
    }
  }

  public close(): void {
    if (this.db && this.db.open) {
      try {
        this.db.pragma('wal_checkpoint(TRUNCATE)');
      } catch {
        // Ignore checkpoint error during shutdown
      }
      this.db.close();
    }
  }
}
