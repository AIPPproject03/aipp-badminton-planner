import { app, BrowserWindow, dialog, ipcMain, session } from 'electron';
import fs from 'fs';
import path from 'path';
import { DatabaseManager } from '../src/server/db/database';
import { AppService } from '../src/server/services/appService';
import { DrawService } from '../src/server/services/drawService';
import { MatchOperationsService } from '../src/server/services/matchOperationsService';
import { StandingsAndFinanceService } from '../src/server/services/standingsAndFinanceService';
import { DomainValidationError, TournamentDataService } from '../src/server/services/tournamentDataService';
import { tournamentStatusEnum } from '../src/shared/validation';

let mainWindow: BrowserWindow | null = null;
let dbManager: DatabaseManager | null = null;
let appService: AppService | null = null;
let tournamentService: TournamentDataService | null = null;
let drawService: DrawService | null = null;
let matchOpsService: MatchOperationsService | null = null;
let standingsFinanceService: StandingsAndFinanceService | null = null;

function assertPositiveId(raw: unknown, label = 'identifier'): number {
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isInteger(num) || num <= 0) {
    throw new DomainValidationError(`Invalid numeric ${label}.`);
  }
  return num;
}

function assertOptionalPositiveId(raw: unknown, label = 'identifier'): number | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  return assertPositiveId(raw, label);
}

