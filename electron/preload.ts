import { contextBridge, ipcRenderer } from 'electron';
import type {
  ActivityLogItem,
  AppSettings,
  AutoSchedulePayload,
  AutoScheduleResult,
  BackupRecord,
  CategoryDrawOverview,
  CategoryRecord,
  ClubRecord,
  CourtRecord,
  CreateEntryPayload,
  CsvImportSummary,
  DashboardOverview,
  DatabaseStorageInfo,
  EntryRecord,
  FinancialOverview,
  FinancialRecord,
  GenerateDrawPayload,
  GlobalSearchResponse,
  IntegrityCheckResult,
  LiveControlOverview,
  MarkEntryPaidPayload,
  MatchAuditRecord,
  MatchStatus,
  OperationalMatchRecord,
  PlayerHistoryItem,
  PlayerRecord,
  ScheduleConflictItem,
  SubmitMatchScorePayload,
  SwapDrawSlotsPayload,
  TeamRecord,
  TournamentDrawSummaryItem,
  TournamentRecord,
  TournamentReportBundle,
  TournamentStandingsOverview,
  TournamentStatus,
  UpdateEntryPayload,
  UpdateMatchSchedulePayload,
  UpdateMatchStatusPayload,
  UpdateSettingsPayload,
  UpsertCategoryPayload,
  UpsertClubPayload,
  UpsertCourtPayload,
  UpsertFinancialRecordPayload,
  UpsertPlayerPayload,
  UpsertTeamPayload,
  UpsertTournamentPayload,
} from '../src/shared/types';

export interface AippDesktopBridge {
  getDashboard: () => Promise<DashboardOverview>;
  getSettings: () => Promise<AppSettings>;
  updateSettings: (payload: UpdateSettingsPayload) => Promise<AppSettings>;
  globalSearch: (query: string) => Promise<GlobalSearchResponse>;
  getNotifications: () => Promise<ActivityLogItem[]>;
  markNotificationRead: (payload: { id?: number; markAll?: boolean }) => Promise<{ updated: number }>;
  getDatabaseStatus: () => Promise<{ storage: DatabaseStorageInfo; backups: BackupRecord[] }>;
  runIntegrityCheck: () => Promise<IntegrityCheckResult>;
  createBackup: (reason?: string) => Promise<BackupRecord>;
  restoreBackup: (filename: string) => Promise<{ restoredFrom: string; safetyBackup: string }>;

  // Phase 2
  listTournaments: (includeArchived?: boolean) => Promise<TournamentRecord[]>;
  createTournament: (payload: UpsertTournamentPayload) => Promise<TournamentRecord>;
  updateTournament: (id: number, payload: UpsertTournamentPayload) => Promise<TournamentRecord>;
  duplicateTournament: (id: number) => Promise<TournamentRecord>;
  setTournamentStatus: (id: number, status: TournamentStatus) => Promise<TournamentRecord>;
  deleteTournament: (id: number) => Promise<{ deleted: boolean }>;

  listCategories: (tournamentId: number) => Promise<CategoryRecord[]>;
  createStandardCategories: (tournamentId: number) => Promise<CategoryRecord[]>;
  createCategory: (payload: UpsertCategoryPayload) => Promise<CategoryRecord>;
  updateCategory: (id: number, payload: UpsertCategoryPayload) => Promise<CategoryRecord>;
  deleteCategory: (id: number) => Promise<{ deleted: boolean }>;

  listClubs: () => Promise<ClubRecord[]>;
  createClub: (payload: UpsertClubPayload) => Promise<ClubRecord>;
  updateClub: (id: number, payload: UpsertClubPayload) => Promise<ClubRecord>;
  deleteClub: (id: number) => Promise<{ deleted: boolean }>;

