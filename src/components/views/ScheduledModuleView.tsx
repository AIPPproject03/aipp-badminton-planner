import { ArrowLeft, Database, Layers } from 'lucide-react';
import { getTranslations } from '../../shared/i18n';
import type { LanguageCode, NavSectionId } from '../../shared/types';
import { Button, SectionHeader, StatusText, Surface } from '../ui/Primitives';

interface ModuleSpec {
  phase: number;
  tablesReady: string[];
  capabilitiesId: string[];
  capabilitiesEn: string[];
}

const MODULE_SPECS: Partial<Record<NavSectionId, ModuleSpec>> = {
  tournaments: {
    phase: 2,
    tablesReady: ['tournaments', 'categories', 'courts'],
    capabilitiesId: [
      'Pembuatan, penyuntingan, duplikasi, arsip, dan pembukaan kembali turnamen',
      'Isolasi penuh data peserta, undian, jadwal, skor, dan laporan per turnamen',
      'Siklus status resmi: Draft hingga Arsip dengan pemeriksaan dependensi sebelum penghapusan',
    ],
    capabilitiesEn: [
      'Create, edit, duplicate, archive, reopen, and safely delete tournaments with dependency checks',
      'Complete data isolation for participants, draws, schedules, scores, and reports per tournament',
      'Full tournament lifecycle statuses from Draft through Archived',
    ],
  },
  categories: {
    phase: 2,
    tablesReady: ['categories', 'entries'],
    capabilitiesId: [
      'Kategori standar (MS, WS, MD, WD, XD, Beregu) serta kategori dan divisi kustom',
      'Konfigurasi kuota peserta, batas usia, pembatasan gender, biaya pendaftaran, dan regulasi pertandingan',
      'Validasi kelayakan otomatis saat pendaftaran peserta',
    ],
    capabilitiesEn: [
      'Standard badminton events (MS, WS, MD, WD, XD, Team) plus custom categories and divisions',
      'Configurable entry limits, age/gender restrictions, entry fees, and match regulations',
      'Automatic eligibility validation during participant registration',
    ],
  },
  participants: {
    phase: 2,
    tablesReady: ['clubs', 'players', 'entries'],
    capabilitiesId: [
      'Database pemain dan klub lintas turnamen dengan snapshot historis per turnamen',
      'Pendaftaran tunggal, ganda, dan tim beserta deteksi duplikat otomatis',
      'Impor/ekspor Excel dan CSV serta pelacakan status pendaftaran dan pembayaran',
    ],
    capabilitiesEn: [
      'Reusable multi-tournament player and club database with tournament-specific historical snapshots',
      'Singles, doubles, and team registration with automatic duplicate detection',
      'Excel/CSV import and export plus registration and payment status tracking',
    ],
  },
  draws: {
    phase: 3,
    tablesReady: ['categories', 'entries', 'matches'],
    capabilitiesId: [
      'Algoritma undian deterministik: Single Elimination, Double Elimination, Round Robin, Fase Grup + Gugur, dan Liga',
      'Distribusi unggulan (seeding), penempatan bye otomatis, dan validasi bagan sebelum publikasi',
      'Progresi pemenang otomatis ke babak berikutnya serta cetak lembar bagan resmi',
    ],
    capabilitiesEn: [
      'Deterministic draw algorithms: Single Elimination, Double Elimination, Round Robin, Group + Knockout, and League',
      'Configurable seeding distribution, automatic bye handling, and pre-publication validation',
      'Automatic winner progression and printable official draw sheets',
    ],
  },
  scheduling: {
    phase: 4,
    tablesReady: ['courts', 'matches'],
    capabilitiesId: [
      'Konfigurasi banyak lapangan, jam operasional harian, dan jeda istirahat',
      'Penjadwalan otomatis & manual dengan deteksi konflik pemain dan waktu istirahat minimum',
      'Tampilan jadwal harian, per lapangan, per kategori, dan per peserta siap cetak',
    ],
    capabilitiesEn: [
      'Multi-court management with operating hours, availability, and break windows',
      'Automatic and manual scheduling with simultaneous-match conflict and minimum rest detection',
      'Printable daily, court-based, category-based, and participant schedule views',
    ],
  },
  matches: {
    phase: 4,
    tablesReady: ['matches', 'match_games', 'match_audit_log'],
    capabilitiesId: [
      'Mesin skor rally-point bulutangkis (Best of 3, 21 poin, setting 20-all, batas 30 poin)',
      'Input skor poin-per-poin atau per gim, undo, audit koreksi skor, walkover, dan retired',
      'Validasi kombinasi skor tidak sah dan pembaruan progresi bagan otomatis',
    ],
    capabilitiesEn: [
      'Standard rally-point badminton scoring engine (Best of 3, 21 points, 2-point lead, 30-point cap)',
      'Point-by-point and game-by-game score entry, undo, audit trail, walkover, and retirement handling',
      'Strict score validation and automatic bracket/standings updates',
    ],
  },
  'live-control': {
    phase: 4,
    tablesReady: ['courts', 'matches', 'match_games'],
    capabilitiesId: [
      'Pusat kendali pertandingan berjalan, menunggu dipanggil, lapangan kosong, dan antrean tertunda',
      'Aksi cepat panitia: panggil pertandingan, tugaskan lapangan, mulai, jeda, dan selesaikan',
      'Mode layar besar offline untuk papan informasi arena pertandingan',
    ],
    capabilitiesEn: [
      'Central live operations board for running matches, call queue, available courts, and delayed matches',
      'Rapid marshal actions: call match, assign court, start, pause, resume, and complete',
      'Offline venue large-screen display mode for court boards',
    ],
  },
  standings: {
    phase: 5,
    tablesReady: ['matches', 'match_games', 'entries'],
    capabilitiesId: [
      'Kalkulasi klasemen grup otomatis (menang, kalah, selisih gim, selisih poin)',
      'Aturan tie-break bulutangkis (head-to-head, selisih gim, selisih poin) yang dapat dikonfigurasi',
      'Peringkat akhir fase gugur: Juara, Runner-up, Juara 3, dan penempatan akhir',
    ],
    capabilitiesEn: [
      'Automatic round-robin standings (played, wins, losses, game difference, point difference)',
      'Configurable badminton tie-break hierarchy including head-to-head and game/point differentials',
      'Final knockout placement computation for Champions, Runners-up, and Third Place',
    ],
  },
  reports: {
    phase: 5,
    tablesReady: ['tournaments', 'entries', 'matches', 'financial_records'],
    capabilitiesId: [
      '16 laporan PDF resmi berformat A4/Landscape dengan kop panitia, nomor halaman, dan area tanda tangan',
      'Ekspor workbook Excel multi-sheet (Peserta, Klub, Undian, Jadwal, Hasil, Klasemen)',
      'Generator sertifikat Juara, Runner-up, Juara 3, dan Partisipasi individu maupun massal (PDF)',
    ],
    capabilitiesEn: [
      '16 official A4/Landscape PDF tournament documents with organizer branding, pagination, and signatures',
      'Multi-sheet Excel workbook exports (Participants, Clubs, Draws, Schedule, Results, Standings)',
      'Individual and bulk PDF certificate generation for Champions, Runners-up, Third Place, and Participation',
    ],
  },
  finance: {
    phase: 5,
    tablesReady: ['financial_records', 'entries'],
    capabilitiesId: [
      'Pencatatan biaya pendaftaran, sponsor, pemasukan lain, dan pengeluaran operasional secara terpisah',
      'Pelacakan status pembayaran peserta, piutang, dan metode pembayaran offline',
      'Ringkasan keuangan turnamen dan laporan PDF keuangan resmi',
    ],
    capabilitiesEn: [
      'Dedicated ledger for registration fees, sponsorships, income, and operational expenses',
      'Offline payment method tracking and outstanding fee monitoring',
      'Tournament financial summaries and printable financial PDF reports',
    ],
  },
};