function sanitizeDownloadFilename(rawName: string): string {
  const base = path.basename(rawName || 'aipp-document').replace(/[<>:"/\\|?*\x00-\x1F]/g, '_');
  return base.trim() || 'aipp-document';
}

function initBackend(): void {
  const userDataDir = path.join(app.getPath('userData'), 'aipp-data');
  dbManager = new DatabaseManager({
    dataDir: userDataDir,
    runtimeMode: 'electron',
    appVersion: app.getVersion() || '1.0.0',
  });
  appService = new AppService(dbManager);
  tournamentService = new TournamentDataService(dbManager);
  drawService = new DrawService(dbManager);
  matchOpsService = new MatchOperationsService(dbManager);
  standingsFinanceService = new StandingsAndFinanceService(dbManager);
}

function registerIpcHandlers(): void {
  const getService = (): AppService => {
    if (!appService) {
      throw new Error('Application database service is not initialized');
    }
    return appService;
  };
  const getTournamentService = (): TournamentDataService => {
    if (!tournamentService) {
      throw new Error('Tournament data service is not initialized');
    }
    return tournamentService;
  };
  const getDrawService = (): DrawService => {
    if (!drawService) {
      throw new Error('Draw competition service is not initialized');
    }
    return drawService;
  };
  const getMatchOpsService = (): MatchOperationsService => {
    if (!matchOpsService) {
      throw new Error('Match operations service is not initialized');
    }
    return matchOpsService;
  };
  const getStandingsFinanceService = (): StandingsAndFinanceService => {
    if (!standingsFinanceService) {
      throw new Error('Standings and finance service is not initialized');
    }
    return standingsFinanceService;
  };

  ipcMain.handle('aipp:dashboard:get', () => getService().getDashboardOverview());
  ipcMain.handle('aipp:settings:get', () => getService().getSettings());
  ipcMain.handle('aipp:settings:update', (_event, payload: unknown) =>
    getService().updateSettings(payload)
  );
  ipcMain.handle('aipp:search:query', (_event, query: unknown) =>
    getService().globalSearch({ q: typeof query === 'string' ? query : '' })
  );
  ipcMain.handle('aipp:notifications:list', () => getService().getNotifications(30));
  ipcMain.handle('aipp:notifications:read', (_event, payload: unknown) =>
    getService().markNotificationRead(payload)
  );
  ipcMain.handle('aipp:database:status', () => ({
    storage: getService().getStorageInfo(),
    backups: getService().listBackups(),
  }));
  ipcMain.handle('aipp:database:integrity', () => getService().runIntegrityCheck());
  ipcMain.handle('aipp:database:backup', (_event, payload: unknown) =>
    getService().createBackup(payload)
  );
  ipcMain.handle('aipp:database:restore', (_event, payload: unknown) =>
    getService().restoreBackup(payload)
  );

  // Phase 2 IPC Handlers
  ipcMain.handle('aipp:tournaments:list', (_e, includeArchived = true) =>
    getTournamentService().listTournaments(Boolean(includeArchived))
  );
  ipcMain.handle('aipp:tournaments:create', (_e, payload: unknown) =>
    getTournamentService().createTournament(payload)
  );
  ipcMain.handle('aipp:tournaments:update', (_e, id: unknown, payload: unknown) =>
    getTournamentService().updateTournament(assertPositiveId(id, 'tournamentId'), payload)
  );
  ipcMain.handle('aipp:tournaments:duplicate', (_e, id: unknown) =>
    getTournamentService().duplicateTournament(assertPositiveId(id, 'tournamentId'))
  );
  ipcMain.handle('aipp:tournaments:status', (_e, id: unknown, status: unknown) =>
    getTournamentService().setTournamentStatus(
      assertPositiveId(id, 'tournamentId'),
      tournamentStatusEnum.parse(status)
    )
  );
  ipcMain.handle('aipp:tournaments:delete', (_e, id: unknown) =>
    getTournamentService().deleteTournament(assertPositiveId(id, 'tournamentId'))
  );

  ipcMain.handle('aipp:categories:list', (_e, tournamentId: unknown) =>
    getTournamentService().listCategories(assertPositiveId(tournamentId, 'tournamentId'))
  );
  ipcMain.handle('aipp:categories:presets', (_e, tournamentId: unknown) =>
    getTournamentService().createStandardCategories(assertPositiveId(tournamentId, 'tournamentId'))
  );
  ipcMain.handle('aipp:categories:create', (_e, payload: unknown) =>
    getTournamentService().createCategory(payload)
  );
  ipcMain.handle('aipp:categories:update', (_e, id: unknown, payload: unknown) =>
    getTournamentService().updateCategory(assertPositiveId(id, 'categoryId'), payload)
  );
  ipcMain.handle('aipp:categories:delete', (_e, id: unknown) =>
    getTournamentService().deleteCategory(assertPositiveId(id, 'categoryId'))
  );

  ipcMain.handle('aipp:clubs:list', () => getTournamentService().listClubs());
  ipcMain.handle('aipp:clubs:create', (_e, payload: unknown) =>
    getTournamentService().createClub(payload)
  );
  ipcMain.handle('aipp:clubs:update', (_e, id: unknown, payload: unknown) =>
    getTournamentService().updateClub(assertPositiveId(id, 'clubId'), payload)
  );
  ipcMain.handle('aipp:clubs:delete', (_e, id: unknown) =>
    getTournamentService().deleteClub(assertPositiveId(id, 'clubId'))
  );

  ipcMain.handle('aipp:players:list', () => getTournamentService().listPlayers());
  ipcMain.handle('aipp:players:create', (_e, payload: unknown) =>
    getTournamentService().createPlayer(payload)
  );
  ipcMain.handle('aipp:players:update', (_e, id: unknown, payload: unknown) =>
    getTournamentService().updatePlayer(assertPositiveId(id, 'playerId'), payload)
  );
  ipcMain.handle('aipp:players:delete', (_e, id: unknown) =>
    getTournamentService().deletePlayer(assertPositiveId(id, 'playerId'))
  );
  ipcMain.handle('aipp:players:history', (_e, id: unknown) =>
    getTournamentService().getPlayerHistory(assertPositiveId(id, 'playerId'))
  );
  ipcMain.handle('aipp:players:importCsv', (_e, csvText: unknown) =>
    getTournamentService().importPlayersCsv({
      csvText: typeof csvText === 'string' ? csvText : '',
    })
  );
  ipcMain.handle('aipp:players:exportCsv', () => ({
    csvText: getTournamentService().exportPlayersCsv(),
  }));

  ipcMain.handle('aipp:teams:list', (_e, tournamentId: unknown) =>
    getTournamentService().listTeams(assertPositiveId(tournamentId, 'tournamentId'))
  );
  ipcMain.handle('aipp:teams:create', (_e, payload: unknown) =>
    getTournamentService().createTeam(payload)
  );
  ipcMain.handle('aipp:teams:update', (_e, id: unknown, payload: unknown) =>
    getTournamentService().updateTeam(assertPositiveId(id, 'teamId'), payload)
  );
  ipcMain.handle('aipp:teams:delete', (_e, id: unknown) =>
    getTournamentService().deleteTeam(assertPositiveId(id, 'teamId'))
  );

  ipcMain.handle('aipp:entries:list', (_e, tournamentId: unknown, categoryId?: unknown) =>
    getTournamentService().listEntries(
      assertPositiveId(tournamentId, 'tournamentId'),
      assertOptionalPositiveId(categoryId, 'categoryId')
    )
  );
  ipcMain.handle('aipp:entries:create', (_e, payload: unknown) =>
    getTournamentService().createEntry(payload)
  );
  ipcMain.handle('aipp:entries:update', (_e, id: unknown, payload: unknown) =>
    getTournamentService().updateEntry(assertPositiveId(id, 'entryId'), payload)
  );
  ipcMain.handle('aipp:entries:delete', (_e, id: unknown) =>
    getTournamentService().deleteEntry(assertPositiveId(id, 'entryId'))
  );
  ipcMain.handle('aipp:entries:exportCsv', (_e, tournamentId: unknown, categoryId?: unknown) => ({
    csvText: getTournamentService().exportEntriesCsv(
      assertPositiveId(tournamentId, 'tournamentId'),
      assertOptionalPositiveId(categoryId, 'categoryId')
    ),
  }));

  // Phase 3 IPC Handlers: Draws & Competition Engine
  ipcMain.handle('aipp:draws:listTournament', (_e, tournamentId: unknown) =>
    getDrawService().listTournamentDraws(assertPositiveId(tournamentId, 'tournamentId'))
  );
  ipcMain.handle('aipp:draws:getCategory', (_e, categoryId: unknown) =>
    getDrawService().getCategoryDraw(assertPositiveId(categoryId, 'categoryId'))
  );
  ipcMain.handle('aipp:draws:generate', (_e, payload: unknown) =>
    getDrawService().generateDraw(payload)
  );
  ipcMain.handle('aipp:draws:swapSlots', (_e, payload: unknown) =>
    getDrawService().swapDrawSlots(payload)
  );
  ipcMain.handle('aipp:draws:publish', (_e, categoryId: unknown) =>
    getDrawService().publishDraw(assertPositiveId(categoryId, 'categoryId'))
  );
  ipcMain.handle('aipp:draws:unpublish', (_e, categoryId: unknown) =>
    getDrawService().unpublishDraw(assertPositiveId(categoryId, 'categoryId'))
  );
  ipcMain.handle('aipp:draws:reset', (_e, categoryId: unknown) =>
    getDrawService().resetDraw(assertPositiveId(categoryId, 'categoryId'))
  );
  ipcMain.handle('aipp:draws:advanceQualifiers', (_e, categoryId: unknown) =>
    getDrawService().advanceGroupQualifiers(assertPositiveId(categoryId, 'categoryId'))
  );

  // Phase 4 IPC Handlers: Match Operations, Courts, Scheduling, Scoring & Live Control
  ipcMain.handle('aipp:courts:list', (_e, tournamentId: unknown) =>
    getMatchOpsService().listCourts(assertPositiveId(tournamentId, 'tournamentId'))
  );
  ipcMain.handle('aipp:courts:create', (_e, payload: unknown) =>
    getMatchOpsService().createCourt(payload)
  );
  ipcMain.handle('aipp:courts:update', (_e, id: unknown, payload: unknown) =>
    getMatchOpsService().updateCourt(assertPositiveId(id, 'courtId'), payload)
  );
  ipcMain.handle('aipp:courts:delete', (_e, id: unknown) =>
    getMatchOpsService().deleteCourt(assertPositiveId(id, 'courtId'))
  );
  ipcMain.handle('aipp:matches:list', (_e, tournamentId: unknown, filters?: Record<string, unknown>) =>
    getMatchOpsService().listTournamentMatches(
      assertPositiveId(tournamentId, 'tournamentId'),
      (filters && typeof filters === 'object' ? filters : {}) as never
    )
  );
  ipcMain.handle('aipp:matches:detail', (_e, matchId: unknown) =>
    getMatchOpsService().getMatchDetail(assertPositiveId(matchId, 'matchId'))
  );
  ipcMain.handle('aipp:schedule:conflicts', (_e, tournamentId: unknown) =>
    getMatchOpsService().listScheduleConflicts(assertPositiveId(tournamentId, 'tournamentId'))
  );
  ipcMain.handle('aipp:matches:schedule', (_e, matchId: unknown, payload: unknown) =>
    getMatchOpsService().updateMatchSchedule(assertPositiveId(matchId, 'matchId'), payload)
  );
  ipcMain.handle('aipp:schedule:auto', (_e, payload: unknown) =>
    getMatchOpsService().autoScheduleMatches(payload)
  );
  ipcMain.handle('aipp:schedule:clear', (_e, tournamentId: unknown) =>
    getMatchOpsService().clearTournamentSchedule(assertPositiveId(tournamentId, 'tournamentId'))
  );
  ipcMain.handle('aipp:matches:status', (_e, matchId: unknown, payload: unknown) =>
    getMatchOpsService().updateMatchStatus(assertPositiveId(matchId, 'matchId'), payload)
  );
  ipcMain.handle('aipp:matches:score', (_e, matchId: unknown, payload: unknown) =>
    getMatchOpsService().submitMatchScore(assertPositiveId(matchId, 'matchId'), payload)
  );
  ipcMain.handle('aipp:liveControl:get', (_e, tournamentId: unknown) =>
    getMatchOpsService().getLiveControlOverview(assertPositiveId(tournamentId, 'tournamentId'))
  );

  // Phase 5 IPC Handlers
  ipcMain.handle('aipp:standings:get', (_e, tournamentId: unknown) =>
    getStandingsFinanceService().getTournamentStandings(assertPositiveId(tournamentId, 'tournamentId'))
  );
  ipcMain.handle('aipp:reports:bundle', (_e, tournamentId: unknown) =>
    getStandingsFinanceService().getTournamentReportBundle(assertPositiveId(tournamentId, 'tournamentId'))
  );
  ipcMain.handle('aipp:finance:get', (_e, tournamentId: unknown) =>
    getStandingsFinanceService().getFinancialOverview(assertPositiveId(tournamentId, 'tournamentId'))
  );
  ipcMain.handle('aipp:finance:create', (_e, payload: unknown) =>
    getStandingsFinanceService().createFinancialRecord(payload)
  );
  ipcMain.handle('aipp:finance:update', (_e, id: unknown, payload: unknown) =>
    getStandingsFinanceService().updateFinancialRecord(assertPositiveId(id, 'financialRecordId'), payload)
  );
  ipcMain.handle('aipp:finance:delete', (_e, id: unknown) =>
    getStandingsFinanceService().deleteFinancialRecord(assertPositiveId(id, 'financialRecordId'))
  );
  ipcMain.handle('aipp:entries:markPaid', (_e, entryId: unknown, payload: unknown) =>
    getStandingsFinanceService().markEntryPaid(assertPositiveId(entryId, 'entryId'), payload)
  );
}

function resolveRendererEntryPath(): string {
  const candidates = [
    path.join(app.getAppPath(), 'dist', 'index.html'),
    path.join(__dirname, '../../dist/index.html'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return candidates[0];
}

function createWindow(): void {
  const iconCandidates = [
    path.join(app.getAppPath(), 'build', 'icon.png'),
    path.join(__dirname, '../../build/icon.png'),
  ];
  const iconPath = iconCandidates.find((p) => fs.existsSync(p));

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 720,
    title: 'AIPP Badminton Planner',
    backgroundColor: '#F8F9FA',
    autoHideMenuBar: true,
    ...(iconPath ? { icon: iconPath } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  // Security: deny opening external/arbitrary popup windows
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  const devUrl = process.env.AIPP_ELECTRON_DEV_URL;
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    if (devUrl && targetUrl.startsWith(devUrl)) return;
    if (targetUrl.startsWith('file://')) return;
    event.preventDefault();
  });

  // Safe file download dialog options for exported PDF / Excel / CSV files
  session.defaultSession.on('will-download', (_event, item) => {
    const cleanName = sanitizeDownloadFilename(item.getFilename());
    item.setSaveDialogOptions({
      title: 'Simpan Dokumen — AIPP Badminton Planner',
      defaultPath: path.join(app.getPath('downloads'), cleanName),
    });
  });

  if (devUrl) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadFile(resolveRendererEntryPath());
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    try {
      initBackend();
      registerIpcHandlers();
      createWindow();
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      dialog.showErrorBox(
        'AIPP Badminton Planner — Startup Error',
        `Gagal memulai database atau layanan lokal:\n\n${msg}`
      );
      app.quit();
      return;
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      }
    });
  });
}

app.on('before-quit', () => {
  dbManager?.close();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