  listPlayers: () => Promise<PlayerRecord[]>;
  createPlayer: (payload: UpsertPlayerPayload) => Promise<PlayerRecord>;
  updatePlayer: (id: number, payload: UpsertPlayerPayload) => Promise<PlayerRecord>;
  deletePlayer: (id: number) => Promise<{ deleted: boolean }>;
  getPlayerHistory: (id: number) => Promise<PlayerHistoryItem[]>;
  importPlayersCsv: (csvText: string) => Promise<CsvImportSummary>;
  exportPlayersCsv: () => Promise<{ csvText: string }>;

  listTeams: (tournamentId: number) => Promise<TeamRecord[]>;
  createTeam: (payload: UpsertTeamPayload) => Promise<TeamRecord>;
  updateTeam: (id: number, payload: UpsertTeamPayload) => Promise<TeamRecord>;
  deleteTeam: (id: number) => Promise<{ deleted: boolean }>;

  listEntries: (tournamentId: number, categoryId?: number) => Promise<EntryRecord[]>;
  createEntry: (payload: CreateEntryPayload) => Promise<EntryRecord>;
  updateEntry: (id: number, payload: UpdateEntryPayload) => Promise<EntryRecord>;
  deleteEntry: (id: number) => Promise<{ deleted: boolean }>;
  exportEntriesCsv: (tournamentId: number, categoryId?: number) => Promise<{ csvText: string }>;

  // Phase 3
  listTournamentDraws: (tournamentId: number) => Promise<TournamentDrawSummaryItem[]>;
  getCategoryDraw: (categoryId: number) => Promise<CategoryDrawOverview>;
  generateDraw: (payload: GenerateDrawPayload) => Promise<CategoryDrawOverview>;
  swapDrawSlots: (payload: SwapDrawSlotsPayload) => Promise<CategoryDrawOverview>;
  publishDraw: (categoryId: number) => Promise<CategoryDrawOverview>;
  unpublishDraw: (categoryId: number) => Promise<CategoryDrawOverview>;
  resetDraw: (categoryId: number) => Promise<{ reset: boolean }>;
  advanceGroupQualifiers: (categoryId: number) => Promise<CategoryDrawOverview>;

  // Phase 4
  listCourts: (tournamentId: number) => Promise<CourtRecord[]>;
  createCourt: (payload: UpsertCourtPayload) => Promise<CourtRecord>;
  updateCourt: (id: number, payload: UpsertCourtPayload) => Promise<CourtRecord>;
  deleteCourt: (id: number) => Promise<{ deleted: boolean }>;
  listMatches: (
    tournamentId: number,
    filters?: { categoryId?: number; status?: MatchStatus; courtId?: number; scheduledDate?: string }
  ) => Promise<OperationalMatchRecord[]>;
  getMatchDetail: (matchId: number) => Promise<{ match: OperationalMatchRecord; auditLog: MatchAuditRecord[] }>;
  listScheduleConflicts: (tournamentId: number) => Promise<ScheduleConflictItem[]>;
  updateMatchSchedule: (
    matchId: number,
    payload: UpdateMatchSchedulePayload
  ) => Promise<{ match: OperationalMatchRecord; conflicts: ScheduleConflictItem[] }>;
  autoScheduleMatches: (payload: AutoSchedulePayload) => Promise<AutoScheduleResult>;
  clearTournamentSchedule: (tournamentId: number) => Promise<{ clearedCount: number }>;
  updateMatchStatus: (matchId: number, payload: UpdateMatchStatusPayload) => Promise<OperationalMatchRecord>;
  submitMatchScore: (matchId: number, payload: SubmitMatchScorePayload) => Promise<OperationalMatchRecord>;
  getLiveControlOverview: (tournamentId: number) => Promise<LiveControlOverview>;

