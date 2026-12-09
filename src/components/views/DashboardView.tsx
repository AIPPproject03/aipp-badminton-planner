import {
  Activity,
  CalendarClock,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  GitBranch,
  Globe,
  HardDriveDownload,
  ShieldCheck,
  Trophy,
  Users,
} from 'lucide-react';
import { formatBytes, formatTimestamp } from '../../shared/formatters';
import { getTranslations } from '../../shared/i18n';
import type {
  AppSettings,
  DashboardOverview,
  NavSectionId,
} from '../../shared/types';
import { Button, SectionHeader, StatusText, Surface } from '../ui/Primitives';

interface DashboardViewProps {
  overview: DashboardOverview;
  settings: AppSettings;
  onNavigate: (section: NavSectionId) => void;
  onQuickBackup: () => Promise<void>;
  onRunIntegrityCheck: () => Promise<void>;
  onToggleLanguage: () => Promise<void>;
  busyAction: string | null;
}

export function DashboardView({
  overview,
  settings,
  onNavigate,
  onQuickBackup,
  onRunIntegrityCheck,
  onToggleLanguage,
  busyAction,
}: DashboardViewProps) {
  const t = getTranslations(settings.language);
  const { metrics, storage } = overview;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#111827] tracking-[-0.02em]">
            {t.dashboard.title}
          </h1>
          <p className="text-sm text-[#6B7280] mt-1">{t.dashboard.subtitle}</p>
        </div>
        <div className="flex items-center gap-2.5">
          <Button
            variant="secondary"
            size="sm"
            onClick={onQuickBackup}
            disabled={busyAction !== null}
          >
            <HardDriveDownload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t.dashboard.secondaryAction}</span>
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => onNavigate('tournaments')}
          >
            <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t.dashboard.primaryAction}</span>
          </Button>
        </div>
      </div>

      {/* Primary KPI Strip - single flat surface with hairline dividers and Match Telemetry focal point */}
      <Surface variant="elevated">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E8F0]">
          {/* Tournaments */}
          <div className="p-5">
            <p className="text-xs font-semibold text-[#4B5563]">{t.dashboard.kpi.totalTournaments}</p>
            <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-[#111827]">
              {metrics.totalTournaments}
            </p>
            <p className="mt-2 text-xs text-[#4B5563] font-mono tabular-nums">
              {metrics.activeTournaments} {t.dashboard.kpi.activeTournaments.toLowerCase()}
              <span aria-hidden="true"> · </span>
              {metrics.upcomingTournaments} {t.dashboard.kpi.upcomingTournaments.toLowerCase()}
              <span aria-hidden="true"> · </span>
              {metrics.completedTournaments} {t.dashboard.kpi.completedTournaments.toLowerCase()}
            </p>
          </div>

          {/* Players & Pairs */}
          <div className="p-5">
            <p className="text-xs font-semibold text-[#4B5563]">{t.dashboard.kpi.totalPlayers}</p>
            <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-[#111827]">
              {metrics.totalPlayers}
            </p>
            <p className="mt-2 text-xs text-[#4B5563] font-mono tabular-nums">
              {metrics.totalPairs} {t.dashboard.kpi.totalPairs.toLowerCase()}
              <span aria-hidden="true"> · </span>
              {metrics.totalClubs} {settings.language === 'id' ? 'klub' : 'clubs'}
            </p>
          </div>

          {/* Matches (Primary Focal Telemetry) */}
          <div className="p-5 bg-[#F0FDF4]/60">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#14532D]">{t.dashboard.kpi.totalMatches}</p>
              {metrics.runningMatches > 0 && (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#15803D]">
                  <span className="w-2 h-2 rounded-full bg-[#15803D]" aria-hidden="true" />
                  {metrics.runningMatches} {t.dashboard.kpi.runningMatches.toLowerCase()}
                </span>
              )}
            </div>
            <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-[#14532D]">
              {metrics.totalMatches}
            </p>
            <p className="mt-2 text-xs text-[#166534] font-mono tabular-nums">
              {metrics.completedMatches} {t.dashboard.kpi.completedMatches.toLowerCase()}
              <span aria-hidden="true"> · </span>
              {metrics.pendingMatches} {t.dashboard.kpi.pendingMatches.toLowerCase()}
            </p>
          </div>

          {/* Courts */}
          <div className="p-5">
            <p className="text-xs font-semibold text-[#4B5563]">{t.dashboard.kpi.availableCourts}</p>
            <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-[#111827]">
              {metrics.availableCourts}
              <span className="text-sm font-normal text-[#4B5563]"> / {metrics.totalCourts}</span>
            </p>
            <p className="mt-2 text-xs text-[#4B5563]">
              {settings.language === 'id'
                ? `Default ${settings.defaultCourtCount} lapangan (${settings.defaultCourtOpenTime}-${settings.defaultCourtCloseTime})`
                : `Default ${settings.defaultCourtCount} courts (${settings.defaultCourtOpenTime}-${settings.defaultCourtCloseTime})`}
            </p>
          </div>
        </div>
      </Surface>

      {/* Main Content Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left 8 Columns: Operations Desk + Category Distribution + Schedule/Results */}
        <div className="xl:col-span-8 space-y-6">
          {/* Tournament Operations Workflow Desk */}
          <Surface>
            <SectionHeader
              title={settings.language === 'id' ? 'Meja Operasi Turnamen' : 'Tournament Operations Desk'}
              subtitle={
                settings.language === 'id'
                  ? 'Akses cepat ke alur kerja utama penyelenggaraan turnamen'
                  : 'Direct access to core tournament management workflows'
              }
            />
            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                {
                  section: 'tournaments' as NavSectionId,
                  icon: Trophy,
                  title: settings.language === 'id' ? 'Turnamen & Kategori' : 'Tournaments & Categories',
                  desc:
                    settings.language === 'id'
                      ? 'Kelola turnamen, lapangan, dan nomor pertandingan MS/MD/XD.'
                      : 'Configure tournaments, courts, and MS/MD/XD divisions.',
                },
                {
                  section: 'participants' as NavSectionId,
                  icon: Users,
                  title: settings.language === 'id' ? 'Peserta & Klub' : 'Participants & Clubs',
                  desc:
                    settings.language === 'id'
                      ? 'Registrasi atlet, pasangan ganda, seed, dan impor CSV.'
                      : 'Register athletes, doubles pairs, seeds, and CSV imports.',
                },
                {
                  section: 'draws' as NavSectionId,
                  icon: GitBranch,
                  title: settings.language === 'id' ? 'Undian & Penjadwalan' : 'Draws & Scheduling',
                  desc:
                    settings.language === 'id'
                      ? 'Buat bagan BWF, cetak skema PDF, dan susun jadwal otomatis.'
                      : 'Generate BWF brackets, print draw PDFs, and auto-schedule.',
                },
                {
                  section: 'live-control' as NavSectionId,
                  icon: Activity,
                  title: settings.language === 'id' ? 'Kontrol Lapangan & Laporan' : 'Live Control & Reports',
                  desc:
                    settings.language === 'id'
                      ? 'Skoring langsung 21/30, scoresheet BWF, dan ekspor PDF/Excel.'
                      : 'Live 21/30 court scoring, BWF scoresheets, and PDF/Excel exports.',
                },
              ].map((op) => {
                const OpIcon = op.icon;
                return (
                  <button
                    key={op.section}
                    type="button"
                    onClick={() => onNavigate(op.section)}
                    className="min-h-[44px] text-left p-3.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] hover:bg-[#F0FDF4] hover:border-[#BBF7D0] transition-colors flex items-start gap-3"
                  >
                    <span className="w-8 h-8 rounded-md bg-white border border-[#E2E8F0] flex items-center justify-center shrink-0 text-[#15803D]">
                      <OpIcon className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold text-[#111827]">{op.title}</span>
                      <span className="block text-xs text-[#4B5563] mt-0.5 leading-relaxed">
                        {op.desc}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="px-4 pb-4 flex flex-wrap items-center gap-2">
              <Button variant="ghost" size="sm" onClick={() => onNavigate('scheduling')}>
                <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.nav.scheduling}</span>
              </Button>
              <Button variant="ghost" size="sm" onClick={() => onNavigate('reports')}>
                <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.nav.reports}</span>
              </Button>
            </div>
          </Surface>

          {/* Category Distribution (Live SQLite Breakdown) */}
          {overview.categoryDistribution.length > 0 && (
            <Surface>
              <SectionHeader title={t.dashboard.sections.categoriesTitle} />
              <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-3">
                {overview.categoryDistribution.map((cat, idx) => (
                  <div
                    key={`${cat.code}-${cat.name}-${idx}`}
                    className="flex items-center justify-between gap-3 py-1.5 border-b border-[#EEF2F0] text-xs"
                  >
                    <span className="truncate text-[#374151]">
                      <span className="font-mono font-semibold text-[#15803D] mr-1.5">
                        {cat.code}
                      </span>
                      {cat.name}
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-[#111827] shrink-0">
                      {cat.entryCount}
                    </span>
                  </div>
                ))}
              </div>
            </Surface>
          )}

          {/* Upcoming Matches & Recent Results */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Surface>
              <SectionHeader title={t.dashboard.sections.scheduleTitle} />
              <div className="p-5">
                {overview.upcomingMatches.length === 0 ? (
                  <p className="text-xs text-[#6B7280] leading-relaxed">
                    {t.dashboard.sections.scheduleEmpty}
                  </p>
                ) : (
                  <ul className="divide-y divide-[#F3F4F6] -my-2">
                    {overview.upcomingMatches.map((m) => (
                      <li key={m.id} className="py-2.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#111827] truncate">
                            {m.participantA} vs {m.participantB}
                          </span>
                          <span className="font-mono tabular-nums text-[#4B5563] shrink-0">
                            {m.scheduledTime || '-'}
                          </span>
                        </div>
                        <p className="text-[#6B7280] mt-0.5 truncate">
                          {m.categoryName} · {m.roundLabel} · {m.courtName || 'TBD'}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </Surface>

            <Surface>
              <SectionHeader title={t.dashboard.sections.resultsTitle} />
              <div className="p-5">
                {overview.recentResults.length === 0 ? (
                  <p className="text-xs text-[#6B7280] leading-relaxed">
                    {t.dashboard.sections.resultsEmpty}
                  </p>
                ) : (
                  <ul className="divide-y divide-[#F3F4F6] -my-2">
                    {overview.recentResults.map((m) => (
                      <li key={m.id} className="py-2.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#111827] truncate">
                            {m.participantA} vs {m.participantB}
                          </span>
                          <span className="font-mono tabular-nums text-[#15803D] font-semibold shrink-0">
                            {m.scoreSummary || '-'}
                          </span>
                        </div>
                        <p className="text-[#4B5563] mt-0.5 truncate">
                          {m.categoryName} · {m.winnerName || '-'}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </Surface>
          </div>
        </div>

        {/* Right 4 Columns: Storage Health + Quick Actions + Activity Timeline */}
        <div className="xl:col-span-4 space-y-6">
          {/* Local Database Health */}
          <Surface>
            <SectionHeader
              title={t.dashboard.sections.storageTitle}
              action={
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onNavigate('database')}
                >
                  <Database className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{settings.language === 'id' ? 'Detail' : 'Details'}</span>
                </Button>
              }
            />
            <dl className="px-5 py-4 divide-y divide-[#F3F4F6] text-xs">
              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-[#6B7280]">{t.dashboard.storage.engine}</dt>
                <dd className="font-mono font-medium text-[#111827]">
                  SQLite ({storage.journalMode.toUpperCase()})
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-[#6B7280]">{t.dashboard.storage.fileSize}</dt>
                <dd className="font-mono tabular-nums font-medium text-[#111827]">
                  {formatBytes(storage.dbSizeBytes)}
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-[#6B7280]">{t.dashboard.storage.schemaVersion}</dt>
                <dd className="font-mono tabular-nums font-medium text-[#111827]">
                  v{storage.schemaVersion} ({storage.appliedMigrations.length}{' '}
                  {settings.language === 'id' ? 'migrasi' : 'migrations'})
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-[#6B7280]">{t.dashboard.storage.integrity}</dt>
                <dd>
                  <StatusText
                    tone={
                      storage.integrityStatus === 'ok'
                        ? 'success'
                        : storage.integrityStatus === 'error'
                          ? 'danger'
                          : 'neutral'
                    }
                    label={
                      storage.integrityStatus === 'ok'
                        ? t.dashboard.storage.verified
                        : storage.integrityStatus === 'error'
                          ? t.dashboard.storage.error
                          : t.dashboard.storage.unchecked
                    }
                  />
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-[#6B7280]">{t.dashboard.storage.lastBackup}</dt>
                <dd className="font-mono tabular-nums text-[#111827]">
                  {storage.lastBackupAt
                    ? formatTimestamp(
                        storage.lastBackupAt,
                        settings.dateFormat,
                        settings.timeFormat,
                        settings.language
                      )
                    : t.dashboard.storage.never}
                </dd>
              </div>
            </dl>

            {/* Quick Foundation Actions */}
            <div className="px-5 py-4 border-t border-[#E5E7EB] space-y-2">
              <p className="text-[11px] font-semibold text-[#6B7280] mb-2">
                {t.dashboard.sections.quickActionsTitle}
              </p>
              <button
                type="button"
                onClick={onRunIntegrityCheck}
                disabled={busyAction !== null}
                className="w-full min-h-[44px] sm:min-h-[38px] flex items-center justify-between px-3 py-2 text-xs font-medium text-[#111827] bg-[#F8FAFC] hover:bg-[#EEF2F0] border border-[#E2E8F0] rounded-md transition-colors disabled:opacity-50"
              >
                <span className="flex items-center gap-2">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#15803D]" aria-hidden="true" />
                  <span>{t.dashboard.quickActions.verifyDb}</span>
                </span>
              </button>
              <button
                type="button"
                onClick={onToggleLanguage}
                disabled={busyAction !== null}
                className="w-full min-h-[44px] sm:min-h-[38px] flex items-center justify-between px-3 py-2 text-xs font-medium text-[#111827] bg-[#F8FAFC] hover:bg-[#EEF2F0] border border-[#E2E8F0] rounded-md transition-colors disabled:opacity-50"
              >
                <span className="flex items-center gap-2">
                  <Globe className="w-3.5 h-3.5 text-[#15803D]" aria-hidden="true" />
                  <span>{t.dashboard.quickActions.switchLang}</span>
                </span>
                <span className="font-mono text-[11px] text-[#6B7280]">
                  {settings.language.toUpperCase()}
                </span>
              </button>
            </div>
          </Surface>

          {/* Activity Timeline */}
          <Surface>
            <SectionHeader title={t.dashboard.sections.activityTitle} />
            <div className="px-5 py-3">
              {overview.recentActivity.length === 0 ? (
                <p className="py-4 text-xs text-[#6B7280]">{t.dashboard.sections.activityEmpty}</p>
              ) : (
                <ul className="divide-y divide-[#F3F4F6]">
                  {overview.recentActivity.slice(0, 6).map((item) => (
                    <li key={item.id} className="py-3 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-medium text-[#111827] flex items-center gap-1.5">
                          <CheckCircle2
                            className="w-3.5 h-3.5 text-[#15803D] shrink-0"
                            aria-hidden="true"
                          />
                          <span>{item.action}</span>
                        </span>
                      </div>
                      {item.details && (
                        <p className="text-[#4B5563] mt-1 pl-5 leading-relaxed">{item.details}</p>
                      )}
                      <p className="text-[11px] font-mono tabular-nums text-[#6B7280] mt-1 pl-5">
                        {formatTimestamp(
                          item.createdAt,
                          settings.dateFormat,
                          settings.timeFormat,
                          settings.language
                        )}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Surface>
        </div>
      </div>
    </div>
  );
}
