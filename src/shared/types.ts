export type LanguageCode = 'id' | 'en';
export type DateFormatOption = 'DD/MM/YYYY' | 'YYYY-MM-DD' | 'DD MMM YYYY';
export type TimeFormatOption = '24h' | '12h';
export type CurrencyCode = 'IDR' | 'USD' | 'MYR' | 'SGD';

export type NavSectionId =
  | 'dashboard'
  | 'tournaments'
  | 'categories'
  | 'participants'
  | 'draws'
  | 'scheduling'
  | 'matches'
  | 'live-control'
  | 'standings'
  | 'reports'
  | 'finance'
  | 'database'
  | 'settings';

export type SettingsTabId = 'general' | 'regulations' | 'localization' | 'database';

export interface AppSettings {
  id: number;
  organizationName: string;
  organizationTagline: string;
  organizationLogoDataUrl: string | null;
  contactEmail: string;
  contactPhone: string;
  contactAddress: string;
  adminName: string;
  adminRole: string;
  language: LanguageCode;
  dateFormat: DateFormatOption;
  timeFormat: TimeFormatOption;
  currency: CurrencyCode;
  defaultMatchBestOf: number;
  defaultPointsToWin: number;
  defaultMaxPoints: number;
  defaultMatchDurationMinutes: number;
  defaultRestPeriodMinutes: number;
  defaultCourtCount: number;
  defaultCourtOpenTime: string;
  defaultCourtCloseTime: string;
  enableFinancialModule: boolean;
  pdfHeaderNote: string;
  pdfFooterNote: string;
  certificateSignatoryName: string;
  certificateSignatoryTitle: string;
  updatedAt: string;
}

export interface UpdateSettingsPayload {
  organizationName: string;
  organizationTagline: string;
  organizationLogoDataUrl: string | null;
  contactEmail: string;
  contactPhone: string;
  contactAddress: string;
  adminName: string;
  adminRole: string;
  language: LanguageCode;
  dateFormat: DateFormatOption;
  timeFormat: TimeFormatOption;
  currency: CurrencyCode;
  defaultMatchBestOf: number;
  defaultPointsToWin: number;
  defaultMaxPoints: number;
  defaultMatchDurationMinutes: number;
  defaultRestPeriodMinutes: number;
  defaultCourtCount: number;
  defaultCourtOpenTime: string;
  defaultCourtCloseTime: string;
  enableFinancialModule: boolean;
  pdfHeaderNote: string;
  pdfFooterNote: string;
  certificateSignatoryName: string;
  certificateSignatoryTitle: string;
}

export interface DashboardMetrics {
  totalTournaments: number;
  activeTournaments: number;
  upcomingTournaments: number;
  completedTournaments: number;
  totalPlayers: number;
  totalPairs: number;
  totalClubs: number;
  totalMatches: number;
  completedMatches: number;
  pendingMatches: number;
  runningMatches: number;
  availableCourts: number;
  totalCourts: number;
}

export interface CategoryDistributionItem {
  code: string;
  name: string;
  entryCount: number;
}

export interface ActivityLogItem {
  id: number;
  level: 'info' | 'success' | 'warning' | 'error';
  category: string;
  action: string;
  details: string;
  createdAt: string;
  isRead: boolean;
}

export interface MatchSummaryItem {
  id: number;
  tournamentName: string;
  categoryName: string;
  roundLabel: string;
  participantA: string;
  participantB: string;
  courtName: string | null;
  scheduledDate: string | null;
  scheduledTime: string | null;
  status: string;
  scoreSummary: string | null;
  winnerName: string | null;
}

export interface DashboardOverview {
  metrics: DashboardMetrics;
  categoryDistribution: CategoryDistributionItem[];
  upcomingMatches: MatchSummaryItem[];
  recentResults: MatchSummaryItem[];
  recentActivity: ActivityLogItem[];
  storage: DatabaseStorageInfo;
}

export interface DatabaseStorageInfo {
  dbPath: string;
  dbSizeBytes: number;
  journalMode: string;
  schemaVersion: number;
  appliedMigrations: string[];
  lastBackupAt: string | null;
  backupCount: number;
  appVersion: string;
  runtimeMode: 'electron' | 'web-local';
  integrityStatus: 'ok' | 'unchecked' | 'error';
  tableCounts: Record<string, number>;
}

