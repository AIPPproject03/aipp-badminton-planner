import { z } from 'zod';

const TIME_24H_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;
const BACKUP_FILENAME_REGEX = /^aipp-backup-[\w.-]+\.sqlite$/;

export const updateSettingsSchema = z.object({
  organizationName: z.string().trim().min(2, 'Organization name must be at least 2 characters').max(120),
  organizationTagline: z.string().trim().max(180),
  organizationLogoDataUrl: z
    .string()
    .max(500_000)
    .refine(
      (val) => val.startsWith('data:image/png;base64,') || val.startsWith('data:image/jpeg;base64,') || val.startsWith('data:image/webp;base64,'),
      'Logo must be a valid PNG, JPEG, or WebP image data URL'
    )
    .nullable(),
  contactEmail: z
    .string()
    .trim()
    .max(120)
    .refine((val) => val === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val), 'Invalid email format'),
  contactPhone: z.string().trim().max(40),
  contactAddress: z.string().trim().max(240),
  adminName: z.string().trim().min(2, 'Administrator name must be at least 2 characters').max(100),
  adminRole: z.string().trim().min(2).max(100),
  language: z.enum(['id', 'en']),
  dateFormat: z.enum(['DD/MM/YYYY', 'YYYY-MM-DD', 'DD MMM YYYY']),
  timeFormat: z.enum(['24h', '12h']),
  currency: z.enum(['IDR', 'USD', 'MYR', 'SGD']),
  defaultMatchBestOf: z.number().int().refine((v) => v === 1 || v === 3 || v === 5, 'Best-of games must be 1, 3, or 5'),
  defaultPointsToWin: z.number().int().min(11).max(31),
  defaultMaxPoints: z.number().int().min(15).max(50),
  defaultMatchDurationMinutes: z.number().int().min(10).max(180),
  defaultRestPeriodMinutes: z.number().int().min(5).max(120),
  defaultCourtCount: z.number().int().min(1).max(40),
  defaultCourtOpenTime: z.string().regex(TIME_24H_REGEX, 'Opening time must use HH:MM format'),
  defaultCourtCloseTime: z.string().regex(TIME_24H_REGEX, 'Closing time must use HH:MM format'),
  enableFinancialModule: z.boolean(),
  pdfHeaderNote: z.string().trim().max(180),
  pdfFooterNote: z.string().trim().max(180),
  certificateSignatoryName: z.string().trim().max(120),
  certificateSignatoryTitle: z.string().trim().max(120),
}).refine((data) => data.defaultMaxPoints >= data.defaultPointsToWin, {
  message: 'Maximum cap points must be greater than or equal to winning points',
  path: ['defaultMaxPoints'],
}).refine((data) => data.defaultCourtCloseTime > data.defaultCourtOpenTime, {
  message: 'Court closing time must be later than opening time',
  path: ['defaultCourtCloseTime'],
});

export const createBackupSchema = z.object({
  reason: z.string().trim().min(1).max(160).optional().default('Manual backup'),
});

export const restoreBackupSchema = z.object({
  filename: z.string().regex(BACKUP_FILENAME_REGEX, 'Invalid backup filename format'),
});

export const searchQuerySchema = z.object({
  q: z.string().trim().max(100),
});

export const markNotificationReadSchema = z.object({
  id: z.number().int().positive().optional(),
  markAll: z.boolean().optional(),
});

// --- Phase 2: Tournament Data Validation ---

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const optionalDateSchema = z
  .string()
  .trim()
  .refine((v) => v === '' || ISO_DATE_REGEX.test(v), 'Date must use YYYY-MM-DD format')
  .transform((v) => (v === '' ? null : v))
  .nullable();

const optionalImageDataUrlSchema = z
  .string()
  .max(500_000)
  .refine(
    (val) =>
      val.startsWith('data:image/png;base64,') ||
      val.startsWith('data:image/jpeg;base64,') ||
      val.startsWith('data:image/webp;base64,'),
    'Image must be a valid PNG, JPEG, or WebP data URL'
  )
  .nullable()
  .optional()
  .default(null);

export const tournamentStatusEnum = z.enum([
  'draft',
  'registration_open',
  'registration_closed',
  'draw_published',
  'in_progress',
  'completed',
  'archived',
]);

