import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { ZodError } from 'zod';
import { DatabaseManager } from './src/server/db/database';
import { AppService } from './src/server/services/appService';
import { DrawService } from './src/server/services/drawService';
import { MatchOperationsService } from './src/server/services/matchOperationsService';
import { StandingsAndFinanceService } from './src/server/services/standingsAndFinanceService';
import {
  DomainValidationError,
  TournamentDataService,
} from './src/server/services/tournamentDataService';
import { tournamentStatusEnum } from './src/shared/validation';

const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

function parsePositiveId(raw: string): number {
  const num = Number(raw);
  if (!Number.isInteger(num) || num <= 0) {
    throw new DomainValidationError('Invalid numeric identifier.');
  }
  return num;
}

async function startServer() {
  const dataDir = process.env.AIPP_DATA_DIR || path.resolve(process.cwd(), 'data');
  const dbManager = new DatabaseManager({
    dataDir,
    runtimeMode: 'web-local',
    appVersion: '1.0.0',
  });
  const appService = new AppService(dbManager);
  const tournamentService = new TournamentDataService(dbManager);
  const drawService = new DrawService(dbManager);
  const matchOpsService = new MatchOperationsService(dbManager);
  const standingsFinanceService = new StandingsAndFinanceService(dbManager);

  const app = express();
  app.use(express.json({ limit: '4mb' }));

  // Helper to surface clean validation errors without leaking internals
  const handleRouteError = (res: express.Response, err: unknown) => {
    if (err instanceof ZodError) {
      res.status(400).json({
        error: 'Validation failed',
        issues: err.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
      return;
    }
    if (err instanceof DomainValidationError) {
      res.status(400).json({ error: err.message });
      return;
    }
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    res.status(500).json({ error: message });
  };

  // --- Phase 1 API Routes ---
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, storage: appService.getStorageInfo() });
  });

  app.get('/api/dashboard', (_req, res) => {
    try {
      res.json(appService.getDashboardOverview());
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get('/api/settings', (_req, res) => {
    try {
      res.json(appService.getSettings());
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.put('/api/settings', (req, res) => {
    try {
      const updated = appService.updateSettings(req.body);
      res.json(updated);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get('/api/search', (req, res) => {
    try {
      const query = typeof req.query.q === 'string' ? req.query.q : '';
      res.json(appService.globalSearch({ q: query }));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get('/api/notifications', (_req, res) => {
    try {
      res.json(appService.getNotifications(30));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/notifications/read', (req, res) => {
    try {
      res.json(appService.markNotificationRead(req.body));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get('/api/database/status', (_req, res) => {
    try {
      res.json({
        storage: appService.getStorageInfo(),
        backups: appService.listBackups(),
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/database/integrity', (_req, res) => {
    try {
      res.json(appService.runIntegrityCheck());
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/database/backups', async (req, res) => {
    try {
      const record = await appService.createBackup(req.body);
      res.status(201).json(record);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/database/restore', async (req, res) => {
    try {
      const result = await appService.restoreBackup(req.body);
      res.json(result);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // --- Phase 2 API Routes: Tournaments, Categories, Clubs, Players, Teams, Entries ---

  app.get('/api/tournaments', (req, res) => {
    try {
      const includeArchived = req.query.includeArchived !== 'false';
      res.json(tournamentService.listTournaments(includeArchived));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/tournaments', (req, res) => {
    try {
      res.status(201).json(tournamentService.createTournament(req.body));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.put('/api/tournaments/:id', (req, res) => {
    try {
      res.json(tournamentService.updateTournament(parsePositiveId(req.params.id), req.body));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/tournaments/:id/duplicate', (req, res) => {
    try {
      res.status(201).json(tournamentService.duplicateTournament(parsePositiveId(req.params.id)));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.patch('/api/tournaments/:id/status', (req, res) => {
    try {
      const status = tournamentStatusEnum.parse(req.body?.status);
      res.json(tournamentService.setTournamentStatus(parsePositiveId(req.params.id), status));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.delete('/api/tournaments/:id', (req, res) => {
    try {
      res.json(tournamentService.deleteTournament(parsePositiveId(req.params.id)));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // Categories
  app.get('/api/tournaments/:id/categories', (req, res) => {
    try {
      res.json(tournamentService.listCategories(parsePositiveId(req.params.id)));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/tournaments/:id/categories/presets', (req, res) => {
    try {
      res
        .status(201)
        .json(tournamentService.createStandardCategories(parsePositiveId(req.params.id)));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/categories', (req, res) => {
    try {
      res.status(201).json(tournamentService.createCategory(req.body));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.put('/api/categories/:id', (req, res) => {
    try {
      res.json(tournamentService.updateCategory(parsePositiveId(req.params.id), req.body));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.delete('/api/categories/:id', (req, res) => {
    try {
      res.json(tournamentService.deleteCategory(parsePositiveId(req.params.id)));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // Clubs
  app.get('/api/clubs', (_req, res) => {
    try {
      res.json(tournamentService.listClubs());
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/clubs', (req, res) => {
    try {
      res.status(201).json(tournamentService.createClub(req.body));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.put('/api/clubs/:id', (req, res) => {
    try {
      res.json(tournamentService.updateClub(parsePositiveId(req.params.id), req.body));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.delete('/api/clubs/:id', (req, res) => {
    try {
      res.json(tournamentService.deleteClub(parsePositiveId(req.params.id)));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // Players
  app.get('/api/players', (_req, res) => {
    try {
      res.json(tournamentService.listPlayers());
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/players', (req, res) => {
    try {
      res.status(201).json(tournamentService.createPlayer(req.body));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.put('/api/players/:id', (req, res) => {
    try {
      res.json(tournamentService.updatePlayer(parsePositiveId(req.params.id), req.body));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.delete('/api/players/:id', (req, res) => {
    try {
      res.json(tournamentService.deletePlayer(parsePositiveId(req.params.id)));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get('/api/players/:id/history', (req, res) => {
    try {
      res.json(tournamentService.getPlayerHistory(parsePositiveId(req.params.id)));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/players/import-csv', (req, res) => {
    try {
      res.json(tournamentService.importPlayersCsv(req.body));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get('/api/players/export-csv', (_req, res) => {
    try {
      res.json({ csvText: tournamentService.exportPlayersCsv() });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // Teams
  app.get('/api/tournaments/:id/teams', (req, res) => {
    try {
      res.json(tournamentService.listTeams(parsePositiveId(req.params.id)));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/teams', (req, res) => {
    try {
      res.status(201).json(tournamentService.createTeam(req.body));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.put('/api/teams/:id', (req, res) => {
    try {
      res.json(tournamentService.updateTeam(parsePositiveId(req.params.id), req.body));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.delete('/api/teams/:id', (req, res) => {
    try {
      res.json(tournamentService.deleteTeam(parsePositiveId(req.params.id)));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // Entries (Registrations)
  app.get('/api/tournaments/:id/entries', (req, res) => {
    try {
      const tournamentId = parsePositiveId(req.params.id);
      const categoryId =
        typeof req.query.categoryId === 'string' && req.query.categoryId !== ''
          ? parsePositiveId(req.query.categoryId)
          : undefined;
      res.json(tournamentService.listEntries(tournamentId, categoryId));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get('/api/tournaments/:id/entries/export-csv', (req, res) => {
    try {
      const tournamentId = parsePositiveId(req.params.id);
      const categoryId =
        typeof req.query.categoryId === 'string' && req.query.categoryId !== ''
          ? parsePositiveId(req.query.categoryId)
          : undefined;
      res.json({ csvText: tournamentService.exportEntriesCsv(tournamentId, categoryId) });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/entries', (req, res) => {
    try {
      res.status(201).json(tournamentService.createEntry(req.body));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.put('/api/entries/:id', (req, res) => {
    try {
      res.json(tournamentService.updateEntry(parsePositiveId(req.params.id), req.body));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.delete('/api/entries/:id', (req, res) => {
    try {
      res.json(tournamentService.deleteEntry(parsePositiveId(req.params.id)));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // --- Phase 3 API Routes: Draw & Competition Engine ---

  app.get('/api/tournaments/:id/draws', (req, res) => {
    try {
      res.json(drawService.listTournamentDraws(parsePositiveId(req.params.id)));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get('/api/draws/category/:categoryId', (req, res) => {
    try {
      res.json(drawService.getCategoryDraw(parsePositiveId(req.params.categoryId)));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/draws/generate', (req, res) => {
    try {
      res.status(201).json(drawService.generateDraw(req.body));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/draws/swap-slots', (req, res) => {
    try {
      res.json(drawService.swapDrawSlots(req.body));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/draws/category/:categoryId/publish', (req, res) => {
    try {
      res.json(drawService.publishDraw(parsePositiveId(req.params.categoryId)));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/draws/category/:categoryId/unpublish', (req, res) => {
    try {
      res.json(drawService.unpublishDraw(parsePositiveId(req.params.categoryId)));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.delete('/api/draws/category/:categoryId', (req, res) => {
    try {
      res.json(drawService.resetDraw(parsePositiveId(req.params.categoryId)));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/draws/category/:categoryId/advance-qualifiers', (req, res) => {
    try {
      res.json(drawService.advanceGroupQualifiers(parsePositiveId(req.params.categoryId)));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // --- Phase 4 API Routes: Courts, Scheduling, Match Operations, Scoring & Live Control ---

  app.get('/api/tournaments/:id/courts', (req, res) => {
    try {
      res.json(matchOpsService.listCourts(parsePositiveId(req.params.id)));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/courts', (req, res) => {
    try {
      res.status(201).json(matchOpsService.createCourt(req.body));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.put('/api/courts/:id', (req, res) => {
    try {
      res.json(matchOpsService.updateCourt(parsePositiveId(req.params.id), req.body));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.delete('/api/courts/:id', (req, res) => {
    try {
      res.json(matchOpsService.deleteCourt(parsePositiveId(req.params.id)));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get('/api/tournaments/:id/matches', (req, res) => {
    try {
      const tournamentId = parsePositiveId(req.params.id);
      const categoryId = req.query.categoryId ? parsePositiveId(String(req.query.categoryId)) : undefined;
      const courtId = req.query.courtId ? parsePositiveId(String(req.query.courtId)) : undefined;
      const status = typeof req.query.status === 'string' && req.query.status ? (req.query.status as never) : undefined;
      const scheduledDate = typeof req.query.scheduledDate === 'string' && req.query.scheduledDate ? req.query.scheduledDate : undefined;
      const includeByes = req.query.includeByes === 'true';
      res.json(
        matchOpsService.listTournamentMatches(tournamentId, {
          categoryId,
          courtId,
          status,
          scheduledDate,
          includeByes,
        })
      );
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get('/api/matches/:id', (req, res) => {
    try {
      res.json(matchOpsService.getMatchDetail(parsePositiveId(req.params.id)));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get('/api/tournaments/:id/conflicts', (req, res) => {
    try {
      res.json(matchOpsService.listScheduleConflicts(parsePositiveId(req.params.id)));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.patch('/api/matches/:id/schedule', (req, res) => {
    try {
      res.json(matchOpsService.updateMatchSchedule(parsePositiveId(req.params.id), req.body));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/schedule/auto', (req, res) => {
    try {
      res.json(matchOpsService.autoScheduleMatches(req.body));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.delete('/api/tournaments/:id/schedule', (req, res) => {
    try {
      res.json(matchOpsService.clearTournamentSchedule(parsePositiveId(req.params.id)));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.patch('/api/matches/:id/status', (req, res) => {
    try {
      res.json(matchOpsService.updateMatchStatus(parsePositiveId(req.params.id), req.body));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/matches/:id/score', (req, res) => {
    try {
      res.json(matchOpsService.submitMatchScore(parsePositiveId(req.params.id), req.body));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get('/api/tournaments/:id/live-control', (req, res) => {
    try {
      res.json(matchOpsService.getLiveControlOverview(parsePositiveId(req.params.id)));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // --- Phase 5 API Routes: BWF Standings, Statistics, Official Reports & Finance ---

  app.get('/api/tournaments/:id/standings', (req, res) => {
    try {
      res.json(standingsFinanceService.getTournamentStandings(parsePositiveId(req.params.id)));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get('/api/tournaments/:id/report-bundle', (req, res) => {
    try {
      res.json(standingsFinanceService.getTournamentReportBundle(parsePositiveId(req.params.id)));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get('/api/tournaments/:id/finance', (req, res) => {
    try {
      res.json(standingsFinanceService.getFinancialOverview(parsePositiveId(req.params.id)));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/finance', (req, res) => {
    try {
      res.status(201).json(standingsFinanceService.createFinancialRecord(req.body));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.put('/api/finance/:id', (req, res) => {
    try {
      res.json(standingsFinanceService.updateFinancialRecord(parsePositiveId(req.params.id), req.body));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.delete('/api/finance/:id', (req, res) => {
    try {
      res.json(standingsFinanceService.deleteFinancialRecord(parsePositiveId(req.params.id)));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/entries/:id/mark-paid', (req, res) => {
    try {
      res.json(standingsFinanceService.markEntryPaid(parsePositiveId(req.params.id), req.body));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // Frontend middleware (Vite in dev, dist in prod)
  if (!IS_PRODUCTION) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`AIPP Badminton Planner listening on http://localhost:${PORT}`);
    console.log(`SQLite database: ${dbManager.getDbPath()}`);
  });

  const gracefulShutdown = () => {
    server.close(() => {
      dbManager.close();
      process.exit(0);
    });
  };

  process.on('SIGINT', gracefulShutdown);
  process.on('SIGTERM', gracefulShutdown);
}

startServer().catch((error) => {
  console.error('Failed to start AIPP Badminton Planner server:', error);
  process.exit(1);
});
