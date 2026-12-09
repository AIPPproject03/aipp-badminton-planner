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
} from '../shared/types';

interface ElectronBridge {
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

declare global {
  interface Window {
    aippBridge?: ElectronBridge;
  }
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail =
      Array.isArray(data?.issues) && data.issues.length > 0
        ? data.issues.map((i: { message: string }) => i.message).join('; ')
        : data?.error || `Request failed (${response.status})`;
    throw new Error(detail);
  }

  return data as T;
}

export const aippApi = {
  // Phase 1
  getDashboard(): Promise<DashboardOverview> {
    if (window.aippBridge) return window.aippBridge.getDashboard();
    return fetchJson<DashboardOverview>('/api/dashboard');
  },

  getSettings(): Promise<AppSettings> {
    if (window.aippBridge) return window.aippBridge.getSettings();
    return fetchJson<AppSettings>('/api/settings');
  },

  updateSettings(payload: UpdateSettingsPayload): Promise<AppSettings> {
    if (window.aippBridge) return window.aippBridge.updateSettings(payload);
    return fetchJson<AppSettings>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  globalSearch(query: string): Promise<GlobalSearchResponse> {
    if (window.aippBridge) return window.aippBridge.globalSearch(query);
    return fetchJson<GlobalSearchResponse>(`/api/search?q=${encodeURIComponent(query)}`);
  },

  getNotifications(): Promise<ActivityLogItem[]> {
    if (window.aippBridge) return window.aippBridge.getNotifications();
    return fetchJson<ActivityLogItem[]>('/api/notifications');
  },

  markNotificationRead(payload: { id?: number; markAll?: boolean }): Promise<{ updated: number }> {
    if (window.aippBridge) return window.aippBridge.markNotificationRead(payload);
    return fetchJson<{ updated: number }>('/api/notifications/read', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getDatabaseStatus(): Promise<{ storage: DatabaseStorageInfo; backups: BackupRecord[] }> {
    if (window.aippBridge) return window.aippBridge.getDatabaseStatus();
    return fetchJson<{ storage: DatabaseStorageInfo; backups: BackupRecord[] }>('/api/database/status');
  },

  runIntegrityCheck(): Promise<IntegrityCheckResult> {
    if (window.aippBridge) return window.aippBridge.runIntegrityCheck();
    return fetchJson<IntegrityCheckResult>('/api/database/integrity', { method: 'POST' });
  },

  createBackup(reason?: string): Promise<BackupRecord> {
    if (window.aippBridge) return window.aippBridge.createBackup(reason);
    return fetchJson<BackupRecord>('/api/database/backups', {
      method: 'POST',
      body: JSON.stringify({ reason: reason?.trim() || 'Manual backup' }),
    });
  },

  restoreBackup(filename: string): Promise<{ restoredFrom: string; safetyBackup: string }> {
    if (window.aippBridge) return window.aippBridge.restoreBackup(filename);
    return fetchJson<{ restoredFrom: string; safetyBackup: string }>('/api/database/restore', {
      method: 'POST',
      body: JSON.stringify({ filename }),
    });
  },

  // Phase 2: Tournaments
  listTournaments(includeArchived = true): Promise<TournamentRecord[]> {
    if (window.aippBridge) return window.aippBridge.listTournaments(includeArchived);
    return fetchJson<TournamentRecord[]>(`/api/tournaments?includeArchived=${includeArchived}`);
  },

  createTournament(payload: UpsertTournamentPayload): Promise<TournamentRecord> {
    if (window.aippBridge) return window.aippBridge.createTournament(payload);
    return fetchJson<TournamentRecord>('/api/tournaments', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateTournament(id: number, payload: UpsertTournamentPayload): Promise<TournamentRecord> {
    if (window.aippBridge) return window.aippBridge.updateTournament(id, payload);
    return fetchJson<TournamentRecord>(`/api/tournaments/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  duplicateTournament(id: number): Promise<TournamentRecord> {
    if (window.aippBridge) return window.aippBridge.duplicateTournament(id);
    return fetchJson<TournamentRecord>(`/api/tournaments/${id}/duplicate`, { method: 'POST' });
  },

  setTournamentStatus(id: number, status: TournamentStatus): Promise<TournamentRecord> {
    if (window.aippBridge) return window.aippBridge.setTournamentStatus(id, status);
    return fetchJson<TournamentRecord>(`/api/tournaments/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },

  deleteTournament(id: number): Promise<{ deleted: boolean }> {
    if (window.aippBridge) return window.aippBridge.deleteTournament(id);
    return fetchJson<{ deleted: boolean }>(`/api/tournaments/${id}`, { method: 'DELETE' });
  },

  // Phase 2: Categories
  listCategories(tournamentId: number): Promise<CategoryRecord[]> {
    if (window.aippBridge) return window.aippBridge.listCategories(tournamentId);
    return fetchJson<CategoryRecord[]>(`/api/tournaments/${tournamentId}/categories`);
  },

  createStandardCategories(tournamentId: number): Promise<CategoryRecord[]> {
    if (window.aippBridge) return window.aippBridge.createStandardCategories(tournamentId);
    return fetchJson<CategoryRecord[]>(`/api/tournaments/${tournamentId}/categories/presets`, {
      method: 'POST',
    });
  },

  createCategory(payload: UpsertCategoryPayload): Promise<CategoryRecord> {
    if (window.aippBridge) return window.aippBridge.createCategory(payload);
    return fetchJson<CategoryRecord>('/api/categories', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateCategory(id: number, payload: UpsertCategoryPayload): Promise<CategoryRecord> {
    if (window.aippBridge) return window.aippBridge.updateCategory(id, payload);
    return fetchJson<CategoryRecord>(`/api/categories/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteCategory(id: number): Promise<{ deleted: boolean }> {
    if (window.aippBridge) return window.aippBridge.deleteCategory(id);
    return fetchJson<{ deleted: boolean }>(`/api/categories/${id}`, { method: 'DELETE' });
  },

  // Phase 2: Clubs
  listClubs(): Promise<ClubRecord[]> {
    if (window.aippBridge) return window.aippBridge.listClubs();
    return fetchJson<ClubRecord[]>('/api/clubs');
  },

  createClub(payload: UpsertClubPayload): Promise<ClubRecord> {
    if (window.aippBridge) return window.aippBridge.createClub(payload);
    return fetchJson<ClubRecord>('/api/clubs', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateClub(id: number, payload: UpsertClubPayload): Promise<ClubRecord> {
    if (window.aippBridge) return window.aippBridge.updateClub(id, payload);
    return fetchJson<ClubRecord>(`/api/clubs/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteClub(id: number): Promise<{ deleted: boolean }> {
    if (window.aippBridge) return window.aippBridge.deleteClub(id);
    return fetchJson<{ deleted: boolean }>(`/api/clubs/${id}`, { method: 'DELETE' });
  },

  // Phase 2: Players
  listPlayers(): Promise<PlayerRecord[]> {
    if (window.aippBridge) return window.aippBridge.listPlayers();
    return fetchJson<PlayerRecord[]>('/api/players');
  },

  createPlayer(payload: UpsertPlayerPayload): Promise<PlayerRecord> {
    if (window.aippBridge) return window.aippBridge.createPlayer(payload);
    return fetchJson<PlayerRecord>('/api/players', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updatePlayer(id: number, payload: UpsertPlayerPayload): Promise<PlayerRecord> {
    if (window.aippBridge) return window.aippBridge.updatePlayer(id, payload);
    return fetchJson<PlayerRecord>(`/api/players/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deletePlayer(id: number): Promise<{ deleted: boolean }> {
    if (window.aippBridge) return window.aippBridge.deletePlayer(id);
    return fetchJson<{ deleted: boolean }>(`/api/players/${id}`, { method: 'DELETE' });
  },

  getPlayerHistory(id: number): Promise<PlayerHistoryItem[]> {
    if (window.aippBridge) return window.aippBridge.getPlayerHistory(id);
    return fetchJson<PlayerHistoryItem[]>(`/api/players/${id}/history`);
  },

  importPlayersCsv(csvText: string): Promise<CsvImportSummary> {
    if (window.aippBridge) return window.aippBridge.importPlayersCsv(csvText);
    return fetchJson<CsvImportSummary>('/api/players/import-csv', {
      method: 'POST',
      body: JSON.stringify({ csvText }),
    });
  },

  exportPlayersCsv(): Promise<{ csvText: string }> {
    if (window.aippBridge) return window.aippBridge.exportPlayersCsv();
    return fetchJson<{ csvText: string }>('/api/players/export-csv');
  },

  // Phase 2: Teams
  listTeams(tournamentId: number): Promise<TeamRecord[]> {
    if (window.aippBridge) return window.aippBridge.listTeams(tournamentId);
    return fetchJson<TeamRecord[]>(`/api/tournaments/${tournamentId}/teams`);
  },

  createTeam(payload: UpsertTeamPayload): Promise<TeamRecord> {
    if (window.aippBridge) return window.aippBridge.createTeam(payload);
    return fetchJson<TeamRecord>('/api/teams', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateTeam(id: number, payload: UpsertTeamPayload): Promise<TeamRecord> {
    if (window.aippBridge) return window.aippBridge.updateTeam(id, payload);
    return fetchJson<TeamRecord>(`/api/teams/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteTeam(id: number): Promise<{ deleted: boolean }> {
    if (window.aippBridge) return window.aippBridge.deleteTeam(id);
    return fetchJson<{ deleted: boolean }>(`/api/teams/${id}`, { method: 'DELETE' });
  },

  // Phase 2: Entries
  listEntries(tournamentId: number, categoryId?: number): Promise<EntryRecord[]> {
    if (window.aippBridge) return window.aippBridge.listEntries(tournamentId, categoryId);
    const qs = categoryId ? `?categoryId=${categoryId}` : '';
    return fetchJson<EntryRecord[]>(`/api/tournaments/${tournamentId}/entries${qs}`);
  },

  createEntry(payload: CreateEntryPayload): Promise<EntryRecord> {
    if (window.aippBridge) return window.aippBridge.createEntry(payload);
    return fetchJson<EntryRecord>('/api/entries', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateEntry(id: number, payload: UpdateEntryPayload): Promise<EntryRecord> {
    if (window.aippBridge) return window.aippBridge.updateEntry(id, payload);
    return fetchJson<EntryRecord>(`/api/entries/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteEntry(id: number): Promise<{ deleted: boolean }> {
    if (window.aippBridge) return window.aippBridge.deleteEntry(id);
    return fetchJson<{ deleted: boolean }>(`/api/entries/${id}`, { method: 'DELETE' });
  },

  exportEntriesCsv(tournamentId: number, categoryId?: number): Promise<{ csvText: string }> {
    if (window.aippBridge) return window.aippBridge.exportEntriesCsv(tournamentId, categoryId);
    const qs = categoryId ? `?categoryId=${categoryId}` : '';
    return fetchJson<{ csvText: string }>(
      `/api/tournaments/${tournamentId}/entries/export-csv${qs}`
    );
  },

  // Phase 3: Draws & Competition Engine
  listTournamentDraws(tournamentId: number): Promise<TournamentDrawSummaryItem[]> {
    if (window.aippBridge) return window.aippBridge.listTournamentDraws(tournamentId);
    return fetchJson<TournamentDrawSummaryItem[]>(`/api/tournaments/${tournamentId}/draws`);
  },

  getCategoryDraw(categoryId: number): Promise<CategoryDrawOverview> {
    if (window.aippBridge) return window.aippBridge.getCategoryDraw(categoryId);
    return fetchJson<CategoryDrawOverview>(`/api/draws/category/${categoryId}`);
  },

  generateDraw(payload: GenerateDrawPayload): Promise<CategoryDrawOverview> {
    if (window.aippBridge) return window.aippBridge.generateDraw(payload);
    return fetchJson<CategoryDrawOverview>('/api/draws/generate', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  swapDrawSlots(payload: SwapDrawSlotsPayload): Promise<CategoryDrawOverview> {
    if (window.aippBridge) return window.aippBridge.swapDrawSlots(payload);
    return fetchJson<CategoryDrawOverview>('/api/draws/swap-slots', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  publishDraw(categoryId: number): Promise<CategoryDrawOverview> {
    if (window.aippBridge) return window.aippBridge.publishDraw(categoryId);
    return fetchJson<CategoryDrawOverview>(`/api/draws/category/${categoryId}/publish`, {
      method: 'POST',
    });
  },

  unpublishDraw(categoryId: number): Promise<CategoryDrawOverview> {
    if (window.aippBridge) return window.aippBridge.unpublishDraw(categoryId);
    return fetchJson<CategoryDrawOverview>(`/api/draws/category/${categoryId}/unpublish`, {
      method: 'POST',
    });
  },

  resetDraw(categoryId: number): Promise<{ reset: boolean }> {
    if (window.aippBridge) return window.aippBridge.resetDraw(categoryId);
    return fetchJson<{ reset: boolean }>(`/api/draws/category/${categoryId}`, {
      method: 'DELETE',
    });
  },

  advanceGroupQualifiers(categoryId: number): Promise<CategoryDrawOverview> {
    if (window.aippBridge) return window.aippBridge.advanceGroupQualifiers(categoryId);
    return fetchJson<CategoryDrawOverview>(
      `/api/draws/category/${categoryId}/advance-qualifiers`,
      { method: 'POST' }
    );
  },

  // Phase 4: Courts, Scheduling, Match Operations, Scoring & Live Control
  listCourts(tournamentId: number): Promise<CourtRecord[]> {
    if (window.aippBridge) return window.aippBridge.listCourts(tournamentId);
    return fetchJson<CourtRecord[]>(`/api/tournaments/${tournamentId}/courts`);
  },

  createCourt(payload: UpsertCourtPayload): Promise<CourtRecord> {
    if (window.aippBridge) return window.aippBridge.createCourt(payload);
    return fetchJson<CourtRecord>('/api/courts', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateCourt(id: number, payload: UpsertCourtPayload): Promise<CourtRecord> {
    if (window.aippBridge) return window.aippBridge.updateCourt(id, payload);
    return fetchJson<CourtRecord>(`/api/courts/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteCourt(id: number): Promise<{ deleted: boolean }> {
    if (window.aippBridge) return window.aippBridge.deleteCourt(id);
    return fetchJson<{ deleted: boolean }>(`/api/courts/${id}`, { method: 'DELETE' });
  },

  listMatches(
    tournamentId: number,
    filters?: { categoryId?: number; status?: MatchStatus; courtId?: number; scheduledDate?: string }
  ): Promise<OperationalMatchRecord[]> {
    if (window.aippBridge) return window.aippBridge.listMatches(tournamentId, filters);
    const params = new URLSearchParams();
    if (filters?.categoryId) params.set('categoryId', String(filters.categoryId));
    if (filters?.status) params.set('status', filters.status);
    if (filters?.courtId) params.set('courtId', String(filters.courtId));
    if (filters?.scheduledDate) params.set('scheduledDate', filters.scheduledDate);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return fetchJson<OperationalMatchRecord[]>(`/api/tournaments/${tournamentId}/matches${qs}`);
  },

  getMatchDetail(
    matchId: number
  ): Promise<{ match: OperationalMatchRecord; auditLog: MatchAuditRecord[] }> {
    if (window.aippBridge) return window.aippBridge.getMatchDetail(matchId);
    return fetchJson<{ match: OperationalMatchRecord; auditLog: MatchAuditRecord[] }>(
      `/api/matches/${matchId}`
    );
  },

  listScheduleConflicts(tournamentId: number): Promise<ScheduleConflictItem[]> {
    if (window.aippBridge) return window.aippBridge.listScheduleConflicts(tournamentId);
    return fetchJson<ScheduleConflictItem[]>(`/api/tournaments/${tournamentId}/conflicts`);
  },

  updateMatchSchedule(
    matchId: number,
    payload: UpdateMatchSchedulePayload
  ): Promise<{ match: OperationalMatchRecord; conflicts: ScheduleConflictItem[] }> {
    if (window.aippBridge) return window.aippBridge.updateMatchSchedule(matchId, payload);
    return fetchJson<{ match: OperationalMatchRecord; conflicts: ScheduleConflictItem[] }>(
      `/api/matches/${matchId}/schedule`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    );
  },

  autoScheduleMatches(payload: AutoSchedulePayload): Promise<AutoScheduleResult> {
    if (window.aippBridge) return window.aippBridge.autoScheduleMatches(payload);
    return fetchJson<AutoScheduleResult>('/api/schedule/auto', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  clearTournamentSchedule(tournamentId: number): Promise<{ clearedCount: number }> {
    if (window.aippBridge) return window.aippBridge.clearTournamentSchedule(tournamentId);
    return fetchJson<{ clearedCount: number }>(`/api/tournaments/${tournamentId}/schedule`, {
      method: 'DELETE',
    });
  },

  updateMatchStatus(
    matchId: number,
    payload: UpdateMatchStatusPayload
  ): Promise<OperationalMatchRecord> {
    if (window.aippBridge) return window.aippBridge.updateMatchStatus(matchId, payload);
    return fetchJson<OperationalMatchRecord>(`/api/matches/${matchId}/status`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  submitMatchScore(
    matchId: number,
    payload: SubmitMatchScorePayload
  ): Promise<OperationalMatchRecord> {
    if (window.aippBridge) return window.aippBridge.submitMatchScore(matchId, payload);
    return fetchJson<OperationalMatchRecord>(`/api/matches/${matchId}/score`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getLiveControlOverview(tournamentId: number): Promise<LiveControlOverview> {
    if (window.aippBridge) return window.aippBridge.getLiveControlOverview(tournamentId);
    return fetchJson<LiveControlOverview>(`/api/tournaments/${tournamentId}/live-control`);
  },

  // Phase 5: BWF Standings, Statistics, Official Reports & Finance
  getTournamentStandings(tournamentId: number): Promise<TournamentStandingsOverview> {
    if (window.aippBridge) return window.aippBridge.getTournamentStandings(tournamentId);
    return fetchJson<TournamentStandingsOverview>(`/api/tournaments/${tournamentId}/standings`);
  },

  getTournamentReportBundle(tournamentId: number): Promise<TournamentReportBundle> {
    if (window.aippBridge) return window.aippBridge.getTournamentReportBundle(tournamentId);
    return fetchJson<TournamentReportBundle>(`/api/tournaments/${tournamentId}/report-bundle`);
  },

  getFinancialOverview(tournamentId: number): Promise<FinancialOverview> {
    if (window.aippBridge) return window.aippBridge.getFinancialOverview(tournamentId);
    return fetchJson<FinancialOverview>(`/api/tournaments/${tournamentId}/finance`);
  },

  createFinancialRecord(payload: UpsertFinancialRecordPayload): Promise<FinancialRecord> {
    if (window.aippBridge) return window.aippBridge.createFinancialRecord(payload);
    return fetchJson<FinancialRecord>('/api/finance', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateFinancialRecord(
    id: number,
    payload: UpsertFinancialRecordPayload
  ): Promise<FinancialRecord> {
    if (window.aippBridge) return window.aippBridge.updateFinancialRecord(id, payload);
    return fetchJson<FinancialRecord>(`/api/finance/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteFinancialRecord(id: number): Promise<{ deletedId: number }> {
    if (window.aippBridge) return window.aippBridge.deleteFinancialRecord(id);
    return fetchJson<{ deletedId: number }>(`/api/finance/${id}`, { method: 'DELETE' });
  },

  markEntryPaid(entryId: number, payload: MarkEntryPaidPayload): Promise<FinancialOverview> {
    if (window.aippBridge) return window.aippBridge.markEntryPaid(entryId, payload);
    return fetchJson<FinancialOverview>(`/api/entries/${entryId}/mark-paid`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