export interface BackupRecord {
  id: number;
  filename: string;
  sizeBytes: number;
  reason: string;
  createdAt: string;
  existsOnDisk: boolean;
}

export interface IntegrityCheckResult {
  ok: boolean;
  messages: string[];
  checkedAt: string;
}

export interface GlobalSearchResultItem {
  id: string;
  entityType: 'tournament' | 'player' | 'club' | 'category' | 'match';
  title: string;
  subtitle: string;
  section: NavSectionId;
}

export interface GlobalSearchResponse {
  query: string;
  results: GlobalSearchResultItem[];
  totalCount: number;
}

export interface PhaseRoadmapItem {
  phase: number;
  titleId: string;
  titleEn: string;
  status: 'completed' | 'next' | 'planned';
  modules: string[];
}

// --- Phase 2: Tournament Data Types ---

export type TournamentStatus =
  | 'draft'
  | 'registration_open'
  | 'registration_closed'
  | 'draw_published'
  | 'in_progress'
  | 'completed'
  | 'archived';

export type EventType = 'MS' | 'WS' | 'MD' | 'WD' | 'XD' | 'MT' | 'WT' | 'XT' | 'CUSTOM';
export type CompetitionFormat =
  | 'single_elimination'
  | 'double_elimination'
  | 'round_robin'
  | 'group_knockout'
  | 'league'
  | 'custom';
export type GenderCode = 'M' | 'F';
export type GenderRestriction = 'any' | 'M' | 'F' | 'mixed';
export type SeedingRule = 'standard' | 'manual' | 'random';
export type RegistrationStatus = 'pending' | 'confirmed' | 'waitlisted' | 'rejected' | 'withdrawn';
export type PaymentStatus = 'unpaid' | 'partial' | 'paid' | 'waived';
export type EntryType = 'singles' | 'doubles' | 'team';

