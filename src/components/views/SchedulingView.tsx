import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Download,
  Edit3,
  Plus,
  Printer,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { aippApi } from '../../client/api';
import { downloadBinaryFile } from '../../client/download';
import { generateOfficialScoresheetsPdf } from '../../client/scoresheetPdf';
import type {
  AppSettings,
  CategoryRecord,
  CourtRecord,
  CourtStatus,
  NavSectionId,
  OperationalMatchRecord,
  ScheduleConflictItem,
  TournamentRecord,
} from '../../shared/types';
import { OfficialScoresheetModal } from '../matches/OfficialScoresheetModal';
import {
  Button,
  ConfirmDialog,
  InputField,
  SectionHeader,
  SelectField,
  StatusText,
  Surface,
} from '../ui/Primitives';

interface SchedulingViewProps {
  tournaments: TournamentRecord[];
  activeTournamentId: number | null;
  onSelectTournament: (id: number) => void;
  categories: CategoryRecord[];
  settings: AppSettings;
  onNavigate: (section: NavSectionId) => void;
  onRefreshAll: () => Promise<void>;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

const MATCH_STATUS_LABELS: Record<string, { id: string; en: string; tone: 'neutral' | 'info' | 'warning' | 'success' | 'danger' }> = {
  scheduled: { id: 'Terjadwal', en: 'Scheduled', tone: 'neutral' },
  called: { id: 'Dipanggil', en: 'Called', tone: 'warning' },
  on_court: { id: 'Di Lapangan', en: 'On Court', tone: 'info' },
  in_progress: { id: 'Berlangsung', en: 'In Progress', tone: 'info' },
  completed: { id: 'Selesai', en: 'Completed', tone: 'success' },
  walkover: { id: 'Walkover', en: 'Walkover', tone: 'success' },
  retired: { id: 'Retired', en: 'Retired', tone: 'warning' },
  abandoned: { id: 'Dihentikan', en: 'Abandoned', tone: 'danger' },
  postponed: { id: 'Ditunda', en: 'Postponed', tone: 'warning' },
};

export function SchedulingView({
  tournaments,
  activeTournamentId,
  onSelectTournament,
  categories,
  settings,
  onNavigate,
  onRefreshAll,
  onNotify,
}: SchedulingViewProps) {
  const isId = settings.language === 'id';
  const activeTournament = useMemo(
    () => tournaments.find((t) => t.id === activeTournamentId) ?? tournaments[0] ?? null,
    [tournaments, activeTournamentId]
  );

  const [tab, setTab] = useState<'schedule' | 'courts'>('schedule');
  const [courts, setCourts] = useState<CourtRecord[]>([]);
  const [matches, setMatches] = useState<OperationalMatchRecord[]>([]);
  const [conflicts, setConflicts] = useState<ScheduleConflictItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  // Filters
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [courtFilter, setCourtFilter] = useState<string>('all');
  const [search, setSearch] = useState('');

  // Auto-schedule controls
  const [autoDate, setAutoDate] = useState(activeTournament?.startDate || new Date().toISOString().slice(0, 10));
  const [autoStartTime, setAutoStartTime] = useState(settings.defaultCourtOpenTime || '08:00');
  const [autoEndTime, setAutoEndTime] = useState(settings.defaultCourtCloseTime || '20:00');
  const [autoDuration, setAutoDuration] = useState(settings.defaultMatchDurationMinutes || 30);
  const [autoRest, setAutoRest] = useState(settings.defaultRestPeriodMinutes || 20);
  const [onlyUnscheduled, setOnlyUnscheduled] = useState(true);

  // Modals
  const [scoresheetMatch, setScoresheetMatch] = useState<OperationalMatchRecord | null>(null);
  const [editScheduleMatch, setEditScheduleMatch] = useState<OperationalMatchRecord | null>(null);
  const [schedCourtId, setSchedCourtId] = useState<string>('');
  const [schedDate, setSchedDate] = useState('');
  const [schedTime, setSchedTime] = useState('');
  const [schedDuration, setSchedDuration] = useState(30);
  const [schedUmpire, setSchedUmpire] = useState('');
  const [schedServiceJudge, setSchedServiceJudge] = useState('');

  // Court CRUD modal
  const [courtModalOpen, setCourtModalOpen] = useState(false);
  const [editingCourt, setEditingCourt] = useState<CourtRecord | null>(null);
  const [courtNum, setCourtNum] = useState(1);
  const [courtName, setCourtName] = useState('');
  const [courtOpenTime, setCourtOpenTime] = useState(settings.defaultCourtOpenTime || '08:00');
  const [courtCloseTime, setCourtCloseTime] = useState(settings.defaultCourtCloseTime || '20:00');
  const [courtStatus, setCourtStatus] = useState<CourtStatus>('available');
  const [courtEnabled, setCourtEnabled] = useState(true);
  const [courtNotes, setCourtNotes] = useState('');

  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [deleteCourtTarget, setDeleteCourtTarget] = useState<CourtRecord | null>(null);

  useEffect(() => {
    if (activeTournament?.startDate) {
      setAutoDate(activeTournament.startDate);
    }
  }, [activeTournament]);

  const loadData = useCallback(async () => {
    if (!activeTournament) {
      setCourts([]);
      setMatches([]);
      setConflicts([]);
      return;
    }
    setLoading(true);
    try {
      const [cList, mList, cfList] = await Promise.all([
        aippApi.listCourts(activeTournament.id),
        aippApi.listMatches(activeTournament.id),
        aippApi.listScheduleConflicts(activeTournament.id),
      ]);
      setCourts(cList);
      setMatches(mList);
      setConflicts(cfList);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to load schedule');
    } finally {
      setLoading(false);
    }
  }, [activeTournament, onNotify]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredMatches = useMemo(() => {
    const q = search.trim().toLowerCase();
    return matches.filter((m) => {
      if (categoryFilter !== 'all' && String(m.categoryId) !== categoryFilter) return false;
      if (courtFilter === 'unassigned' && m.courtId !== null) return false;
      if (courtFilter !== 'all' && courtFilter !== 'unassigned' && String(m.courtId) !== courtFilter) {
        return false;
      }
      if (q) {
        const hay = `${m.categoryCode} M${m.matchNumber ?? m.matchOrder} ${m.roundLabel} ${m.participantAName ?? ''} ${m.participantBName ?? ''} ${m.courtName ?? ''} ${m.umpireName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [matches, categoryFilter, courtFilter, search]);

  const conflictMatchIds = useMemo(() => {
    const set = new Set<number>();
    for (const c of conflicts) {
      set.add(c.matchId);
      if (c.otherMatchId) set.add(c.otherMatchId);
    }
    return set;
  }, [conflicts]);

  const scheduledCount = useMemo(
    () => matches.filter((m) => m.courtId && m.scheduledDate && m.scheduledTime).length,
    [matches]
  );

  const handleAutoSchedule = async () => {
    if (!activeTournament) return;
    setBusy('auto');
    try {
      const res = await aippApi.autoScheduleMatches({
        tournamentId: activeTournament.id,
        categoryIds: categoryFilter !== 'all' ? [Number(categoryFilter)] : undefined,
        startDate: autoDate,
        startTime: autoStartTime,
        endTime: autoEndTime,
        matchDurationMinutes: autoDuration,
        restPeriodMinutes: autoRest,
        onlyUnscheduled,
      });
      await Promise.all([loadData(), onRefreshAll()]);
      onNotify(
        'success',
        isId
          ? `Penjadwalan otomatis selesai: ${res.scheduledCount} laga dijadwalkan (${res.conflictsRemaining} konflik).`
          : `Auto-schedule completed: ${res.scheduledCount} matches assigned (${res.conflictsRemaining} conflicts).`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Auto-schedule failed');
    } finally {
      setBusy(null);
    }
  };

  const handleClearSchedule = async () => {
    if (!activeTournament) return;
    setBusy('clear');
    try {
      const res = await aippApi.clearTournamentSchedule(activeTournament.id);
      setConfirmClearOpen(false);
      await Promise.all([loadData(), onRefreshAll()]);
      onNotify(
        'success',
        isId
          ? `${res.clearedCount} jadwal laga yang belum dimulai berhasil dibersihkan.`
          : `Cleared schedule for ${res.clearedCount} unstarted matches.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to clear schedule');
    } finally {
      setBusy(null);
    }
  };

  const handleBatchDownloadScoresheets = async () => {
    const printable = filteredMatches.filter(
      (m) => m.participantAEntryId !== null || m.participantBEntryId !== null
    );
    if (printable.length === 0) {
      onNotify(
        'error',
        isId
          ? 'Belum ada pertandingan dengan peserta yang siap dicetak skorsheetnya.'
          : 'No playable matches available to print scoresheets.'
      );
      return;
    }
    setBusy('batch-pdf');
    try {
      const bytes = await generateOfficialScoresheetsPdf(printable, {
        organizationName: settings.organizationName,
      });
      downloadBinaryFile(`scoresheets-batch-${activeTournament?.id ?? 'tournament'}.pdf`, bytes);
      onNotify(
        'success',
        isId
          ? `Berhasil mengunduh paket ${printable.length} skorsheet resmi (A4 Landscape PDF).`
          : `Downloaded batch PDF with ${printable.length} official A4 Landscape scoresheets.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'PDF generation failed');
    } finally {
      setBusy(null);
    }
  };

  const openScheduleEditor = (m: OperationalMatchRecord) => {
    setEditScheduleMatch(m);
    setSchedCourtId(m.courtId ? String(m.courtId) : '');
    setSchedDate(m.scheduledDate || autoDate);
    setSchedTime(m.scheduledTime || autoStartTime);
    setSchedDuration(m.estimatedDurationMinutes || 30);
    setSchedUmpire(m.umpireName || '');
    setSchedServiceJudge(m.serviceJudgeName || '');
  };

  const handleSaveMatchSchedule = async () => {
    if (!editScheduleMatch) return;
    setBusy('save-sched');
    try {
      const res = await aippApi.updateMatchSchedule(editScheduleMatch.id, {
        courtId: schedCourtId ? Number(schedCourtId) : null,
        scheduledDate: schedDate.trim() || null,
        scheduledTime: schedTime.trim() || null,
        estimatedDurationMinutes: schedDuration,
        umpireName: schedUmpire,
        serviceJudgeName: schedServiceJudge,
      });
      setConflicts(res.conflicts);
      setEditScheduleMatch(null);
      await Promise.all([loadData(), onRefreshAll()]);
      onNotify(
        'success',
        isId ? 'Jadwal & petugas pertandingan disimpan.' : 'Match schedule & officials updated.'
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to update schedule');
    } finally {
      setBusy(null);
    }
  };

  const openNewCourtModal = () => {
    const nextNum = courts.length > 0 ? Math.max(...courts.map((c) => c.courtNumber)) + 1 : 1;
    setEditingCourt(null);
    setCourtNum(nextNum);
    setCourtName(isId ? `Lapangan ${nextNum}` : `Court ${nextNum}`);
    setCourtOpenTime(settings.defaultCourtOpenTime || '08:00');
    setCourtCloseTime(settings.defaultCourtCloseTime || '20:00');
    setCourtStatus('available');
    setCourtEnabled(true);
    setCourtNotes('');
    setCourtModalOpen(true);
  };

  const openEditCourtModal = (c: CourtRecord) => {
    setEditingCourt(c);
    setCourtNum(c.courtNumber);
    setCourtName(c.name);
    setCourtOpenTime(c.openTime);
    setCourtCloseTime(c.closeTime);
    setCourtStatus(c.status);
    setCourtEnabled(c.isEnabled);
    setCourtNotes(c.notes);
    setCourtModalOpen(true);
  };

  const handleSaveCourt = async () => {
    if (!activeTournament) return;
    setBusy('save-court');
    try {
      const payload = {
        tournamentId: activeTournament.id,
        courtNumber: courtNum,
        name: courtName,
        isEnabled: courtEnabled,
        openTime: courtOpenTime,
        closeTime: courtCloseTime,
        status: courtStatus,
        notes: courtNotes,
      };
      if (editingCourt) {
        await aippApi.updateCourt(editingCourt.id, payload);
      } else {
        await aippApi.createCourt(payload);
      }
      setCourtModalOpen(false);
      await Promise.all([loadData(), onRefreshAll()]);
      onNotify(
        'success',
        editingCourt
          ? isId
            ? 'Data lapangan diperbarui.'
            : 'Court updated.'
          : isId
            ? 'Lapangan baru ditambahkan.'
            : 'Court added.'
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save court');
    } finally {
      setBusy(null);
    }
  };

  const handleDeleteCourt = async () => {
    if (!deleteCourtTarget) return;
    setBusy('del-court');
    try {
      await aippApi.deleteCourt(deleteCourtTarget.id);
      setDeleteCourtTarget(null);
      await Promise.all([loadData(), onRefreshAll()]);
      onNotify('success', isId ? 'Lapangan dihapus.' : 'Court deleted.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to delete court');
    } finally {
      setBusy(null);
    }
  };

  if (!activeTournament) {
    return (
      <Surface className="p-10 text-center space-y-3">
        <CalendarClock className="w-8 h-8 text-[#9CA3AF] mx-auto" />
        <p className="text-sm font-semibold text-[#111827]">
          {isId ? 'Belum Ada Turnamen Aktif' : 'No Active Tournament'}
        </p>
        <Button variant="primary" size="sm" onClick={() => onNavigate('tournaments')}>
          {isId ? 'Buka Turnamen' : 'Go to Tournaments'}
        </Button>
      </Surface>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#111827] tracking-[-0.02em]">
            {isId ? 'Jadwal Pertandingan & Manajemen Lapangan' : 'Match Scheduling & Court Management'}
          </h1>
          <p className="text-xs text-[#6B7280] mt-1">
            {isId
              ? 'Penjadwalan otomatis anti-bentrok, deteksi waktu istirahat pemain, pengaturan lapangan, dan cetak paket skorsheet resmi.'
              : 'Conflict-free auto-scheduling, player rest-period detection, court operations, and official scoresheet batch printing.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label={isId ? 'Turnamen Aktif' : 'Active Tournament'}
            value={activeTournament.id}
            onChange={(e) => onSelectTournament(Number(e.target.value))}
            className="h-9 rounded-md border border-[#D1D5DB] bg-white px-3 text-xs font-medium text-[#111827]"
          >
            {tournaments.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>

          <div className="inline-flex items-center gap-1 p-0.5 bg-[#F3F4F6] rounded-md">
            <button
              type="button"
              onClick={() => setTab('schedule')}
              className={`px-3 py-1.5 text-xs font-medium rounded ${
                tab === 'schedule' ? 'bg-white text-[#111827] shadow-xs' : 'text-[#4B5563]'
              }`}
            >
              {isId ? `Jadwal (${matches.length})` : `Schedule (${matches.length})`}
            </button>
            <button
              type="button"
              onClick={() => setTab('courts')}
              className={`px-3 py-1.5 text-xs font-medium rounded ${
                tab === 'courts' ? 'bg-white text-[#111827] shadow-xs' : 'text-[#4B5563]'
              }`}
            >
              {isId ? `Lapangan (${courts.length})` : `Courts (${courts.length})`}
            </button>
          </div>
        </div>
      </div>

      {/* KPI Strip */}
      <Surface>
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#E5E7EB]">
          <div className="p-4">
            <p className="text-[11px] font-semibold text-[#6B7280] uppercase">
              {isId ? 'Lapangan Aktif' : 'Active Courts'}
            </p>
            <p className="text-xl font-bold font-mono tabular-nums text-[#111827] mt-1">
              {courts.filter((c) => c.isEnabled && c.status !== 'maintenance').length} / {courts.length}
            </p>
          </div>
          <div className="p-4">
            <p className="text-[11px] font-semibold text-[#6B7280] uppercase">
              {isId ? 'Terjadwal' : 'Scheduled'}
            </p>
            <p className="text-xl font-bold font-mono tabular-nums text-[#15803D] mt-1">
              {scheduledCount} / {matches.length}
            </p>
          </div>
          <div className="p-4">
            <p className="text-[11px] font-semibold text-[#6B7280] uppercase">
              {isId ? 'Belum Dijadwalkan' : 'Unscheduled'}
            </p>
            <p className="text-xl font-bold font-mono tabular-nums text-[#111827] mt-1">
              {matches.length - scheduledCount}
            </p>
          </div>
          <div className="p-4">
            <p className="text-[11px] font-semibold text-[#6B7280] uppercase">
              {isId ? 'Konflik Jadwal' : 'Schedule Conflicts'}
            </p>
            <p
              className={`text-xl font-bold font-mono tabular-nums mt-1 ${
                conflicts.length > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
              }`}
            >
              {conflicts.length}
            </p>
          </div>
        </div>
      </Surface>

      {/* Conflict Alert Panel */}
      {conflicts.length > 0 && (
        <Surface className="border-[#FECACA] bg-[#FEF2F2]/60 p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#991B1B]">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              {isId
                ? `${conflicts.length} konflik / peringatan jadwal terdeteksi`
                : `${conflicts.length} scheduling conflict(s) detected`}
            </span>
          </div>
          <ul className="space-y-1 text-xs text-[#7F1D1D] pl-6 list-disc">
            {conflicts.slice(0, 6).map((cf, idx) => (
              <li key={idx}>{cf.message}</li>
            ))}
          </ul>
        </Surface>
      )}

      {tab === 'schedule' ? (
        <>
          {/* Auto-Scheduler Panel */}
          <Surface>
            <SectionHeader
              title={isId ? 'Penjadwal Otomatis (Auto-Scheduler)' : 'Conflict-Free Auto-Scheduler'}
              subtitle={
                isId
                  ? 'Mengalokasikan laga per babak secara berurutan tanpa bentrok lapangan maupun pemain.'
                  : 'Assigns matches in round order with zero court overlaps and enforced player rest intervals.'
              }
              action={
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void handleBatchDownloadScoresheets()}
                    disabled={busy !== null || filteredMatches.length === 0}
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{isId ? 'Paket Skorsheet PDF' : 'Batch Scoresheets PDF'}</span>
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setConfirmClearOpen(true)}
                    disabled={busy !== null || scheduledCount === 0}
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{isId ? 'Bersihkan Jadwal' : 'Clear Schedule'}</span>
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => void handleAutoSchedule()}
                    disabled={busy !== null || matches.length === 0}
                  >
                    <Wand2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {busy === 'auto'
                        ? isId
                          ? 'Menjadwalkan...'
                          : 'Scheduling...'
                        : isId
                          ? 'Auto-Jadwalkan'
                          : 'Auto-Schedule'}
                    </span>
                  </Button>
                </div>
              }
            />
            <div className="p-5 grid grid-cols-2 md:grid-cols-6 gap-3 items-end">
              <InputField
                label={isId ? 'Tanggal Mulai' : 'Start Date'}
                type="date"
                value={autoDate}
                onChange={(e) => setAutoDate(e.target.value)}
              />
              <InputField
                label={isId ? 'Jam Mulai' : 'Start Time'}
                type="time"
                value={autoStartTime}
                onChange={(e) => setAutoStartTime(e.target.value)}
              />
              <InputField
                label={isId ? 'Jam Selesai' : 'End Time'}
                type="time"
                value={autoEndTime}
                onChange={(e) => setAutoEndTime(e.target.value)}
              />
              <InputField
                label={isId ? 'Durasi (mnt)' : 'Duration (min)'}
                type="number"
                min={10}
                max={180}
                value={autoDuration}
                onChange={(e) => setAutoDuration(Math.max(10, Number(e.target.value) || 30))}
              />
              <InputField
                label={isId ? 'Istirahat (mnt)' : 'Rest (min)'}
                type="number"
                min={0}
                max={180}
                value={autoRest}
                onChange={(e) => setAutoRest(Math.max(0, Number(e.target.value) || 0))}
              />
              <label className="inline-flex items-center gap-2 text-xs text-[#374151] h-9 cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyUnscheduled}
                  onChange={(e) => setOnlyUnscheduled(e.target.checked)}
                  className="h-4 w-4 rounded border-[#D1D5DB] text-[#15803D]"
                />
                <span>{isId ? 'Belum terjadwal saja' : 'Unscheduled only'}</span>
              </label>
            </div>
          </Surface>

          {/* Match Schedule Table */}
          <Surface>
            <SectionHeader
              title={isId ? 'Daftar Jadwal Pertandingan' : 'Match Schedule Order of Play'}
              action={
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label={isId ? 'Filter Kategori' : 'Filter Category'}
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    className="h-8 rounded-md border border-[#D1D5DB] bg-white px-2.5 text-xs"
                  >
                    <option value="all">{isId ? 'Semua Kategori' : 'All Categories'}</option>
                    {categories.map((c) => (
                      <option key={c.id} value={String(c.id)}>
                        {c.code} — {c.name}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label={isId ? 'Filter Lapangan' : 'Filter Court'}
                    value={courtFilter}
                    onChange={(e) => setCourtFilter(e.target.value)}
                    className="h-8 rounded-md border border-[#D1D5DB] bg-white px-2.5 text-xs"
                  >
                    <option value="all">{isId ? 'Semua Lapangan' : 'All Courts'}</option>
                    <option value="unassigned">{isId ? 'Belum Ada Lapangan' : 'Unassigned'}</option>
                    {courts.map((c) => (
                      <option key={c.id} value={String(c.id)}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={isId ? 'Cari pemain / no laga...' : 'Search player / match...'}
                    className="h-8 w-44 rounded-md border border-[#D1D5DB] bg-white px-2.5 text-xs"
                  />
                </div>
              }
            />

            {loading ? (
              <div className="p-8 text-center text-xs text-[#6B7280]">
                {isId ? 'Memuat jadwal pertandingan...' : 'Loading match schedule...'}
              </div>
            ) : filteredMatches.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <p className="text-xs text-[#6B7280]">
                  {matches.length === 0
                    ? isId
                      ? 'Belum ada pertandingan. Buat undian di menu Undian & Bagan terlebih dahulu.'
                      : 'No matches found. Generate a draw first in Draws & Brackets.'
                    : isId
                      ? 'Tidak ada pertandingan sesuai filter.'
                      : 'No matches match the current filter.'}
                </p>
                {matches.length === 0 && (
                  <Button variant="secondary" size="sm" onClick={() => onNavigate('draws')}>
                    {isId ? 'Buka Undian & Bagan' : 'Open Draws & Brackets'}
                  </Button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-[11px] font-semibold text-[#6B7280]">
                      <th className="py-2.5 px-4">{isId ? 'No & Babak' : 'Match'}</th>
                      <th className="py-2.5 px-4">{isId ? 'Peserta Pertandingan' : 'Matchup'}</th>
                      <th className="py-2.5 px-3">{isId ? 'Lapangan' : 'Court'}</th>
                      <th className="py-2.5 px-3">{isId ? 'Tanggal & Jam' : 'Date & Time'}</th>
                      <th className="py-2.5 px-3">{isId ? 'Wasit' : 'Umpire'}</th>
                      <th className="py-2.5 px-3">{isId ? 'Status' : 'Status'}</th>
                      <th className="py-2.5 px-4 text-right">{isId ? 'Aksi' : 'Actions'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F3F4F6]">
                    {filteredMatches.map((m) => {
                      const hasConflict = conflictMatchIds.has(m.id);
                      const st = MATCH_STATUS_LABELS[m.status] ?? MATCH_STATUS_LABELS.scheduled;
                      return (
                        <tr
                          key={m.id}
                          className={hasConflict ? 'bg-[#FEF2F2]/60' : 'hover:bg-[#F9FAFB]'}
                        >
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono font-semibold text-[#15803D]">
                                {m.categoryCode}
                              </span>
                              <span className="font-mono text-[#374151]">
                                {m.roundLabel} #{m.matchNumber ?? m.matchOrder}
                              </span>
                              {hasConflict && (
                                <AlertTriangle
                                  className="w-3.5 h-3.5 text-[#DC2626]"
                                  aria-label="Conflict"
                                />
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-medium text-[#111827]">
                              {m.participantAName || (isId ? 'Menunggu' : 'TBD')}{' '}
                              <span className="text-[#9CA3AF] font-normal">vs</span>{' '}
                              {m.participantBName || (isId ? 'Menunggu' : 'TBD')}
                            </div>
                            {m.scoreSummary && (
                              <p className="text-[11px] font-mono text-[#15803D] mt-0.5">
                                {m.scoreSummary}
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap text-[#374151]">
                            {m.courtName || <span className="text-[#9CA3AF]">—</span>}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap font-mono tabular-nums text-[#374151]">
                            {m.scheduledDate && m.scheduledTime ? (
                              `${m.scheduledDate} ${m.scheduledTime}`
                            ) : (
                              <span className="text-[#9CA3AF] font-sans">—</span>
                            )}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap text-[#4B5563]">
                            {m.umpireName || <span className="text-[#9CA3AF]">—</span>}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <StatusText tone={st.tone} label={st[isId ? 'id' : 'en']} />
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => openScheduleEditor(m)}
                              >
                                <Edit3 className="w-3 h-3" aria-hidden="true" />
                                <span>{isId ? 'Atur' : 'Assign'}</span>
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setScoresheetMatch(m)}
                                aria-label={`Cetak skorsheet ${m.categoryCode} M${m.matchNumber ?? m.matchOrder}`}
                              >
                                <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Surface>
        </>
      ) : (
        /* Courts Management Tab */
        <Surface>
          <SectionHeader
            title={isId ? 'Daftar Lapangan Turnamen' : 'Tournament Courts'}
            subtitle={
              isId
                ? 'Kelola jumlah lapangan, jam operasional, dan status pemeliharaan.'
                : 'Configure courts, operating hours, and maintenance status.'
            }
            action={
              <Button variant="primary" size="sm" onClick={openNewCourtModal}>
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isId ? 'Tambah Lapangan' : 'Add Court'}</span>
              </Button>
            }
          />
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-[11px] font-semibold text-[#6B7280]">
                  <th className="py-2.5 px-5">#</th>
                  <th className="py-2.5 px-4">{isId ? 'Nama Lapangan' : 'Court Name'}</th>
                  <th className="py-2.5 px-4">{isId ? 'Jam Operasional' : 'Operating Hours'}</th>
                  <th className="py-2.5 px-4">{isId ? 'Status' : 'Status'}</th>
                  <th className="py-2.5 px-4">{isId ? 'Catatan' : 'Notes'}</th>
                  <th className="py-2.5 px-5 text-right">{isId ? 'Aksi' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F4F6]">
                {courts.map((c) => (
                  <tr key={c.id} className="hover:bg-[#F9FAFB]">
                    <td className="py-3 px-5 font-mono font-semibold text-[#15803D]">
                      #{c.courtNumber}
                    </td>
                    <td className="py-3 px-4 font-medium text-[#111827]">
                      {c.name}{' '}
                      {!c.isEnabled && (
                        <span className="text-[11px] text-[#9CA3AF]">
                          ({isId ? 'Nonaktif' : 'Disabled'})
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-[#374151]">
                      {c.openTime} – {c.closeTime}
                    </td>
                    <td className="py-3 px-4">
                      <StatusText
                        tone={
                          c.status === 'available'
                            ? 'success'
                            : c.status === 'occupied'
                              ? 'info'
                              : 'warning'
                        }
                        label={
                          c.status === 'available'
                            ? isId
                              ? 'Tersedia'
                              : 'Available'
                            : c.status === 'occupied'
                              ? isId
                                ? 'Digunakan'
                                : 'Occupied'
                              : isId
                                ? 'Pemeliharaan'
                                : 'Maintenance'
                        }
                      />
                    </td>
                    <td className="py-3 px-4 text-[#6B7280]">{c.notes || '—'}</td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <Button variant="secondary" size="sm" onClick={() => openEditCourtModal(c)}>
                          {isId ? 'Edit' : 'Edit'}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setDeleteCourtTarget(c)}
                          aria-label={`Hapus ${c.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5 text-[#DC2626]" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Surface>
      )}

      {/* Manual Schedule Assignment Modal */}
      {editScheduleMatch && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={isId ? 'Atur Jadwal Pertandingan' : 'Assign Match Schedule'}
        >
          <div className="bg-white rounded-lg border border-[#E5E7EB] w-full max-w-lg overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 border-b border-[#E5E7EB] bg-[#F9FAFB] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#111827]">
                {isId ? 'Atur Jadwal & Petugas' : 'Assign Court, Time & Officials'} ·{' '}
                {editScheduleMatch.categoryCode} #{editScheduleMatch.matchNumber ?? editScheduleMatch.matchOrder}
              </h2>
              <button
                type="button"
                onClick={() => setEditScheduleMatch(null)}
                className="p-1 text-[#6B7280] hover:text-[#111827]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-xs text-[#374151] font-medium">
                {editScheduleMatch.participantAName || 'TBD'} vs{' '}
                {editScheduleMatch.participantBName || 'TBD'}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <SelectField
                  label={isId ? 'Lapangan' : 'Court'}
                  value={schedCourtId}
                  onChange={(e) => setSchedCourtId(e.target.value)}
                  options={[
                    { value: '', label: isId ? '-- Belum Ditentukan --' : '-- Unassigned --' },
                    ...courts.map((c) => ({ value: String(c.id), label: `${c.name} (${c.openTime}–${c.closeTime})` })),
                  ]}
                />
                <InputField
                  label={isId ? 'Estimasi Durasi (mnt)' : 'Est. Duration (min)'}
                  type="number"
                  min={10}
                  max={180}
                  value={schedDuration}
                  onChange={(e) => setSchedDuration(Math.max(10, Number(e.target.value) || 30))}
                />
                <InputField
                  label={isId ? 'Tanggal' : 'Date'}
                  type="date"
                  value={schedDate}
                  onChange={(e) => setSchedDate(e.target.value)}
                />
                <InputField
                  label={isId ? 'Jam Mulai' : 'Start Time'}
                  type="time"
                  value={schedTime}
                  onChange={(e) => setSchedTime(e.target.value)}
                />
                <InputField
                  label={isId ? 'Wasit (Umpire)' : 'Umpire'}
                  value={schedUmpire}
                  onChange={(e) => setSchedUmpire(e.target.value)}
                />
                <InputField
                  label="Service Judge"
                  value={schedServiceJudge}
                  onChange={(e) => setSchedServiceJudge(e.target.value)}
                />
              </div>
            </div>
            <div className="px-5 py-3 border-t border-[#E5E7EB] bg-[#F9FAFB] flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setEditScheduleMatch(null)}>
                {isId ? 'Batal' : 'Cancel'}
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => void handleSaveMatchSchedule()}
                disabled={busy === 'save-sched'}
              >
                {isId ? 'Simpan Jadwal' : 'Save Schedule'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Court Add / Edit Modal */}
      {courtModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={editingCourt ? 'Edit Lapangan' : 'Tambah Lapangan'}
        >
          <div className="bg-white rounded-lg border border-[#E5E7EB] w-full max-w-md overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 border-b border-[#E5E7EB] bg-[#F9FAFB] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#111827]">
                {editingCourt
                  ? isId
                    ? 'Edit Lapangan'
                    : 'Edit Court'
                  : isId
                    ? 'Tambah Lapangan Baru'
                    : 'Add New Court'}
              </h2>
              <button
                type="button"
                onClick={() => setCourtModalOpen(false)}
                className="p-1 text-[#6B7280] hover:text-[#111827]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5">
              <div className="grid grid-cols-3 gap-3">
                <InputField
                  label={isId ? 'Nomor' : 'No.'}
                  type="number"
                  min={1}
                  max={60}
                  value={courtNum}
                  onChange={(e) => setCourtNum(Math.max(1, Number(e.target.value) || 1))}
                />
                <div className="col-span-2">
                  <InputField
                    label={isId ? 'Nama Lapangan' : 'Court Name'}
                    value={courtName}
                    onChange={(e) => setCourtName(e.target.value)}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <InputField
                  label={isId ? 'Jam Buka' : 'Open Time'}
                  type="time"
                  value={courtOpenTime}
                  onChange={(e) => setCourtOpenTime(e.target.value)}
                />
                <InputField
                  label={isId ? 'Jam Tutup' : 'Close Time'}
                  type="time"
                  value={courtCloseTime}
                  onChange={(e) => setCourtCloseTime(e.target.value)}
                />
              </div>
              <SelectField
                label={isId ? 'Status Lapangan' : 'Court Status'}
                value={courtStatus}
                onChange={(e) => setCourtStatus(e.target.value as CourtStatus)}
                options={[
                  { value: 'available', label: isId ? 'Tersedia (Available)' : 'Available' },
                  { value: 'occupied', label: isId ? 'Digunakan (Occupied)' : 'Occupied' },
                  { value: 'maintenance', label: isId ? 'Pemeliharaan (Maintenance)' : 'Maintenance' },
                ]}
              />
              <InputField
                label={isId ? 'Catatan (opsional)' : 'Notes (optional)'}
                value={courtNotes}
                onChange={(e) => setCourtNotes(e.target.value)}
                placeholder={isId ? 'Contoh: Lapangan TV / Utama' : 'e.g., TV Court'}
              />
              <label className="inline-flex items-center gap-2 text-xs text-[#374151] cursor-pointer">
                <input
                  type="checkbox"
                  checked={courtEnabled}
                  onChange={(e) => setCourtEnabled(e.target.checked)}
                  className="h-4 w-4 rounded border-[#D1D5DB] text-[#15803D]"
                />
                <span>{isId ? 'Aktifkan untuk penjadwalan otomatis' : 'Enable for auto-scheduling'}</span>
              </label>
            </div>
            <div className="px-5 py-3 border-t border-[#E5E7EB] bg-[#F9FAFB] flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setCourtModalOpen(false)}>
                {isId ? 'Batal' : 'Cancel'}
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => void handleSaveCourt()}
                disabled={busy === 'save-court'}
              >
                {isId ? 'Simpan' : 'Save'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Official BWF Landscape Scoresheet Modal */}
      <OfficialScoresheetModal
        open={Boolean(scoresheetMatch)}
        match={scoresheetMatch}
        organizationName={settings.organizationName}
        language={settings.language}
        onClose={() => setScoresheetMatch(null)}
      />

      {/* Confirm Clear Schedule */}
      <ConfirmDialog
        open={confirmClearOpen}
        title={isId ? 'Bersihkan Jadwal Belum Dimulai?' : 'Clear Unstarted Schedule?'}
        description={
          isId
            ? 'Semua penugasan lapangan dan jam pada laga yang belum dimulai akan dikosongkan. Laga berjalan atau selesai tidak berubah.'
            : 'Clears court and time assignments for all unstarted matches. Running or completed matches are preserved.'
        }
        confirmLabel={isId ? 'Bersihkan Jadwal' : 'Clear Schedule'}
        cancelLabel={isId ? 'Batal' : 'Cancel'}
        danger
        onCancel={() => setConfirmClearOpen(false)}
        onConfirm={() => void handleClearSchedule()}
      />

      {/* Confirm Delete Court */}
      <ConfirmDialog
        open={Boolean(deleteCourtTarget)}
        title={isId ? 'Hapus Lapangan?' : 'Delete Court?'}
        description={
          deleteCourtTarget
            ? `${deleteCourtTarget.name} (#${deleteCourtTarget.courtNumber})`
            : ''
        }
        confirmLabel={isId ? 'Hapus' : 'Delete'}
        cancelLabel={isId ? 'Batal' : 'Cancel'}
        danger
        onCancel={() => setDeleteCourtTarget(null)}
        onConfirm={() => void handleDeleteCourt()}
      />
    </div>
  );
}