  // Phase 5
  getTournamentStandings: (tournamentId: number) => Promise<TournamentStandingsOverview>;
  getTournamentReportBundle: (tournamentId: number) => Promise<TournamentReportBundle>;
  getFinancialOverview: (tournamentId: number) => Promise<FinancialOverview>;
  createFinancialRecord: (payload: UpsertFinancialRecordPayload) => Promise<FinancialRecord>;
  updateFinancialRecord: (id: number, payload: UpsertFinancialRecordPayload) => Promise<FinancialRecord>;
  deleteFinancialRecord: (id: number) => Promise<{ deletedId: number }>;
  markEntryPaid: (entryId: number, payload: MarkEntryPaidPayload) => Promise<FinancialOverview>;
}

const bridge: AippDesktopBridge = {
  getDashboard: () => ipcRenderer.invoke('aipp:dashboard:get'),
  getSettings: () => ipcRenderer.invoke('aipp:settings:get'),
  updateSettings: (payload) => ipcRenderer.invoke('aipp:settings:update', payload),
  globalSearch: (query) => ipcRenderer.invoke('aipp:search:query', query),
  getNotifications: () => ipcRenderer.invoke('aipp:notifications:list'),
  markNotificationRead: (payload) => ipcRenderer.invoke('aipp:notifications:read', payload),
  getDatabaseStatus: () => ipcRenderer.invoke('aipp:database:status'),
  runIntegrityCheck: () => ipcRenderer.invoke('aipp:database:integrity'),
  createBackup: (reason) => ipcRenderer.invoke('aipp:database:backup', { reason }),
  restoreBackup: (filename) => ipcRenderer.invoke('aipp:database:restore', { filename }),

  listTournaments: (includeArchived = true) =>
    ipcRenderer.invoke('aipp:tournaments:list', includeArchived),
  createTournament: (payload) => ipcRenderer.invoke('aipp:tournaments:create', payload),
  updateTournament: (id, payload) => ipcRenderer.invoke('aipp:tournaments:update', id, payload),
  duplicateTournament: (id) => ipcRenderer.invoke('aipp:tournaments:duplicate', id),
  setTournamentStatus: (id, status) => ipcRenderer.invoke('aipp:tournaments:status', id, status),
  deleteTournament: (id) => ipcRenderer.invoke('aipp:tournaments:delete', id),

  listCategories: (tournamentId) => ipcRenderer.invoke('aipp:categories:list', tournamentId),
  createStandardCategories: (tournamentId) =>
    ipcRenderer.invoke('aipp:categories:presets', tournamentId),
  createCategory: (payload) => ipcRenderer.invoke('aipp:categories:create', payload),
  updateCategory: (id, payload) => ipcRenderer.invoke('aipp:categories:update', id, payload),
  deleteCategory: (id) => ipcRenderer.invoke('aipp:categories:delete', id),

  listClubs: () => ipcRenderer.invoke('aipp:clubs:list'),
  createClub: (payload) => ipcRenderer.invoke('aipp:clubs:create', payload),
  updateClub: (id, payload) => ipcRenderer.invoke('aipp:clubs:update', id, payload),
  deleteClub: (id) => ipcRenderer.invoke('aipp:clubs:delete', id),

  listPlayers: () => ipcRenderer.invoke('aipp:players:list'),
  createPlayer: (payload) => ipcRenderer.invoke('aipp:players:create', payload),
  updatePlayer: (id, payload) => ipcRenderer.invoke('aipp:players:update', id, payload),
  deletePlayer: (id) => ipcRenderer.invoke('aipp:players:delete', id),
  getPlayerHistory: (id) => ipcRenderer.invoke('aipp:players:history', id),
  importPlayersCsv: (csvText) => ipcRenderer.invoke('aipp:players:importCsv', csvText),
  exportPlayersCsv: () => ipcRenderer.invoke('aipp:players:exportCsv'),

  listTeams: (tournamentId) => ipcRenderer.invoke('aipp:teams:list', tournamentId),
  createTeam: (payload) => ipcRenderer.invoke('aipp:teams:create', payload),
  updateTeam: (id, payload) => ipcRenderer.invoke('aipp:teams:update', id, payload),
  deleteTeam: (id) => ipcRenderer.invoke('aipp:teams:delete', id),

  listEntries: (tournamentId, categoryId) =>
    ipcRenderer.invoke('aipp:entries:list', tournamentId, categoryId),
  createEntry: (payload) => ipcRenderer.invoke('aipp:entries:create', payload),
  updateEntry: (id, payload) => ipcRenderer.invoke('aipp:entries:update', id, payload),
  deleteEntry: (id) => ipcRenderer.invoke('aipp:entries:delete', id),
  exportEntriesCsv: (tournamentId, categoryId) =>
    ipcRenderer.invoke('aipp:entries:exportCsv', tournamentId, categoryId),

  // Phase 3
  listTournamentDraws: (tournamentId) =>
    ipcRenderer.invoke('aipp:draws:listTournament', tournamentId),
  getCategoryDraw: (categoryId) =>
    ipcRenderer.invoke('aipp:draws:getCategory', categoryId),
  generateDraw: (payload) => ipcRenderer.invoke('aipp:draws:generate', payload),
  swapDrawSlots: (payload) => ipcRenderer.invoke('aipp:draws:swapSlots', payload),
  publishDraw: (categoryId) => ipcRenderer.invoke('aipp:draws:publish', categoryId),
  unpublishDraw: (categoryId) => ipcRenderer.invoke('aipp:draws:unpublish', categoryId),
  resetDraw: (categoryId) => ipcRenderer.invoke('aipp:draws:reset', categoryId),
  advanceGroupQualifiers: (categoryId) =>
    ipcRenderer.invoke('aipp:draws:advanceQualifiers', categoryId),

  // Phase 4
  listCourts: (tournamentId) => ipcRenderer.invoke('aipp:courts:list', tournamentId),
  createCourt: (payload) => ipcRenderer.invoke('aipp:courts:create', payload),
  updateCourt: (id, payload) => ipcRenderer.invoke('aipp:courts:update', id, payload),
  deleteCourt: (id) => ipcRenderer.invoke('aipp:courts:delete', id),
  listMatches: (tournamentId, filters) => ipcRenderer.invoke('aipp:matches:list', tournamentId, filters),
  getMatchDetail: (matchId) => ipcRenderer.invoke('aipp:matches:detail', matchId),
  listScheduleConflicts: (tournamentId) => ipcRenderer.invoke('aipp:schedule:conflicts', tournamentId),
  updateMatchSchedule: (matchId, payload) => ipcRenderer.invoke('aipp:matches:schedule', matchId, payload),
  autoScheduleMatches: (payload) => ipcRenderer.invoke('aipp:schedule:auto', payload),
  clearTournamentSchedule: (tournamentId) => ipcRenderer.invoke('aipp:schedule:clear', tournamentId),
  updateMatchStatus: (matchId, payload) => ipcRenderer.invoke('aipp:matches:status', matchId, payload),
  submitMatchScore: (matchId, payload) => ipcRenderer.invoke('aipp:matches:score', matchId, payload),
  getLiveControlOverview: (tournamentId) => ipcRenderer.invoke('aipp:liveControl:get', tournamentId),

  // Phase 5
  getTournamentStandings: (tournamentId) => ipcRenderer.invoke('aipp:standings:get', tournamentId),
  getTournamentReportBundle: (tournamentId) => ipcRenderer.invoke('aipp:reports:bundle', tournamentId),
  getFinancialOverview: (tournamentId) => ipcRenderer.invoke('aipp:finance:get', tournamentId),
  createFinancialRecord: (payload) => ipcRenderer.invoke('aipp:finance:create', payload),
  updateFinancialRecord: (id, payload) => ipcRenderer.invoke('aipp:finance:update', id, payload),
  deleteFinancialRecord: (id) => ipcRenderer.invoke('aipp:finance:delete', id),
  markEntryPaid: (entryId, payload) => ipcRenderer.invoke('aipp:entries:markPaid', entryId, payload),
};

contextBridge.exposeInMainWorld('aippBridge', bridge);