interface ScheduledModuleViewProps {
  section: NavSectionId;
  language: LanguageCode;
  onNavigate: (section: NavSectionId) => void;
}

export function ScheduledModuleView({ section, language, onNavigate }: ScheduledModuleViewProps) {
  const t = getTranslations(language);
  const spec = MODULE_SPECS[section] ?? {
    phase: 2,
    tablesReady: ['tournaments'],
    capabilitiesId: [],
    capabilitiesEn: [],
  };
  const capabilities = language === 'id' ? spec.capabilitiesId : spec.capabilitiesEn;

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <div className="flex items-center gap-2 text-xs text-[#6B7280] mb-1">
          <StatusText
            tone={spec.phase === 2 ? 'info' : 'neutral'}
            label={`${t.scheduledModule.phasePrefix} ${spec.phase}`}
          />
          <span aria-hidden="true">·</span>
          <span>{t.scheduledModule.badge}</span>
        </div>
        <h1 className="text-xl font-bold text-[#111827] tracking-[-0.02em]">
          {t.nav[section]}
        </h1>
      </div>

      <Surface>
        <SectionHeader
          title={t.scheduledModule.capabilitiesHeading}
          subtitle={`${t.scheduledModule.plannedPhaseLabel}: ${t.scheduledModule.phasePrefix} ${spec.phase}`}
        />
        <div className="p-6 space-y-5">
          <p className="text-sm text-[#4B5563] leading-relaxed">
            {t.scheduledModule.currentPhaseNote}
          </p>

          <ul className="space-y-2.5 text-sm text-[#111827]">
            {capabilities.map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <Layers className="w-4 h-4 text-[#15803D] mt-0.5 shrink-0" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <div className="pt-4 border-t border-[#E5E7EB] text-xs text-[#6B7280]">
            <span>
              {language === 'id'
                ? 'Tabel SQLite yang sudah siap pada skema v2:'
                : 'SQLite tables already migrated in schema v2:'}
            </span>{' '}
            <span className="font-mono text-[#111827]">{spec.tablesReady.join(', ')}</span>
          </div>

          <div className="pt-2 flex flex-wrap items-center gap-2.5">
            <Button variant="primary" size="sm" onClick={() => onNavigate('dashboard')}>
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.scheduledModule.backToDashboard}</span>
            </Button>
            <Button variant="secondary" size="sm" onClick={() => onNavigate('database')}>
              <Database className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.scheduledModule.openDatabase}</span>
            </Button>
          </div>
        </div>
      </Surface>
    </div>
  );
}