export const upsertTournamentSchema = z
  .object({
    name: z.string().trim().min(3, 'Tournament name must be at least 3 characters').max(140),
    logoDataUrl: optionalImageDataUrlSchema,
    organizer: z.string().trim().max(120).default(''),
    director: z.string().trim().max(120).default(''),
    referee: z.string().trim().max(120).default(''),
    venue: z.string().trim().max(160).default(''),
    city: z.string().trim().max(100).default(''),
    country: z.string().trim().max(100).default('Indonesia'),
    startDate: z.string().regex(ISO_DATE_REGEX, 'Start date must use YYYY-MM-DD format'),
    endDate: z.string().regex(ISO_DATE_REGEX, 'End date must use YYYY-MM-DD format'),
    registrationOpenDate: optionalDateSchema.default(null),
    registrationCloseDate: optionalDateSchema.default(null),
    description: z.string().trim().max(1000).default(''),
    contactInfo: z.string().trim().max(240).default(''),
    website: z
      .string()
      .trim()
      .max(200)
      .refine((v) => v === '' || /^https?:\/\//i.test(v), 'Website must start with http:// or https://')
      .default(''),
    regulations: z.string().trim().max(2000).default(''),
    status: tournamentStatusEnum.default('draft'),
  })
  .refine((data) => data.endDate >= data.startDate, {
    message: 'End date cannot be earlier than start date',
    path: ['endDate'],
  })
  .refine(
    (data) =>
      !data.registrationOpenDate ||
      !data.registrationCloseDate ||
      data.registrationCloseDate >= data.registrationOpenDate,
    {
      message: 'Registration closing date cannot be earlier than opening date',
      path: ['registrationCloseDate'],
    }
  );

export const upsertCategorySchema = z
  .object({
    tournamentId: z.number().int().positive(),
    code: z
      .string()
      .trim()
      .min(2, 'Category code must be 2–20 characters')
      .max(20)
      .transform((v) => v.toUpperCase()),
    name: z.string().trim().min(2, 'Category name must be at least 2 characters').max(120),
    eventType: z.enum(['MS', 'WS', 'MD', 'WD', 'XD', 'MT', 'WT', 'XT', 'CUSTOM']),
    division: z.string().trim().min(1).max(60).default('Open'),
    competitionFormat: z.enum([
      'single_elimination',
      'double_elimination',
      'round_robin',
      'group_knockout',
      'league',
      'custom',
    ]),
    seedingRule: z.enum(['standard', 'manual', 'random']).default('standard'),
    minEntries: z.number().int().min(1).max(256).default(2),
    maxEntries: z.number().int().min(2).max(512).default(64),
    minAge: z.number().int().min(5).max(99).nullable().default(null),
    maxAge: z.number().int().min(5).max(99).nullable().default(null),
    genderRestriction: z.enum(['any', 'M', 'F', 'mixed']).default('any'),
    entryFee: z.number().min(0).max(100_000_000).default(0),
    qualifiersPerGroup: z.number().int().min(1).max(16).default(2),
    groupCount: z.number().int().min(1).max(32).default(1),
    thirdPlacePlayoff: z.boolean().default(false),
    matchBestOf: z.number().int().refine((v) => v === 1 || v === 3 || v === 5, 'Best-of must be 1, 3, or 5'),
    pointsToWin: z.number().int().min(11).max(31).default(21),
    maxPoints: z.number().int().min(15).max(50).default(30),
  })
  .refine((d) => d.maxEntries >= d.minEntries, {
    message: 'Maximum entries must be greater than or equal to minimum entries',
    path: ['maxEntries'],
  })
  .refine((d) => d.minAge === null || d.maxAge === null || d.maxAge >= d.minAge, {
    message: 'Maximum age must be greater than or equal to minimum age',
    path: ['maxAge'],
  })
  .refine((d) => d.maxPoints >= d.pointsToWin, {
    message: 'Maximum cap points must be greater than or equal to winning points',
    path: ['maxPoints'],
  });

export const upsertClubSchema = z.object({
  name: z.string().trim().min(2, 'Club name must be at least 2 characters').max(120),
  shortCode: z
    .string()
    .trim()
    .max(12)
    .transform((v) => v.toUpperCase())
    .default(''),
  city: z.string().trim().max(100).default(''),
  country: z.string().trim().max(100).default('Indonesia'),
  contactPerson: z.string().trim().max(120).default(''),
  phone: z.string().trim().max(40).default(''),
  email: z
    .string()
    .trim()
    .max(120)
    .refine((v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'Invalid email format')
    .default(''),
});

export const upsertPlayerSchema = z.object({
  playerCode: z.string().trim().max(32).optional(),
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(120),
  gender: z.enum(['M', 'F']),
  dateOfBirth: optionalDateSchema.default(null),
  clubId: z.number().int().positive().nullable().default(null),
  teamName: z.string().trim().max(120).default(''),
  city: z.string().trim().max(100).default(''),
  country: z.string().trim().max(100).default('Indonesia'),
  phone: z.string().trim().max(40).default(''),
  email: z
    .string()
    .trim()
    .max(120)
    .refine((v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'Invalid email format')
    .default(''),
  membershipNumber: z.string().trim().max(60).default(''),
  photoDataUrl: optionalImageDataUrlSchema,
  status: z.enum(['pending', 'confirmed', 'waitlisted', 'rejected', 'withdrawn']).default('confirmed'),
});

export const upsertTeamSchema = z.object({
  tournamentId: z.number().int().positive(),
  clubId: z.number().int().positive().nullable().default(null),
  name: z.string().trim().min(2, 'Team name must be at least 2 characters').max(120),
  managerName: z.string().trim().max(120).default(''),
  contactPhone: z.string().trim().max(40).default(''),
  status: z.enum(['pending', 'confirmed', 'waitlisted', 'rejected', 'withdrawn']).default('confirmed'),
  notes: z.string().trim().max(500).default(''),
  playerIds: z.array(z.number().int().positive()).max(30).default([]),
});

export const createEntrySchema = z.object({
  tournamentId: z.number().int().positive(),
  categoryId: z.number().int().positive(),
  entryType: z.enum(['singles', 'doubles', 'team']),
  displayName: z.string().trim().max(160).optional(),
  playerAId: z.number().int().positive().nullable().default(null),
  playerBId: z.number().int().positive().nullable().default(null),
  teamId: z.number().int().positive().nullable().default(null),
  clubNameSnapshot: z.string().trim().max(120).optional(),
  seedNumber: z.number().int().min(1).max(64).nullable().default(null),
  registrationStatus: z.enum(['pending', 'confirmed', 'waitlisted', 'rejected', 'withdrawn']).default('confirmed'),
  paymentStatus: z.enum(['unpaid', 'partial', 'paid', 'waived']).default('unpaid'),
  notes: z.string().trim().max(500).default(''),
});

export const updateEntrySchema = z.object({
  displayName: z.string().trim().min(2).max(160).optional(),
  seedNumber: z.number().int().min(1).max(64).nullable(),
  registrationStatus: z.enum(['pending', 'confirmed', 'waitlisted', 'rejected', 'withdrawn']),
  paymentStatus: z.enum(['unpaid', 'partial', 'paid', 'waived']),
  notes: z.string().trim().max(500).default(''),
});

export const csvImportPlayersSchema = z.object({
  csvText: z.string().min(1, 'CSV content cannot be empty').max(2_000_000),
});

// --- Phase 3: Draw & Competition Engine Validation ---

export const generateDrawSchema = z.object({
  categoryId: z.number().int().positive(),
  format: z
    .enum([
      'single_elimination',
      'double_elimination',
      'round_robin',
      'group_knockout',
      'league',
      'custom',
    ])
    .optional(),
  seedingRule: z.enum(['standard', 'manual', 'random']).optional(),
  groupCount: z.number().int().min(1).max(32).optional(),
  qualifiersPerGroup: z.number().int().min(1).max(16).optional(),
  thirdPlacePlayoff: z.boolean().optional(),
  randomSeed: z.number().int().optional(),
});

export const swapDrawSlotsSchema = z
  .object({
    categoryId: z.number().int().positive(),
    slotIdA: z.number().int().positive(),
    slotIdB: z.number().int().positive(),
  })
  .refine((d) => d.slotIdA !== d.slotIdB, {
    message: 'Cannot swap a draw slot with itself',
    path: ['slotIdB'],
  });

// --- Phase 4: Match Operations, Court Management, Scheduling & BWF Scoring ---

const timeRegex = z.string().trim().regex(TIME_24H_REGEX, 'Time must use HH:MM format');

export const upsertCourtSchema = z
  .object({
    tournamentId: z.number().int().positive(),
    courtNumber: z.number().int().min(1).max(60),
    name: z.string().trim().min(1, 'Court name is required').max(80),
    isEnabled: z.boolean().default(true),
    openTime: timeRegex,
    closeTime: timeRegex,
    status: z.enum(['available', 'occupied', 'maintenance']).default('available'),
    notes: z.string().trim().max(240).default(''),
  })
  .refine((d) => d.openTime < d.closeTime, {
    message: 'Court close time must be later than open time',
    path: ['closeTime'],
  });

export const updateMatchScheduleSchema = z.object({
  courtId: z.number().int().positive().nullable(),
  scheduledDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD')
    .nullable(),
  scheduledTime: timeRegex.nullable(),
  estimatedDurationMinutes: z.number().int().min(10).max(180).optional(),
  umpireName: z.string().trim().max(120).optional(),
  serviceJudgeName: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(500).optional(),
});

export const autoScheduleSchema = z
  .object({
    tournamentId: z.number().int().positive(),
    categoryIds: z.array(z.number().int().positive()).optional(),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Start date must use YYYY-MM-DD'),
    startTime: timeRegex,
    endTime: timeRegex,
    matchDurationMinutes: z.number().int().min(10).max(180).default(30),
    restPeriodMinutes: z.number().int().min(0).max(180).default(20),
    onlyUnscheduled: z.boolean().default(true),
  })
  .refine((d) => d.startTime < d.endTime, {
    message: 'End time must be later than start time',
    path: ['endTime'],
  });

export const updateMatchStatusSchema = z.object({
  status: z.enum([
    'scheduled',
    'called',
    'on_court',
    'in_progress',
    'completed',
    'walkover',
    'retired',
    'abandoned',
    'postponed',
  ]),
  courtId: z.number().int().positive().nullable().optional(),
  umpireName: z.string().trim().max(120).optional(),
  serviceJudgeName: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(500).optional(),
});

export const submitMatchScoreSchema = z.object({
  games: z
    .array(
      z.object({
        gameNumber: z.number().int().min(1).max(5),
        scoreA: z.number().int().min(0).max(99),
        scoreB: z.number().int().min(0).max(99),
      })
    )
    .max(5),
  outcomeType: z.enum(['normal', 'walkover', 'retired', 'abandoned']).default('normal'),
  winnerSlot: z.enum(['A', 'B']).nullable().optional(),
  outcomeReason: z.string().trim().max(240).default(''),
  shuttlesUsed: z.number().int().min(0).max(99).default(0),
  umpireName: z.string().trim().max(120).optional(),
  serviceJudgeName: z.string().trim().max(120).optional(),
  actualDurationMinutes: z.number().int().min(0).max(480).nullable().optional(),
  notes: z.string().trim().max(500).optional(),
  finalize: z.boolean().default(true),
  actor: z.string().trim().max(100).optional(),
});

// ============================================================================
// Phase 5: Financial Validation Schemas
// ============================================================================

export const upsertFinancialRecordSchema = z.object({
  tournamentId: z.number().int().positive(),
  recordType: z.enum(['income', 'expense', 'sponsorship', 'registration_fee']),
  categoryLabel: z.string().trim().min(2, 'Kategori transaksi wajib diisi').max(120),
  description: z.string().trim().min(2, 'Deskripsi wajib diisi').max(400),
  amount: z.number().finite().min(0, 'Nominal tidak boleh negatif').max(100_000_000_000),
  paymentMethod: z.string().trim().max(60).default('transfer'),
  paymentStatus: z.enum(['paid', 'pending', 'cancelled']).default('paid'),
  referenceEntryId: z.number().int().positive().nullable().optional(),
  recordedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal YYYY-MM-DD'),
});

export const markEntryPaidSchema = z.object({
  amount: z.number().finite().min(0).max(100_000_000_000).optional(),
  paymentMethod: z.string().trim().min(1).max(60).default('transfer'),
  recordedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal YYYY-MM-DD'),
  notes: z.string().trim().max(300).optional(),
});