export interface TournamentRecord {
  id: number;
  name: string;
  logoDataUrl: string | null;
  organizer: string;
  director: string;
  referee: string;
  venue: string;
  city: string;
  country: string;
  startDate: string;
  endDate: string;
  registrationOpenDate: string | null;
  registrationCloseDate: string | null;
  description: string;
  contactInfo: string;
  website: string;
  regulations: string;
  status: TournamentStatus;
  categoryCount: number;
  entryCount: number;
  courtCount: number;
  matchCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface UpsertTournamentPayload {
  name: string;
  logoDataUrl?: string | null;
  organizer: string;
  director: string;
  referee: string;
  venue: string;
  city: string;
  country: string;
  startDate: string;
  endDate: string;
  registrationOpenDate: string | null;
  registrationCloseDate: string | null;
  description: string;
  contactInfo: string;
  website: string;
  regulations: string;
  status: TournamentStatus;
}

export interface CategoryRecord {
  id: number;
  tournamentId: number;
  code: string;
  name: string;
  eventType: EventType;
  division: string;
  competitionFormat: CompetitionFormat;
  seedingRule: SeedingRule;
  minEntries: number;
  maxEntries: number;
  minAge: number | null;
  maxAge: number | null;
  genderRestriction: GenderRestriction;
  entryFee: number;
  qualifiersPerGroup: number;
  groupCount: number;
  thirdPlacePlayoff: boolean;
  matchBestOf: number;
  pointsToWin: number;
  maxPoints: number;
  drawPublished: boolean;
  entryCount: number;
  confirmedEntryCount: number;
  createdAt: string;
}

export interface UpsertCategoryPayload {
  tournamentId: number;
  code: string;
  name: string;
  eventType: EventType;
  division: string;
  competitionFormat: CompetitionFormat;
  seedingRule: SeedingRule;
  minEntries: number;
  maxEntries: number;
  minAge: number | null;
  maxAge: number | null;
  genderRestriction: GenderRestriction;
  entryFee: number;
  qualifiersPerGroup: number;
  groupCount: number;
  thirdPlacePlayoff: boolean;
  matchBestOf: number;
  pointsToWin: number;
  maxPoints: number;
}

export interface ClubRecord {
  id: number;
  name: string;
  shortCode: string;
  city: string;
  country: string;
  contactPerson: string;
  phone: string;
  email: string;
  playerCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface UpsertClubPayload {
  name: string;
  shortCode: string;
  city: string;
  country: string;
  contactPerson: string;
  phone: string;
  email: string;
}

export interface PlayerRecord {
  id: number;
  playerCode: string;
  fullName: string;
  gender: GenderCode;
  dateOfBirth: string | null;
  clubId: number | null;
  clubName: string | null;
  teamName: string;
  city: string;
  country: string;
  phone: string;
  email: string;
  membershipNumber: string;
  photoDataUrl: string | null;
  status: RegistrationStatus;
  entryCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface UpsertPlayerPayload {
  playerCode?: string;
  fullName: string;
  gender: GenderCode;
  dateOfBirth: string | null;
  clubId: number | null;
  teamName: string;
  city: string;
  country: string;
  phone: string;
  email: string;
  membershipNumber: string;
  photoDataUrl?: string | null;
  status: RegistrationStatus;
}

export interface PlayerHistoryItem {
  entryId: number;
  tournamentId: number;
  tournamentName: string;
  tournamentStartDate: string;
  tournamentStatus: TournamentStatus;
  categoryCode: string;
  categoryName: string;
  entryType: EntryType;
  displayNameSnapshot: string;
  clubNameSnapshot: string;
  seedNumber: number | null;
  registrationStatus: RegistrationStatus;
  paymentStatus: PaymentStatus;
}

export interface TeamRosterMember {
  playerId: number;
  playerCode: string;
  fullName: string;
  gender: GenderCode;
  role: string;
}

export interface TeamRecord {
  id: number;
  tournamentId: number;
  clubId: number | null;
  clubName: string | null;
  name: string;
  managerName: string;
  contactPhone: string;
  status: RegistrationStatus;
  notes: string;
  roster: TeamRosterMember[];
  createdAt: string;
  updatedAt: string;
}

export interface UpsertTeamPayload {
  tournamentId: number;
  clubId: number | null;
  name: string;
  managerName: string;
  contactPhone: string;
  status: RegistrationStatus;
  notes: string;
  playerIds: number[];
}

export interface EntryRecord {
  id: number;
  tournamentId: number;
  categoryId: number;
  categoryCode: string;
  categoryName: string;
  categoryEventType: EventType;
  categoryDrawPublished: boolean;
  entryType: EntryType;
  displayName: string;
  playerAId: number | null;
  playerBId: number | null;
  teamId: number | null;
  playerANameSnapshot: string;
  playerBNameSnapshot: string;
  clubNameSnapshot: string;
  seedNumber: number | null;
  registrationStatus: RegistrationStatus;
  paymentStatus: PaymentStatus;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateEntryPayload {
  tournamentId: number;
  categoryId: number;
  entryType: EntryType;
  displayName?: string;
  playerAId: number | null;
  playerBId: number | null;
  teamId: number | null;
  clubNameSnapshot?: string;
  seedNumber: number | null;
  registrationStatus: RegistrationStatus;
  paymentStatus: PaymentStatus;
  notes: string;
}

export interface UpdateEntryPayload {
  displayName?: string;
  seedNumber: number | null;
  registrationStatus: RegistrationStatus;
  paymentStatus: PaymentStatus;
  notes: string;
}

export interface CsvImportSummary {
  totalRows: number;
  importedCount: number;
  skippedDuplicates: number;
  errors: Array<{ rowNumber: number; message: string }>;
}

// --- Phase 3: Draw & Competition Engine Types ---

export type DrawStatus = 'draft' | 'published';
export type BracketSection = 'main' | 'winners' | 'losers' | 'grand_final' | 'third_place' | 'group' | 'knockout';
export type MatchStatus =
  | 'scheduled'
  | 'called'
  | 'on_court'
  | 'in_progress'
  | 'completed'
  | 'walkover'
  | 'retired'
  | 'abandoned'
  | 'postponed';

export interface CategoryDrawRecord {
  id: number;
  tournamentId: number;
  categoryId: number;
  format: CompetitionFormat;
  seedingRule: SeedingRule;
  drawSize: number;
  participantCount: number;
  seedCount: number;
  byeCount: number;
  groupCount: number;
  qualifiersPerGroup: number;
  thirdPlacePlayoff: boolean;
  status: DrawStatus;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DrawSlotRecord {
  id: number;
  categoryId: number;
  groupName: string;
  slotNumber: number;
  entryId: number | null;
  isBye: boolean;
  seedNumber: number | null;
  displayName: string | null;
  clubName: string;
}

export interface DrawMatchRecord {
  id: number;
  tournamentId: number;
  categoryId: number;
  matchNumber: number | null;
  roundNumber: number;
  roundLabel: string;
  bracketSection: BracketSection;
  groupName: string | null;
  matchOrder: number;
  participantAEntryId: number | null;
  participantAName: string | null;
  participantAClub: string;
  participantASeed: number | null;
  participantBEntryId: number | null;
  participantBName: string | null;
  participantBClub: string;
  participantBSeed: number | null;
  winnerEntryId: number | null;
  nextMatchId: number | null;
  nextMatchSlot: 'A' | 'B' | null;
  loserNextMatchId: number | null;
  loserNextMatchSlot: 'A' | 'B' | null;
  isBye: boolean;
  status: MatchStatus;
  scoreSummary: string | null;
  courtNumber: number | null;
  courtName: string | null;
  scheduledDate: string | null;
  scheduledTime: string | null;
  notes: string;
}

export interface GroupStandingRow {
  groupName: string;
  entryId: number;
  displayName: string;
  clubName: string;
  seedNumber: number | null;
  played: number;
  wins: number;
  losses: number;
  rank: number;
}

export interface CategoryDrawOverview {
  category: CategoryRecord;
  draw: CategoryDrawRecord | null;
  slots: DrawSlotRecord[];
  matches: DrawMatchRecord[];
  groupStandings: Record<string, GroupStandingRow[]>;
  confirmedEntriesCount: number;
  hasStartedMatches: boolean;
}

export interface TournamentDrawSummaryItem {
  categoryId: number;
  categoryCode: string;
  categoryName: string;
  eventType: EventType;
  competitionFormat: CompetitionFormat;
  confirmedEntriesCount: number;
  drawStatus: 'none' | DrawStatus;
  drawSize: number;
  byeCount: number;
  matchCount: number;
  completedMatchCount: number;
}

export interface GenerateDrawPayload {
  categoryId: number;
  format?: CompetitionFormat;
  seedingRule?: SeedingRule;
  groupCount?: number;
  qualifiersPerGroup?: number;
  thirdPlacePlayoff?: boolean;
  randomSeed?: number;
}

export interface SwapDrawSlotsPayload {
  categoryId: number;
  slotIdA: number;
  slotIdB: number;
}

// --- Phase 4: Match Operations, Court Management, Scheduling, Scoring & Official Scoresheet ---

export type CourtStatus = 'available' | 'occupied' | 'maintenance';
export type MatchOutcomeType = 'normal' | 'walkover' | 'retired' | 'abandoned';

export interface CourtRecord {
  id: number;
  tournamentId: number;
  courtNumber: number;
  name: string;
  isEnabled: boolean;
  openTime: string;
  closeTime: string;
  status: CourtStatus;
  notes: string;
}

export interface UpsertCourtPayload {
  tournamentId: number;
  courtNumber: number;
  name: string;
  isEnabled: boolean;
  openTime: string;
  closeTime: string;
  status: CourtStatus;
  notes: string;
}

export interface MatchGameScore {
  gameNumber: number;
  scoreA: number;
  scoreB: number;
  winnerSlot: 'A' | 'B' | null;
}

export interface MatchAuditRecord {
  id: number;
  matchId: number;
  action: string;
  previousValue: string;
  newValue: string;
  actor: string;
  createdAt: string;
}

export interface OperationalMatchRecord {
  id: number;
  tournamentId: number;
  tournamentName: string;
  categoryId: number;
  categoryCode: string;
  categoryName: string;
  categoryEventType: EventType;
  matchBestOf: number;
  pointsToWin: number;
  maxPoints: number;
  matchNumber: number | null;
  roundNumber: number;
  roundLabel: string;
  bracketSection: BracketSection;
  groupName: string | null;
  matchOrder: number;
  participantAEntryId: number | null;
  participantAName: string | null;
  participantAPlayer1: string | null;
  participantAPlayer2: string | null;
  participantAClub: string;
  participantASeed: number | null;
  participantAPlayerIds: number[];
  participantBEntryId: number | null;
  participantBName: string | null;
  participantBPlayer1: string | null;
  participantBPlayer2: string | null;
  participantBClub: string;
  participantBSeed: number | null;
  participantBPlayerIds: number[];
  winnerEntryId: number | null;
  nextMatchId: number | null;
  nextMatchSlot: 'A' | 'B' | null;
  loserNextMatchId: number | null;
  loserNextMatchSlot: 'A' | 'B' | null;
  courtId: number | null;
  courtNumber: number | null;
  courtName: string | null;
  scheduledDate: string | null;
  scheduledTime: string | null;
  estimatedDurationMinutes: number;
  actualDurationMinutes: number | null;
  umpireName: string;
  serviceJudgeName: string;
  startedAt: string | null;
  endedAt: string | null;
  shuttlesUsed: number;
  outcomeType: MatchOutcomeType;
  outcomeReason: string;
  isBye: boolean;
  status: MatchStatus;
  scoreSummary: string | null;
  notes: string;
  games: MatchGameScore[];
  updatedAt: string;
}

export interface ScheduleConflictItem {
  type: 'court_overlap' | 'player_overlap' | 'player_rest_violation' | 'court_outside_hours' | 'court_unavailable';
  severity: 'error' | 'warning';
  matchId: number;
  otherMatchId: number | null;
  message: string;
}

export interface UpdateMatchSchedulePayload {
  courtId: number | null;
  scheduledDate: string | null;
  scheduledTime: string | null;
  estimatedDurationMinutes?: number;
  umpireName?: string;
  serviceJudgeName?: string;
  notes?: string;
}

export interface AutoSchedulePayload {
  tournamentId: number;
  categoryIds?: number[];
  startDate: string;
  startTime: string;
  endTime: string;
  matchDurationMinutes: number;
  restPeriodMinutes: number;
  onlyUnscheduled: boolean;
}

export interface AutoScheduleResult {
  scheduledCount: number;
  unscheduledCount: number;
  conflictsRemaining: number;
}

export interface UpdateMatchStatusPayload {
  status: MatchStatus;
  courtId?: number | null;
  umpireName?: string;
  serviceJudgeName?: string;
  notes?: string;
}

export interface SubmitMatchScorePayload {
  games: Array<{ gameNumber: number; scoreA: number; scoreB: number }>;
  outcomeType: MatchOutcomeType;
  winnerSlot?: 'A' | 'B' | null;
  outcomeReason?: string;
  shuttlesUsed?: number;
  umpireName?: string;
  serviceJudgeName?: string;
  actualDurationMinutes?: number | null;
  notes?: string;
  finalize: boolean;
  actor?: string;
}

export interface LiveControlOverview {
  tournamentId: number;
  courts: Array<{
    court: CourtRecord;
    activeMatch: OperationalMatchRecord | null;
    nextMatch: OperationalMatchRecord | null;
  }>;
  readyQueue: OperationalMatchRecord[];
  inProgressCount: number;
  completedCount: number;
  pendingCount: number;
  conflicts: ScheduleConflictItem[];
}

// ============================================================================
// Phase 5: BWF Standings, Medals, Statistics, Official Reports, Certificates & Finance
// ============================================================================

export interface BwfStandingRow {
  rank: number;
  entryId: number;
  label: string;
  clubName: string;
  seedNumber: number | null;
  played: number;
  won: number;
  lost: number;
  walkovers: number;
  gamesWon: number;
  gamesLost: number;
  gameDiff: number;
  pointsWon: number;
  pointsLost: number;
  pointDiff: number;
  matchPoints: number;
  qualified: boolean;
  tieBreakNote: string;
}

export interface GroupStandingTable {
  categoryId: number;
  categoryCode: string;
  categoryName: string;
  format: CompetitionFormat;
  groupName: string;
  qualifiersCount: number;
  rows: BwfStandingRow[];
}

export interface PodiumPlacement {
  rankLabel: '1' | '2' | '3' | '3-4';
  medal: 'gold' | 'silver' | 'bronze';
  entryId: number;
  label: string;
  clubName: string;
  playerNames: string[];
}

export interface CategoryPodium {
  categoryId: number;
  categoryCode: string;
  categoryName: string;
  eventType: EventType;
  format: CompetitionFormat;
  isFinalized: boolean;
  totalMatches: number;
  completedMatches: number;
  placements: PodiumPlacement[];
}

export interface ClubMedalRow {
  rank: number;
  clubName: string;
  gold: number;
  silver: number;
  bronze: number;
  totalMedals: number;
  entriesCount: number;
  matchesWon: number;
  matchesPlayed: number;
}

export interface PlayerStatRow {
  playerId: number | null;
  playerName: string;
  clubName: string;
  categories: string[];
  matchesPlayed: number;
  matchesWon: number;
  matchesLost: number;
  winRatePct: number;
  gamesWon: number;
  gamesLost: number;
  pointsWon: number;
  pointsLost: number;
  pointDiff: number;
  avgMatchDurationMinutes: number | null;
}

export interface CourtUtilizationRow {
  courtId: number;
  courtNumber: number;
  courtName: string;
  totalAssigned: number;
  completedMatches: number;
  inProgressMatches: number;
  scheduledMatches: number;
  totalDurationMinutes: number;
  avgDurationMinutes: number | null;
  totalShuttlesUsed: number;
}

export interface TournamentStandingsOverview {
  tournamentId: number;
  generatedAt: string;
  summary: {
    totalCategories: number;
    finalizedCategories: number;
    totalMatches: number;
    completedMatches: number;
    totalShuttlesUsed: number;
    avgMatchDurationMinutes: number | null;
  };
  podiums: CategoryPodium[];
  groupStandings: GroupStandingTable[];
  clubMedals: ClubMedalRow[];
  playerStats: PlayerStatRow[];
  courtUtilization: CourtUtilizationRow[];
}

export type FinancialRecordType = 'income' | 'expense' | 'sponsorship' | 'registration_fee';
export type FinancialPaymentStatus = 'paid' | 'pending' | 'cancelled';

export interface FinancialRecord {
  id: number;
  tournamentId: number;
  recordType: FinancialRecordType;
  categoryLabel: string;
  description: string;
  amount: number;
  paymentMethod: string;
  paymentStatus: FinancialPaymentStatus;
  referenceEntryId: number | null;
  referenceEntryLabel: string;
  recordedDate: string;
  createdAt: string;
}

export interface UpsertFinancialRecordPayload {
  tournamentId: number;
  recordType: FinancialRecordType;
  categoryLabel: string;
  description: string;
  amount: number;
  paymentMethod?: string;
  paymentStatus: FinancialPaymentStatus;
  referenceEntryId?: number | null;
  recordedDate: string;
}

export interface MarkEntryPaidPayload {
  amount?: number;
  paymentMethod: string;
  recordedDate: string;
  notes?: string;
}

export interface CategoryFeeSummaryRow {
  categoryId: number;
  categoryCode: string;
  categoryName: string;
  feePerEntry: number;
  totalEntries: number;
  paidEntries: number;
  unpaidEntries: number;
  waivedEntries: number;
  expectedAmount: number;
  collectedAmount: number;
  outstandingAmount: number;
}

export interface EntryFeeStatusRow {
  entryId: number;
  categoryId: number;
  categoryCode: string;
  categoryName: string;
  entryLabel: string;
  clubName: string;
  feeAmount: number;
  paymentStatus: PaymentStatus;
  registrationStatus: RegistrationStatus;
  linkedRecordId: number | null;
}

export interface FinancialOverview {
  tournamentId: number;
  currency: string;
  summary: {
    totalIncome: number;
    registrationCollected: number;
    sponsorshipIncome: number;
    otherIncome: number;
    totalExpense: number;
    netBalance: number;
    pendingReceivables: number;
    pendingPayables: number;
    registrationExpected: number;
    registrationOutstanding: number;
  };
  records: FinancialRecord[];
  categoryFeeSummary: CategoryFeeSummaryRow[];
  entryFees: EntryFeeStatusRow[];
}

export type OfficialReportId =
  | 'tournament_summary'
  | 'participant_list'
  | 'club_delegation'
  | 'seeding_list'
  | 'category_draw'
  | 'daily_schedule'
  | 'court_schedule'
  | 'match_scoresheets_batch'
  | 'match_results'
  | 'group_standings'
  | 'winners_podium'
  | 'club_medals'
  | 'player_statistics'
  | 'court_utilization'
  | 'financial_summary'
  | 'certificates_pack';

export interface CertificateRecipient {
  id: string;
  type: 'winner' | 'participant';
  recipientName: string;
  clubName: string;
  categoryCode: string;
  categoryName: string;
  achievementTitleId: string;
  achievementTitleEn: string;
  medal?: 'gold' | 'silver' | 'bronze';
}

export interface TournamentReportBundle {
  generatedAt: string;
  organizationName: string;
  tournament: TournamentRecord;
  categories: CategoryRecord[];
  entries: EntryRecord[];
  courts: CourtRecord[];
  matches: OperationalMatchRecord[];
  standings: TournamentStandingsOverview;
  finance: FinancialOverview;
}



