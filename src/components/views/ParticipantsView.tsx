import React, { useMemo, useState } from 'react';
import {
  Building2,
  Download,
  Edit3,
  History,
  Plus,
  Printer,
  Search,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { aippApi } from '../../client/api';
import { downloadTextFile } from '../../client/download';
import type {
  AppSettings,
  CategoryRecord,
  ClubRecord,
  CreateEntryPayload,
  CsvImportSummary,
  EntryRecord,
  EntryType,
  GenderCode,
  NavSectionId,
  PaymentStatus,
  PlayerHistoryItem,
  PlayerRecord,
  RegistrationStatus,
  TeamRecord,
  TournamentRecord,
  UpdateEntryPayload,
  UpsertClubPayload,
  UpsertPlayerPayload,
  UpsertTeamPayload,
} from '../../shared/types';
import {
  Button,
  ConfirmDialog,
  InputField,
  SectionHeader,
  SelectField,
  StatusText,
  Surface,
} from '../ui/Primitives';

interface ParticipantsViewProps {
  tournaments: TournamentRecord[];
  activeTournamentId: number | null;
  onSelectTournament: (id: number) => void;
  categories: CategoryRecord[];
  entries: EntryRecord[];
  players: PlayerRecord[];
  clubs: ClubRecord[];
  teams: TeamRecord[];
  settings: AppSettings;
  onNavigate: (section: NavSectionId) => void;
  onRefreshAll: () => Promise<void>;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

type ParticipantTab = 'entries' | 'players' | 'clubs' | 'teams';

const REG_STATUS_LABELS: Record<
  RegistrationStatus,
  { id: string; en: string; tone: 'success' | 'warning' | 'danger' | 'info' | 'neutral' }
> = {
  pending: { id: 'Menunggu', en: 'Pending', tone: 'warning' },
  confirmed: { id: 'Terkonfirmasi', en: 'Confirmed', tone: 'success' },
  waitlisted: { id: 'Daftar Tunggu', en: 'Waitlisted', tone: 'info' },
  rejected: { id: 'Ditolak', en: 'Rejected', tone: 'danger' },
  withdrawn: { id: 'Mengundurkan Diri', en: 'Withdrawn', tone: 'neutral' },
};

const PAY_STATUS_LABELS: Record<PaymentStatus, { id: string; en: string }> = {
  unpaid: { id: 'Belum Bayar', en: 'Unpaid' },
  partial: { id: 'Sebagian', en: 'Partial' },
  paid: { id: 'Lunas', en: 'Paid' },
  waived: { id: 'Bebas Biaya', en: 'Waived' },
};

function defaultEntryTypeForCategory(cat: CategoryRecord | undefined): EntryType {
  if (!cat) return 'singles';
  if (['MD', 'WD', 'XD'].includes(cat.eventType)) return 'doubles';
  if (['MT', 'WT', 'XT'].includes(cat.eventType)) return 'team';
  return 'singles';
}

export function ParticipantsView({
  tournaments,
  activeTournamentId,
  onSelectTournament,
  categories,
  entries,
  players,
  clubs,
  teams,
  settings,
  onNavigate,
  onRefreshAll,
  onNotify,
}: ParticipantsViewProps) {
  const isId = settings.language === 'id';
  const [tab, setTab] = useState<ParticipantTab>('entries');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [clubFilter, setClubFilter] = useState<string>('all');

  const activeTournament = useMemo(
    () => tournaments.find((t) => t.id === activeTournamentId) ?? tournaments[0] ?? null,
    [tournaments, activeTournamentId]
  );

  // Entry Modal
  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<EntryRecord | null>(null);
  const [entryForm, setEntryForm] = useState<CreateEntryPayload>({
    tournamentId: activeTournament?.id ?? 0,
    categoryId: categories[0]?.id ?? 0,
    entryType: defaultEntryTypeForCategory(categories[0]),
    displayName: '',
    playerAId: null,
    playerBId: null,
    teamId: null,
    seedNumber: null,
    registrationStatus: 'confirmed',
    paymentStatus: 'unpaid',
    notes: '',
  });
  const [entryError, setEntryError] = useState<string | null>(null);
  const [entryBusy, setEntryBusy] = useState(false);
  const [deleteEntryTarget, setDeleteEntryTarget] = useState<EntryRecord | null>(null);

  // Player Modal
  const [playerModalOpen, setPlayerModalOpen] = useState(false);
  const [editingPlayer, setEditingPlayer] = useState<PlayerRecord | null>(null);
  const [playerForm, setPlayerForm] = useState<UpsertPlayerPayload>({
    playerCode: '',
    fullName: '',
    gender: 'M',
    dateOfBirth: null,
    clubId: null,
    teamName: '',
    city: '',
    country: 'Indonesia',
    phone: '',
    email: '',
    membershipNumber: '',
    status: 'confirmed',
  });
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [playerBusy, setPlayerBusy] = useState(false);
  const [deletePlayerTarget, setDeletePlayerTarget] = useState<PlayerRecord | null>(null);

  // Player History Modal
  const [historyPlayer, setHistoryPlayer] = useState<PlayerRecord | null>(null);
  const [historyItems, setHistoryItems] = useState<PlayerHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  // CSV Import Modal
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [csvText, setCsvText] = useState(
    'full_name,gender,date_of_birth,club,city,phone,email\n'
  );
  const [csvSummary, setCsvSummary] = useState<CsvImportSummary | null>(null);
  const [csvBusy, setCsvBusy] = useState(false);
  const [csvError, setCsvError] = useState<string | null>(null);

  // Club Modal
  const [clubModalOpen, setClubModalOpen] = useState(false);
  const [editingClub, setEditingClub] = useState<ClubRecord | null>(null);
  const [clubForm, setClubForm] = useState<UpsertClubPayload>({
    name: '',
    shortCode: '',
    city: '',
    country: 'Indonesia',
    contactPerson: '',
    phone: '',
    email: '',
  });
  const [clubError, setClubError] = useState<string | null>(null);
  const [clubBusy, setClubBusy] = useState(false);
  const [deleteClubTarget, setDeleteClubTarget] = useState<ClubRecord | null>(null);

  // Team Modal
  const [teamModalOpen, setTeamModalOpen] = useState(false);
  const [editingTeam, setEditingTeam] = useState<TeamRecord | null>(null);
  const [teamForm, setTeamForm] = useState<UpsertTeamPayload>({
    tournamentId: activeTournament?.id ?? 0,
    clubId: null,
    name: '',
    managerName: '',
    contactPhone: '',
    status: 'confirmed',
    notes: '',
    playerIds: [],
  });
  const [teamError, setTeamError] = useState<string | null>(null);
  const [teamBusy, setTeamBusy] = useState(false);
  const [deleteTeamTarget, setDeleteTeamTarget] = useState<TeamRecord | null>(null);

  // Filtered Lists
  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((e) => {
      if (categoryFilter !== 'all' && String(e.categoryId) !== categoryFilter) return false;
      if (statusFilter !== 'all' && e.registrationStatus !== statusFilter) return false;
      if (clubFilter !== 'all' && !e.clubNameSnapshot.toLowerCase().includes(clubFilter.toLowerCase())) {
        return false;
      }
      if (!q) return true;
      return (
        e.displayName.toLowerCase().includes(q) ||
        e.clubNameSnapshot.toLowerCase().includes(q) ||
        e.categoryCode.toLowerCase().includes(q)
      );
    });
  }, [entries, search, categoryFilter, statusFilter, clubFilter]);

  const filteredPlayers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return players.filter((p) => {
      if (clubFilter !== 'all' && (p.clubName ?? '') !== clubFilter) return false;
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.fullName.toLowerCase().includes(q) ||
        p.playerCode.toLowerCase().includes(q) ||
        (p.clubName ?? '').toLowerCase().includes(q) ||
        p.city.toLowerCase().includes(q)
      );
    });
  }, [players, search, clubFilter, statusFilter]);

  const filteredClubs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clubs.filter((c) => {
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.shortCode.toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q)
      );
    });
  }, [clubs, search]);

  // --- Handlers: Entries ---
  const openCreateEntry = () => {
    const defaultCat =
      categories.find((c) => String(c.id) === categoryFilter) ?? categories[0];
    setEditingEntry(null);
    setEntryForm({
      tournamentId: activeTournament?.id ?? 0,
      categoryId: defaultCat?.id ?? 0,
      entryType: defaultEntryTypeForCategory(defaultCat),
      displayName: '',
      playerAId: players[0]?.id ?? null,
      playerBId: players[1]?.id ?? null,
      teamId: teams[0]?.id ?? null,
      seedNumber: null,
      registrationStatus: 'confirmed',
      paymentStatus: 'unpaid',
      notes: '',
    });
    setEntryError(null);
    setEntryModalOpen(true);
  };

  const openEditEntry = (entry: EntryRecord) => {
    setEditingEntry(entry);
    setEntryForm({
      tournamentId: entry.tournamentId,
      categoryId: entry.categoryId,
      entryType: entry.entryType,
      displayName: entry.displayName,
      playerAId: entry.playerAId,
      playerBId: entry.playerBId,
      teamId: entry.teamId,
      seedNumber: entry.seedNumber,
      registrationStatus: entry.registrationStatus,
      paymentStatus: entry.paymentStatus,
      notes: entry.notes,
    });
    setEntryError(null);
    setEntryModalOpen(true);
  };

  const handleEntrySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTournament) return;
    setEntryBusy(true);
    setEntryError(null);
    try {
      if (editingEntry) {
        const updatePayload: UpdateEntryPayload = {
          displayName: entryForm.displayName || undefined,
          seedNumber: entryForm.seedNumber,
          registrationStatus: entryForm.registrationStatus,
          paymentStatus: entryForm.paymentStatus,
          notes: entryForm.notes,
        };
        await aippApi.updateEntry(editingEntry.id, updatePayload);
        onNotify('success', isId ? 'Pendaftaran berhasil diperbarui.' : 'Registration updated.');
      } else {
        await aippApi.createEntry({
          ...entryForm,
          tournamentId: activeTournament.id,
          playerAId: entryForm.entryType === 'team' ? null : entryForm.playerAId,
          playerBId: entryForm.entryType === 'doubles' ? entryForm.playerBId : null,
          teamId: entryForm.entryType === 'team' ? entryForm.teamId : null,
        });
        onNotify('success', isId ? 'Peserta berhasil didaftarkan.' : 'Participant registered.');
      }
      await onRefreshAll();
      setEntryModalOpen(false);
    } catch (err) {
      setEntryError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setEntryBusy(false);
    }
  };

  const handleDeleteEntry = async () => {
    if (!deleteEntryTarget) return;
    setEntryBusy(true);
    try {
      await aippApi.deleteEntry(deleteEntryTarget.id);
      await onRefreshAll();
      setDeleteEntryTarget(null);
      onNotify('success', isId ? 'Pendaftaran dihapus.' : 'Registration removed.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Delete failed');
      setDeleteEntryTarget(null);
    } finally {
      setEntryBusy(false);
    }
  };

  const handleExportEntriesCsv = async () => {
    if (!activeTournament) return;
    try {
      const catId = categoryFilter !== 'all' ? Number(categoryFilter) : undefined;
      const { csvText: content } = await aippApi.exportEntriesCsv(activeTournament.id, catId);
      downloadTextFile(`aipp-entries-${activeTournament.id}.csv`, content);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Export failed');
    }
  };

  // --- Handlers: Players ---
  const openCreatePlayer = () => {
    setEditingPlayer(null);
    setPlayerForm({
      playerCode: '',
      fullName: '',
      gender: 'M',
      dateOfBirth: null,
      clubId: clubs[0]?.id ?? null,
      teamName: '',
      city: '',
      country: 'Indonesia',
      phone: '',
      email: '',
      membershipNumber: '',
      status: 'confirmed',
    });
    setPlayerError(null);
    setPlayerModalOpen(true);
  };

  const openEditPlayer = (p: PlayerRecord) => {
    setEditingPlayer(p);
    setPlayerForm({
      playerCode: p.playerCode,
      fullName: p.fullName,
      gender: p.gender,
      dateOfBirth: p.dateOfBirth,
      clubId: p.clubId,
      teamName: p.teamName,
      city: p.city,
      country: p.country,
      phone: p.phone,
      email: p.email,
      membershipNumber: p.membershipNumber,
      status: p.status,
    });
    setPlayerError(null);
    setPlayerModalOpen(true);
  };

  const handlePlayerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPlayerBusy(true);
    setPlayerError(null);
    try {
      if (editingPlayer) {
        await aippApi.updatePlayer(editingPlayer.id, playerForm);
        onNotify('success', isId ? 'Profil pemain diperbarui.' : 'Player profile updated.');
      } else {
        await aippApi.createPlayer(playerForm);
        onNotify('success', isId ? 'Pemain baru ditambahkan ke database.' : 'Player added to database.');
      }
      await onRefreshAll();
      setPlayerModalOpen(false);
    } catch (err) {
      setPlayerError(err instanceof Error ? err.message : 'Failed to save player');
    } finally {
      setPlayerBusy(false);
    }
  };

  const handleDeletePlayer = async () => {
    if (!deletePlayerTarget) return;
    setPlayerBusy(true);
    try {
      await aippApi.deletePlayer(deletePlayerTarget.id);
      await onRefreshAll();
      setDeletePlayerTarget(null);
      onNotify('success', isId ? 'Pemain dihapus.' : 'Player removed.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Delete failed');
      setDeletePlayerTarget(null);
    } finally {
      setPlayerBusy(false);
    }
  };

  const openPlayerHistory = async (player: PlayerRecord) => {
    setHistoryPlayer(player);
    setHistoryLoading(true);
    try {
      const items = await aippApi.getPlayerHistory(player.id);
      setHistoryItems(items);
    } catch {
      setHistoryItems([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  const handleCsvImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setCsvBusy(true);
    setCsvError(null);
    try {
      const result = await aippApi.importPlayersCsv(csvText);
      setCsvSummary(result);
      await onRefreshAll();
    } catch (err) {
      setCsvError(err instanceof Error ? err.message : 'CSV import failed');
    } finally {
      setCsvBusy(false);
    }
  };

  const handleExportPlayersCsv = async () => {
    try {
      const { csvText: content } = await aippApi.exportPlayersCsv();
      downloadTextFile('aipp-players-directory.csv', content);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Export failed');
    }
  };

  // --- Handlers: Clubs ---
  const openCreateClub = () => {
    setEditingClub(null);
    setClubForm({
      name: '',
      shortCode: '',
      city: '',
      country: 'Indonesia',
      contactPerson: '',
      phone: '',
      email: '',
    });
    setClubError(null);
    setClubModalOpen(true);
  };

  const openEditClub = (c: ClubRecord) => {
    setEditingClub(c);
    setClubForm({
      name: c.name,
      shortCode: c.shortCode,
      city: c.city,
      country: c.country,
      contactPerson: c.contactPerson,
      phone: c.phone,
      email: c.email,
    });
    setClubError(null);
    setClubModalOpen(true);
  };

  const handleClubSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setClubBusy(true);
    setClubError(null);
    try {
      if (editingClub) {
        await aippApi.updateClub(editingClub.id, clubForm);
        onNotify('success', isId ? 'Data klub diperbarui.' : 'Club updated.');
      } else {
        await aippApi.createClub(clubForm);
        onNotify('success', isId ? 'Klub baru berhasil ditambahkan.' : 'Club created.');
      }
      await onRefreshAll();
      setClubModalOpen(false);
    } catch (err) {
      setClubError(err instanceof Error ? err.message : 'Failed to save club');
    } finally {
      setClubBusy(false);
    }
  };

  const handleDeleteClub = async () => {
    if (!deleteClubTarget) return;
    setClubBusy(true);
    try {
      await aippApi.deleteClub(deleteClubTarget.id);
      await onRefreshAll();
      setDeleteClubTarget(null);
      onNotify('success', isId ? 'Klub dihapus.' : 'Club removed.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Delete failed');
      setDeleteClubTarget(null);
    } finally {
      setClubBusy(false);
    }
  };

  // --- Handlers: Teams ---
  const openCreateTeam = () => {
    setEditingTeam(null);
    setTeamForm({
      tournamentId: activeTournament?.id ?? 0,
      clubId: clubs[0]?.id ?? null,
      name: '',
      managerName: '',
      contactPhone: '',
      status: 'confirmed',
      notes: '',
      playerIds: [],
    });
    setTeamError(null);
    setTeamModalOpen(true);
  };

  const openEditTeam = (team: TeamRecord) => {
    setEditingTeam(team);
    setTeamForm({
      tournamentId: team.tournamentId,
      clubId: team.clubId,
      name: team.name,
      managerName: team.managerName,
      contactPhone: team.contactPhone,
      status: team.status,
      notes: team.notes,
      playerIds: team.roster.map((r) => r.playerId),
    });
    setTeamError(null);
    setTeamModalOpen(true);
  };

  const handleTeamSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTournament) return;
    setTeamBusy(true);
    setTeamError(null);
    try {
      if (editingTeam) {
        await aippApi.updateTeam(editingTeam.id, { ...teamForm, tournamentId: activeTournament.id });
        onNotify('success', isId ? 'Data tim diperbarui.' : 'Team updated.');
      } else {
        await aippApi.createTeam({ ...teamForm, tournamentId: activeTournament.id });
        onNotify('success', isId ? 'Tim berhasil didaftarkan.' : 'Team registered.');
      }
      await onRefreshAll();
      setTeamModalOpen(false);
    } catch (err) {
      setTeamError(err instanceof Error ? err.message : 'Failed to save team');
    } finally {
      setTeamBusy(false);
    }
  };

  const handleDeleteTeam = async () => {
    if (!deleteTeamTarget) return;
    setTeamBusy(true);
    try {
      await aippApi.deleteTeam(deleteTeamTarget.id);
      await onRefreshAll();
      setDeleteTeamTarget(null);
      onNotify('success', isId ? 'Tim dihapus.' : 'Team removed.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Delete failed');
      setDeleteTeamTarget(null);
    } finally {
      setTeamBusy(false);
    }
  };

  const toggleRosterPlayer = (playerId: number) => {
    setTeamForm((prev) => ({
      ...prev,
      playerIds: prev.playerIds.includes(playerId)
        ? prev.playerIds.filter((id) => id !== playerId)
        : [...prev.playerIds, playerId],
    }));
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#111827] tracking-[-0.02em]">
            {isId ? 'Peserta, Pemain & Klub' : 'Participants, Players & Clubs'}
          </h1>
          <p className="text-sm text-[#6B7280] mt-1">
            {isId
              ? 'Database pemain dan klub lintas turnamen beserta pendaftaran tunggal, ganda, dan beregu tervalidasi.'
              : 'Reusable player and club database with eligibility-validated singles, doubles, and team registrations.'}
          </p>
        </div>

        {tournaments.length > 0 && (
          <select
            aria-label={isId ? 'Pilih Turnamen Aktif' : 'Select Active Tournament'}
            value={activeTournament?.id ?? ''}
            onChange={(e) => onSelectTournament(Number(e.target.value))}
            className="px-3 py-1.5 text-xs font-medium bg-white border border-[#D1D5DB] rounded-md text-[#111827]"
          >
            {tournaments.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Tab Navigation */}
      <div
        role="tablist"
        aria-label={isId ? 'Submenu Peserta' : 'Participant sections'}
        className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#F3F4F6] border border-[#E5E7EB] rounded-lg"
      >
        {(
          [
            ['entries', `${isId ? 'Pendaftaran Peserta' : 'Entries'} (${entries.length})`],
            ['players', `${isId ? 'Database Pemain' : 'Players'} (${players.length})`],
            ['clubs', `${isId ? 'Database Klub' : 'Clubs'} (${clubs.length})`],
            ['teams', `${isId ? 'Tim & Beregu' : 'Teams'} (${teams.length})`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            role="tab"
            type="button"
            aria-selected={tab === id}
            onClick={() => {
              setTab(id);
              setSearch('');
            }}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === id ? 'bg-white text-[#111827] shadow-xs' : 'text-[#4B5563] hover:text-[#111827]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: TOURNAMENT ENTRIES */}
      {tab === 'entries' && (
        <Surface>
          <SectionHeader
            title={
              activeTournament
                ? `${isId ? 'Daftar Peserta' : 'Registrations'} — ${activeTournament.name}`
                : isId
                  ? 'Daftar Peserta Turnamen'
                  : 'Tournament Registrations'
            }
            subtitle={
              isId
                ? 'Validasi otomatis gender, usia, duplikat, kapasitas kuota, dan keunikan unggulan (seed).'
                : 'Automatic validation for gender, age, duplicate entries, quota limits, and seed uniqueness.'
            }
            action={
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="secondary" size="sm" onClick={handleExportEntriesCsv} disabled={!activeTournament}>
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>CSV</span>
                </Button>
                <Button variant="secondary" size="sm" onClick={() => window.print()} disabled={entries.length === 0}>
                  <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isId ? 'Cetak' : 'Print'}</span>
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={openCreateEntry}
                  disabled={!activeTournament || categories.length === 0}
                >
                  <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isId ? 'Daftarkan Peserta' : 'Register Entry'}</span>
                </Button>
              </div>
            }
          />

          {/* Filters */}
          <div className="flex flex-wrap items-center gap-3 px-5 py-3 border-b border-[#E5E7EB] bg-[#F9FAFB]/60">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="w-3.5 h-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={isId ? 'Cari peserta atau klub...' : 'Search participant or club...'}
                aria-label={isId ? 'Cari entri peserta' : 'Search entries'}
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-[#D1D5DB] rounded-md"
              />
            </div>

            <select
              aria-label={isId ? 'Filter Kategori' : 'Filter by category'}
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-white border border-[#D1D5DB] rounded-md"
            >
              <option value="all">{isId ? 'Semua Kategori' : 'All Categories'}</option>
              {categories.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.code} — {c.name}
                </option>
              ))}
            </select>

            <select
              aria-label={isId ? 'Filter Status' : 'Filter by status'}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-white border border-[#D1D5DB] rounded-md"
            >
              <option value="all">{isId ? 'Semua Status' : 'All Statuses'}</option>
              {(Object.keys(REG_STATUS_LABELS) as RegistrationStatus[]).map((s) => (
                <option key={s} value={s}>
                  {REG_STATUS_LABELS[s][isId ? 'id' : 'en']}
                </option>
              ))}
            </select>
          </div>

          {!activeTournament || categories.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <Users className="w-7 h-7 text-[#9CA3AF] mx-auto" aria-hidden="true" />
              <p className="text-sm font-medium text-[#111827]">
                {!activeTournament
                  ? isId
                    ? 'Buat turnamen terlebih dahulu'
                    : 'Create a tournament first'
                  : isId
                    ? 'Tambahkan kategori pertandingan sebelum mendaftarkan peserta'
                    : 'Add competition categories before registering participants'}
              </p>
              <Button
                variant="primary"
                size="sm"
                onClick={() => onNavigate(!activeTournament ? 'tournaments' : 'categories')}
              >
                {!activeTournament
                  ? isId
                    ? 'Buka Turnamen'
                    : 'Open Tournaments'
                  : isId
                    ? 'Konfigurasi Kategori'
                    : 'Configure Categories'}
              </Button>
            </div>
          ) : filteredEntries.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-sm font-medium text-[#111827]">
                {isId ? 'Belum ada peserta terdaftar' : 'No registrations found'}
              </p>
              <p className="text-xs text-[#6B7280]">
                {isId
                  ? 'Tambahkan pemain di tab Database Pemain terlebih dahulu, lalu daftarkan ke kategori turnamen.'
                  : 'Add players in the Players tab first, then register singles, doubles, or teams into categories.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-[11px] font-semibold text-[#6B7280]">
                    <th className="py-2.5 px-5">{isId ? 'Kategori' : 'Category'}</th>
                    <th className="py-2.5 px-4">{isId ? 'Peserta / Pasangan (Snapshot)' : 'Participant / Pair (Snapshot)'}</th>
                    <th className="py-2.5 px-4">{isId ? 'Klub' : 'Club'}</th>
                    <th className="py-2.5 px-4 text-right">Seed</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4">{isId ? 'Pembayaran' : 'Payment'}</th>
                    <th className="py-2.5 px-5 text-right">{isId ? 'Aksi' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3F4F6]">
                  {filteredEntries.map((entry) => {
                    const st = REG_STATUS_LABELS[entry.registrationStatus];
                    return (
                      <tr key={entry.id} className="hover:bg-[#F9FAFB]">
                        <td className="py-3 px-5 font-mono font-semibold text-[#15803D]">
                          {entry.categoryCode}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-[#111827] text-sm">{entry.displayName}</p>
                          <p className="text-[#6B7280]">
                            {entry.entryType === 'singles'
                              ? isId
                                ? 'Tunggal'
                                : 'Singles'
                              : entry.entryType === 'doubles'
                                ? isId
                                  ? 'Ganda'
                                  : 'Doubles'
                                : isId
                                  ? 'Beregu'
                                  : 'Team'}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-[#374151]">{entry.clubNameSnapshot || '—'}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#111827]">
                          {entry.seedNumber ? `#${entry.seedNumber}` : '—'}
                        </td>
                        <td className="py-3 px-4">
                          <StatusText tone={st.tone} label={st[isId ? 'id' : 'en']} />
                        </td>
                        <td className="py-3 px-4 text-[#4B5563]">
                          {PAY_STATUS_LABELS[entry.paymentStatus][isId ? 'id' : 'en']}
                        </td>
                        <td className="py-3 px-5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`Edit ${entry.displayName}`}
                              onClick={() => openEditEntry(entry)}
                            >
                              <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`Delete ${entry.displayName}`}
                              disabled={entry.categoryDrawPublished}
                              onClick={() => setDeleteEntryTarget(entry)}
                            >
                              <Trash2 className="w-3.5 h-3.5 text-[#B91C1C]" aria-hidden="true" />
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
      )}

      {/* TAB 2: GLOBAL PLAYER DATABASE */}
      {tab === 'players' && (
        <Surface>
          <SectionHeader
            title={isId ? 'Database Pemain Lintas Turnamen' : 'Global Player Database'}
            subtitle={
              isId
                ? 'Profil pemain dapat digunakan ulang di berbagai turnamen tanpa mengubah snapshot historis turnamen sebelumnya.'
                : 'Reusable player profiles across tournaments while preserving historical tournament registration snapshots.'
            }
            action={
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="secondary" size="sm" onClick={() => { setCsvSummary(null); setCsvError(null); setCsvModalOpen(true); }}>
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isId ? 'Impor CSV' : 'Import CSV'}</span>
                </Button>
                <Button variant="secondary" size="sm" onClick={handleExportPlayersCsv} disabled={players.length === 0}>
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isId ? 'Ekspor CSV' : 'Export CSV'}</span>
                </Button>
                <Button variant="primary" size="sm" onClick={openCreatePlayer}>
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isId ? 'Tambah Pemain' : 'Add Player'}</span>
                </Button>
              </div>
            }
          />

          <div className="flex flex-wrap items-center gap-3 px-5 py-3 border-b border-[#E5E7EB] bg-[#F9FAFB]/60">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="w-3.5 h-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={isId ? 'Cari nama, ID, klub, atau kota...' : 'Search name, ID, club, or city...'}
                aria-label={isId ? 'Cari pemain' : 'Search players'}
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-[#D1D5DB] rounded-md"
              />
            </div>

            <select
              aria-label={isId ? 'Filter Klub' : 'Filter by club'}
              value={clubFilter}
              onChange={(e) => setClubFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-white border border-[#D1D5DB] rounded-md"
            >
              <option value="all">{isId ? 'Semua Klub' : 'All Clubs'}</option>
              {clubs.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {filteredPlayers.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Users className="w-7 h-7 text-[#9CA3AF] mx-auto" aria-hidden="true" />
              <p className="text-sm font-medium text-[#111827]">
                {isId ? 'Belum ada data pemain' : 'No players found'}
              </p>
              <p className="text-xs text-[#6B7280]">
                {isId
                  ? 'Tambahkan pemain secara manual atau impor daftar pemain dari file CSV.'
                  : 'Add players manually or import player lists from CSV.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-[11px] font-semibold text-[#6B7280]">
                    <th className="py-2.5 px-5">ID</th>
                    <th className="py-2.5 px-4">{isId ? 'Nama Lengkap' : 'Full Name'}</th>
                    <th className="py-2.5 px-4">{isId ? 'Gender / Lahir' : 'Gender / DOB'}</th>
                    <th className="py-2.5 px-4">{isId ? 'Klub & Kota' : 'Club & City'}</th>
                    <th className="py-2.5 px-4 text-right">{isId ? 'Turnamen' : 'Entries'}</th>
                    <th className="py-2.5 px-5 text-right">{isId ? 'Aksi' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3F4F6]">
                  {filteredPlayers.map((p) => (
                    <tr key={p.id} className="hover:bg-[#F9FAFB]">
                      <td className="py-3 px-5 font-mono text-[#6B7280]">{p.playerCode}</td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-[#111827] text-sm">{p.fullName}</p>
                        {p.membershipNumber && (
                          <p className="text-[#6B7280] font-mono text-[11px]">
                            No. {p.membershipNumber}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-[#374151]">
                        {p.gender === 'M' ? (isId ? 'Putra (M)' : 'Male (M)') : isId ? 'Putri (F)' : 'Female (F)'}
                        {' · '}
                        {p.dateOfBirth || '—'}
                      </td>
                      <td className="py-3 px-4 text-[#374151]">
                        {p.clubName || '—'}
                        {p.city ? ` · ${p.city}` : ''}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-[#111827]">
                        {p.entryCount}
                      </td>
                      <td className="py-3 px-5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`${isId ? 'Riwayat' : 'History'} ${p.fullName}`}
                            onClick={() => void openPlayerHistory(p)}
                          >
                            <History className="w-3.5 h-3.5" aria-hidden="true" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Edit ${p.fullName}`}
                            onClick={() => openEditPlayer(p)}
                          >
                            <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Delete ${p.fullName}`}
                            onClick={() => setDeletePlayerTarget(p)}
                          >
                            <Trash2 className="w-3.5 h-3.5 text-[#B91C1C]" aria-hidden="true" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Surface>
      )}

      {/* TAB 3: CLUBS */}
      {tab === 'clubs' && (
        <Surface>
          <SectionHeader
            title={isId ? 'Database Klub Bulutangkis' : 'Badminton Club Directory'}
            subtitle={
              isId
                ? 'Daftar PB/klub peserta yang dapat dipakai ulang di seluruh turnamen.'
                : 'Reusable directory of participating clubs across tournaments.'
            }
            action={
              <Button variant="primary" size="sm" onClick={openCreateClub}>
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isId ? 'Tambah Klub' : 'Add Club'}</span>
              </Button>
            }
          />

          <div className="px-5 py-3 border-b border-[#E5E7EB] bg-[#F9FAFB]/60">
            <div className="relative max-w-xs">
              <Search className="w-3.5 h-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={isId ? 'Cari klub atau kota...' : 'Search club or city...'}
                aria-label={isId ? 'Cari klub' : 'Search clubs'}
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-[#D1D5DB] rounded-md"
              />
            </div>
          </div>

          {filteredClubs.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Building2 className="w-7 h-7 text-[#9CA3AF] mx-auto" aria-hidden="true" />
              <p className="text-sm font-medium text-[#111827]">
                {isId ? 'Belum ada klub tersimpan' : 'No clubs added yet'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-[11px] font-semibold text-[#6B7280]">
                    <th className="py-2.5 px-5">{isId ? 'Nama Klub' : 'Club Name'}</th>
                    <th className="py-2.5 px-4">{isId ? 'Kode' : 'Code'}</th>
                    <th className="py-2.5 px-4">{isId ? 'Kota & Negara' : 'City & Country'}</th>
                    <th className="py-2.5 px-4">{isId ? 'Kontak' : 'Contact'}</th>
                    <th className="py-2.5 px-4 text-right">{isId ? 'Pemain' : 'Players'}</th>
                    <th className="py-2.5 px-5 text-right">{isId ? 'Aksi' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3F4F6]">
                  {filteredClubs.map((c) => (
                    <tr key={c.id} className="hover:bg-[#F9FAFB]">
                      <td className="py-3 px-5 font-semibold text-[#111827] text-sm">{c.name}</td>
                      <td className="py-3 px-4 font-mono text-[#6B7280]">{c.shortCode || '—'}</td>
                      <td className="py-3 px-4 text-[#374151]">
                        {[c.city, c.country].filter(Boolean).join(', ') || '—'}
                      </td>
                      <td className="py-3 px-4 text-[#4B5563]">
                        {[c.contactPerson, c.phone].filter(Boolean).join(' · ') || '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#111827]">
                        {c.playerCount}
                      </td>
                      <td className="py-3 px-5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button variant="ghost" size="sm" aria-label={`Edit ${c.name}`} onClick={() => openEditClub(c)}>
                            <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                          </Button>
                          <Button variant="ghost" size="sm" aria-label={`Delete ${c.name}`} onClick={() => setDeleteClubTarget(c)}>
                            <Trash2 className="w-3.5 h-3.5 text-[#B91C1C]" aria-hidden="true" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Surface>
      )}

      {/* TAB 4: TEAMS & ROSTERS */}
      {tab === 'teams' && (
        <Surface>
          <SectionHeader
            title={
              activeTournament
                ? `${isId ? 'Tim & Roster Beregu' : 'Teams & Rosters'} — ${activeTournament.name}`
                : isId
                  ? 'Tim & Roster Beregu'
                  : 'Teams & Rosters'
            }
            subtitle={
              isId
                ? 'Kelola tim untuk kategori Beregu Putra (MT), Beregu Putri (WT), dan Beregu Campuran (XT).'
                : 'Manage teams and player rosters for Men\'s Team, Women\'s Team, and Mixed Team categories.'
            }
            action={
              <Button variant="primary" size="sm" onClick={openCreateTeam} disabled={!activeTournament}>
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isId ? 'Buat Tim' : 'Create Team'}</span>
              </Button>
            }
          />
          {teams.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Users className="w-7 h-7 text-[#9CA3AF] mx-auto" aria-hidden="true" />
              <p className="text-sm font-medium text-[#111827]">
                {isId ? 'Belum ada tim beregu terdaftar pada turnamen ini' : 'No teams created for this tournament yet'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-[11px] font-semibold text-[#6B7280]">
                    <th className="py-2.5 px-5">{isId ? 'Nama Tim' : 'Team Name'}</th>
                    <th className="py-2.5 px-4">{isId ? 'Klub & Manajer' : 'Club & Manager'}</th>
                    <th className="py-2.5 px-4">{isId ? 'Anggota Roster' : 'Roster'}</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-5 text-right">{isId ? 'Aksi' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3F4F6]">
                  {teams.map((tm) => {
                    const st = REG_STATUS_LABELS[tm.status];
                    return (
                      <tr key={tm.id} className="hover:bg-[#F9FAFB]">
                        <td className="py-3 px-5 font-semibold text-[#111827] text-sm">{tm.name}</td>
                        <td className="py-3 px-4 text-[#374151]">
                          {tm.clubName || '—'} · {tm.managerName || '—'}
                        </td>
                        <td className="py-3 px-4 text-[#4B5563]">
                          <span className="font-mono tabular-nums font-medium text-[#111827]">
                            {tm.roster.length}
                          </span>{' '}
                          {tm.roster.length > 0
                            ? `(${tm.roster.map((r) => r.fullName).slice(0, 4).join(', ')}${tm.roster.length > 4 ? '…' : ''})`
                            : ''}
                        </td>
                        <td className="py-3 px-4">
                          <StatusText tone={st.tone} label={st[isId ? 'id' : 'en']} />
                        </td>
                        <td className="py-3 px-5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <Button variant="ghost" size="sm" aria-label={`Edit ${tm.name}`} onClick={() => openEditTeam(tm)}>
                              <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                            </Button>
                            <Button variant="ghost" size="sm" aria-label={`Delete ${tm.name}`} onClick={() => setDeleteTeamTarget(tm)}>
                              <Trash2 className="w-3.5 h-3.5 text-[#B91C1C]" aria-hidden="true" />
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
      )}

      {/* ==================== MODALS ==================== */}

      {/* Entry Registration Modal */}
      {entryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/45 p-4 overflow-y-auto" role="dialog" aria-modal="true" aria-labelledby="entry-modal-title">
          <form onSubmit={handleEntrySubmit} className="w-full max-w-lg bg-white border border-[#E5E7EB] rounded-lg shadow-xl overflow-hidden my-8">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#E5E7EB]">
              <h2 id="entry-modal-title" className="text-sm font-semibold text-[#111827]">
                {editingEntry
                  ? isId ? 'Edit Pendaftaran Peserta' : 'Edit Registration'
                  : isId ? 'Daftarkan Peserta ke Kategori' : 'Register Participant Entry'}
              </h2>
              <button type="button" onClick={() => setEntryModalOpen(false)} aria-label="Close" className="p-1 text-[#6B7280] hover:text-[#111827] rounded">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[72vh] overflow-y-auto">
              {entryError && (
                <div role="alert" className="px-3.5 py-2.5 text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-md">
                  {entryError}
                </div>
              )}

              {!editingEntry && (
                <>
                  <SelectField
                    label={isId ? 'Kategori Pertandingan' : 'Competition Category'}
                    value={entryForm.categoryId}
                    onChange={(e) => {
                      const catId = Number(e.target.value);
                      const cat = categories.find((c) => c.id === catId);
                      setEntryForm((prev) => ({
                        ...prev,
                        categoryId: catId,
                        entryType: defaultEntryTypeForCategory(cat),
                      }));
                    }}
                    options={categories.map((c) => ({
                      value: c.id,
                      label: `${c.code} — ${c.name} (${c.genderRestriction.toUpperCase()})`,
                    }))}
                  />

                  <SelectField
                    label={isId ? 'Jenis Entri' : 'Entry Type'}
                    value={entryForm.entryType}
                    onChange={(e) => setEntryForm({ ...entryForm, entryType: e.target.value as EntryType })}
                    options={[
                      { value: 'singles', label: isId ? 'Tunggal (Singles)' : 'Singles' },
                      { value: 'doubles', label: isId ? 'Ganda (Doubles)' : 'Doubles' },
                      { value: 'team', label: isId ? 'Beregu (Team)' : 'Team' },
                    ]}
                  />

                  {entryForm.entryType !== 'team' && (
                    <SelectField
                      label={entryForm.entryType === 'doubles' ? (isId ? 'Pemain A' : 'Player A') : isId ? 'Pilih Pemain' : 'Select Player'}
                      value={entryForm.playerAId ?? ''}
                      onChange={(e) => setEntryForm({ ...entryForm, playerAId: e.target.value ? Number(e.target.value) : null })}
                      options={[
                        { value: '', label: isId ? '-- Pilih Pemain --' : '-- Select Player --' },
                        ...players.map((p) => ({
                          value: p.id,
                          label: `${p.fullName} (${p.gender}${p.clubName ? ` · ${p.clubName}` : ''})`,
                        })),
                      ]}
                    />
                  )}

                  {entryForm.entryType === 'doubles' && (
                    <SelectField
                      label={isId ? 'Pemain B (Pasangan)' : 'Player B (Partner)'}
                      value={entryForm.playerBId ?? ''}
                      onChange={(e) => setEntryForm({ ...entryForm, playerBId: e.target.value ? Number(e.target.value) : null })}
                      options={[
                        { value: '', label: isId ? '-- Pilih Pemain B --' : '-- Select Player B --' },
                        ...players.map((p) => ({
                          value: p.id,
                          label: `${p.fullName} (${p.gender}${p.clubName ? ` · ${p.clubName}` : ''})`,
                        })),
                      ]}
                    />
                  )}

                  {entryForm.entryType === 'team' && (
                    <SelectField
                      label={isId ? 'Pilih Tim' : 'Select Team'}
                      value={entryForm.teamId ?? ''}
                      onChange={(e) => setEntryForm({ ...entryForm, teamId: e.target.value ? Number(e.target.value) : null })}
                      options={[
                        { value: '', label: isId ? '-- Pilih Tim --' : '-- Select Team --' },
                        ...teams.map((tm) => ({
                          value: tm.id,
                          label: `${tm.name} (${tm.roster.length} pemain)`,
                        })),
                      ]}
                    />
                  )}
                </>
              )}

              <InputField
                label={isId ? 'Nama Tampilan / Pasangan (Opsional)' : 'Display / Pair Name (Optional)'}
                value={entryForm.displayName ?? ''}
                onChange={(e) => setEntryForm({ ...entryForm, displayName: e.target.value })}
                placeholder={isId ? 'Otomatis dari nama pemain jika kosong' : 'Auto-generated from player names if empty'}
              />

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <InputField
                  label={isId ? 'Unggulan (Seed)' : 'Seed Number'}
                  type="number"
                  min={1}
                  max={64}
                  value={entryForm.seedNumber ?? ''}
                  onChange={(e) =>
                    setEntryForm({ ...entryForm, seedNumber: e.target.value === '' ? null : Number(e.target.value) })
                  }
                  placeholder="—"
                />
                <SelectField
                  label="Status"
                  value={entryForm.registrationStatus}
                  onChange={(e) =>
                    setEntryForm({ ...entryForm, registrationStatus: e.target.value as RegistrationStatus })
                  }
                  options={(Object.keys(REG_STATUS_LABELS) as RegistrationStatus[]).map((s) => ({
                    value: s,
                    label: REG_STATUS_LABELS[s][isId ? 'id' : 'en'],
                  }))}
                />
                <SelectField
                  label={isId ? 'Pembayaran' : 'Payment'}
                  value={entryForm.paymentStatus}
                  onChange={(e) => setEntryForm({ ...entryForm, paymentStatus: e.target.value as PaymentStatus })}
                  options={(Object.keys(PAY_STATUS_LABELS) as PaymentStatus[]).map((p) => ({
                    value: p,
                    label: PAY_STATUS_LABELS[p][isId ? 'id' : 'en'],
                  }))}
                />
              </div>

              <InputField
                label={isId ? 'Catatan' : 'Notes'}
                value={entryForm.notes}
                onChange={(e) => setEntryForm({ ...entryForm, notes: e.target.value })}
              />
            </div>

            <div className="flex items-center justify-end gap-2 px-5 py-3 bg-[#F9FAFB] border-t border-[#E5E7EB]">
              <Button variant="secondary" size="sm" onClick={() => setEntryModalOpen(false)} disabled={entryBusy}>
                {isId ? 'Batal' : 'Cancel'}
              </Button>
              <Button type="submit" variant="primary" size="sm" disabled={entryBusy}>
                {entryBusy
                  ? isId ? 'Menyimpan...' : 'Saving...'
                  : editingEntry
                    ? isId ? 'Simpan Perubahan' : 'Save Changes'
                    : isId ? 'Daftarkan Sekarang' : 'Register Entry'}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Player Modal */}
      {playerModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/45 p-4 overflow-y-auto" role="dialog" aria-modal="true" aria-labelledby="player-modal-title">
          <form onSubmit={handlePlayerSubmit} className="w-full max-w-xl bg-white border border-[#E5E7EB] rounded-lg shadow-xl overflow-hidden my-8">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#E5E7EB]">
              <h2 id="player-modal-title" className="text-sm font-semibold text-[#111827]">
                {editingPlayer ? (isId ? 'Edit Profil Pemain' : 'Edit Player Profile') : isId ? 'Tambah Pemain Baru' : 'Add New Player'}
              </h2>
              <button type="button" onClick={() => setPlayerModalOpen(false)} aria-label="Close" className="p-1 text-[#6B7280] hover:text-[#111827] rounded">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 max-h-[72vh] overflow-y-auto">
              {playerError && (
                <div role="alert" className="px-3.5 py-2.5 text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-md">
                  {playerError}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <InputField
                    label={isId ? 'Nama Lengkap Pemain' : 'Player Full Name'}
                    value={playerForm.fullName}
                    onChange={(e) => setPlayerForm({ ...playerForm, fullName: e.target.value })}
                    required
                  />
                </div>
                <SelectField
                  label={isId ? 'Jenis Kelamin' : 'Gender'}
                  value={playerForm.gender}
                  onChange={(e) => setPlayerForm({ ...playerForm, gender: e.target.value as GenderCode })}
                  options={[
                    { value: 'M', label: isId ? 'Putra (M)' : 'Male (M)' },
                    { value: 'F', label: isId ? 'Putri (F)' : 'Female (F)' },
                  ]}
                />
                <InputField
                  label={isId ? 'Tanggal Lahir' : 'Date of Birth'}
                  type="date"
                  value={playerForm.dateOfBirth ?? ''}
                  onChange={(e) => setPlayerForm({ ...playerForm, dateOfBirth: e.target.value || null })}
                />
                <SelectField
                  label={isId ? 'Klub / PB' : 'Club'}
                  value={playerForm.clubId ?? ''}
                  onChange={(e) => setPlayerForm({ ...playerForm, clubId: e.target.value ? Number(e.target.value) : null })}
                  options={[
                    { value: '', label: isId ? 'Independen / Tanpa Klub' : 'Independent / No Club' },
                    ...clubs.map((c) => ({ value: c.id, label: c.name })),
                  ]}
                />
                <InputField
                  label={isId ? 'Nomor Anggota / PBSI (Opsional)' : 'Membership Number (Optional)'}
                  value={playerForm.membershipNumber}
                  onChange={(e) => setPlayerForm({ ...playerForm, membershipNumber: e.target.value })}
                />
                <InputField
                  label={isId ? 'Kota' : 'City'}
                  value={playerForm.city}
                  onChange={(e) => setPlayerForm({ ...playerForm, city: e.target.value })}
                />
                <InputField
                  label={isId ? 'Negara' : 'Country'}
                  value={playerForm.country}
                  onChange={(e) => setPlayerForm({ ...playerForm, country: e.target.value })}
                />
                <InputField
                  label={isId ? 'Telepon' : 'Phone'}
                  value={playerForm.phone}
                  onChange={(e) => setPlayerForm({ ...playerForm, phone: e.target.value })}
                />
                <InputField
                  label="Email"
                  type="email"
                  value={playerForm.email}
                  onChange={(e) => setPlayerForm({ ...playerForm, email: e.target.value })}
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 px-5 py-3 bg-[#F9FAFB] border-t border-[#E5E7EB]">
              <Button variant="secondary" size="sm" onClick={() => setPlayerModalOpen(false)} disabled={playerBusy}>
                {isId ? 'Batal' : 'Cancel'}
              </Button>
              <Button type="submit" variant="primary" size="sm" disabled={playerBusy}>
                {playerBusy ? (isId ? 'Menyimpan...' : 'Saving...') : isId ? 'Simpan Pemain' : 'Save Player'}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Club Modal */}
      {clubModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/45 p-4" role="dialog" aria-modal="true" aria-labelledby="club-modal-title">
          <form onSubmit={handleClubSubmit} className="w-full max-w-lg bg-white border border-[#E5E7EB] rounded-lg shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#E5E7EB]">
              <h2 id="club-modal-title" className="text-sm font-semibold text-[#111827]">
                {editingClub ? (isId ? 'Edit Klub' : 'Edit Club') : isId ? 'Tambah Klub Baru' : 'Add New Club'}
              </h2>
              <button type="button" onClick={() => setClubModalOpen(false)} aria-label="Close" className="p-1 text-[#6B7280] hover:text-[#111827] rounded">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              {clubError && (
                <div role="alert" className="px-3.5 py-2.5 text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-md">
                  {clubError}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <InputField
                    label={isId ? 'Nama Klub / PB' : 'Club Name'}
                    value={clubForm.name}
                    onChange={(e) => setClubForm({ ...clubForm, name: e.target.value })}
                    placeholder="PB Djarum"
                    required
                  />
                </div>
                <InputField
                  label={isId ? 'Kode Singkat' : 'Short Code'}
                  value={clubForm.shortCode}
                  onChange={(e) => setClubForm({ ...clubForm, shortCode: e.target.value.toUpperCase() })}
                  placeholder="DJR"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <InputField label={isId ? 'Kota' : 'City'} value={clubForm.city} onChange={(e) => setClubForm({ ...clubForm, city: e.target.value })} />
                <InputField label={isId ? 'Negara' : 'Country'} value={clubForm.country} onChange={(e) => setClubForm({ ...clubForm, country: e.target.value })} />
                <InputField label={isId ? 'Narahubung' : 'Contact Person'} value={clubForm.contactPerson} onChange={(e) => setClubForm({ ...clubForm, contactPerson: e.target.value })} />
                <InputField label={isId ? 'Telepon' : 'Phone'} value={clubForm.phone} onChange={(e) => setClubForm({ ...clubForm, phone: e.target.value })} />
              </div>
              <InputField label="Email" type="email" value={clubForm.email} onChange={(e) => setClubForm({ ...clubForm, email: e.target.value })} />
            </div>
            <div className="flex items-center justify-end gap-2 px-5 py-3 bg-[#F9FAFB] border-t border-[#E5E7EB]">
              <Button variant="secondary" size="sm" onClick={() => setClubModalOpen(false)} disabled={clubBusy}>
                {isId ? 'Batal' : 'Cancel'}
              </Button>
              <Button type="submit" variant="primary" size="sm" disabled={clubBusy}>
                {clubBusy ? (isId ? 'Menyimpan...' : 'Saving...') : isId ? 'Simpan Klub' : 'Save Club'}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Team Modal */}
      {teamModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/45 p-4 overflow-y-auto" role="dialog" aria-modal="true" aria-labelledby="team-modal-title">
          <form onSubmit={handleTeamSubmit} className="w-full max-w-lg bg-white border border-[#E5E7EB] rounded-lg shadow-xl overflow-hidden my-8">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#E5E7EB]">
              <h2 id="team-modal-title" className="text-sm font-semibold text-[#111827]">
                {editingTeam ? (isId ? 'Edit Tim' : 'Edit Team') : isId ? 'Buat Tim Beregu' : 'Create Team'}
              </h2>
              <button type="button" onClick={() => setTeamModalOpen(false)} aria-label="Close" className="p-1 text-[#6B7280] hover:text-[#111827] rounded">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 max-h-[72vh] overflow-y-auto">
              {teamError && (
                <div role="alert" className="px-3.5 py-2.5 text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-md">
                  {teamError}
                </div>
              )}
              <InputField label={isId ? 'Nama Tim' : 'Team Name'} value={teamForm.name} onChange={(e) => setTeamForm({ ...teamForm, name: e.target.value })} required />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <SelectField
                  label={isId ? 'Klub Asal' : 'Club'}
                  value={teamForm.clubId ?? ''}
                  onChange={(e) => setTeamForm({ ...teamForm, clubId: e.target.value ? Number(e.target.value) : null })}
                  options={[
                    { value: '', label: isId ? 'Tanpa Klub' : 'No Club' },
                    ...clubs.map((c) => ({ value: c.id, label: c.name })),
                  ]}
                />
                <InputField label={isId ? 'Manajer Tim' : 'Team Manager'} value={teamForm.managerName} onChange={(e) => setTeamForm({ ...teamForm, managerName: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-[#374151]">
                  {isId ? `Pilih Pemain Roster (${teamForm.playerIds.length} dipilih)` : `Select Roster Players (${teamForm.playerIds.length} selected)`}
                </p>
                <div className="max-h-44 overflow-y-auto border border-[#E5E7EB] rounded-md divide-y divide-[#F3F4F6]">
                  {players.length === 0 ? (
                    <p className="p-3 text-xs text-[#6B7280]">
                      {isId ? 'Belum ada pemain di database.' : 'No players available yet.'}
                    </p>
                  ) : (
                    players.map((p) => (
                      <label key={p.id} className="flex items-center gap-2.5 px-3 py-2 text-xs hover:bg-[#F9FAFB] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={teamForm.playerIds.includes(p.id)}
                          onChange={() => toggleRosterPlayer(p.id)}
                          className="h-3.5 w-3.5 rounded border-[#D1D5DB] text-[#15803D]"
                        />
                        <span className="font-medium text-[#111827]">{p.fullName}</span>
                        <span className="text-[#6B7280] font-mono">({p.gender})</span>
                      </label>
                    ))
                  )}
                </div>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 px-5 py-3 bg-[#F9FAFB] border-t border-[#E5E7EB]">
              <Button variant="secondary" size="sm" onClick={() => setTeamModalOpen(false)} disabled={teamBusy}>
                {isId ? 'Batal' : 'Cancel'}
              </Button>
              <Button type="submit" variant="primary" size="sm" disabled={teamBusy}>
                {teamBusy ? (isId ? 'Menyimpan...' : 'Saving...') : isId ? 'Simpan Tim' : 'Save Team'}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* CSV Import Modal */}
      {csvModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/45 p-4" role="dialog" aria-modal="true" aria-labelledby="csv-modal-title">
          <form onSubmit={handleCsvImport} className="w-full max-w-xl bg-white border border-[#E5E7EB] rounded-lg shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#E5E7EB]">
              <h2 id="csv-modal-title" className="text-sm font-semibold text-[#111827]">
                {isId ? 'Impor Daftar Pemain dari CSV' : 'Import Players from CSV'}
              </h2>
              <button type="button" onClick={() => setCsvModalOpen(false)} aria-label="Close" className="p-1 text-[#6B7280] hover:text-[#111827] rounded">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              {csvError && (
                <div role="alert" className="px-3.5 py-2.5 text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-md">
                  {csvError}
                </div>
              )}
              {csvSummary && (
                <div className="px-3.5 py-3 text-xs bg-[#F0FDF4] border border-[#BBF7D0] text-[#14532D] rounded-md space-y-1">
                  <p className="font-semibold">
                    {isId
                      ? `Impor selesai: ${csvSummary.importedCount} masuk, ${csvSummary.skippedDuplicates} duplikat dilewati, ${csvSummary.errors.length} galat.`
                      : `Import finished: ${csvSummary.importedCount} imported, ${csvSummary.skippedDuplicates} duplicates skipped, ${csvSummary.errors.length} errors.`}
                  </p>
                  {csvSummary.errors.slice(0, 4).map((e) => (
                    <p key={e.rowNumber} className="text-[#991B1B]">
                      Row {e.rowNumber}: {e.message}
                    </p>
                  ))}
                </div>
              )}

              <div>
                <label htmlFor="csv-file-input" className="block text-xs font-medium text-[#374151] mb-1.5">
                  {isId ? 'Unggah File .csv atau Tempel Data CSV' : 'Upload .csv File or Paste CSV Data'}
                </label>
                <input
                  id="csv-file-input"
                  type="file"
                  accept=".csv,text/csv"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = () => setCsvText(String(reader.result ?? ''));
                    reader.readAsText(file);
                  }}
                  className="block w-full text-xs text-[#4B5563] mb-3"
                />
                <textarea
                  rows={7}
                  value={csvText}
                  onChange={(e) => setCsvText(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono bg-white border border-[#D1D5DB] rounded-md text-[#111827]"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 px-5 py-3 bg-[#F9FAFB] border-t border-[#E5E7EB]">
              <Button variant="secondary" size="sm" onClick={() => setCsvModalOpen(false)} disabled={csvBusy}>
                {isId ? 'Tutup' : 'Close'}
              </Button>
              <Button type="submit" variant="primary" size="sm" disabled={csvBusy}>
                {csvBusy ? (isId ? 'Mengimpor...' : 'Importing...') : isId ? 'Proses Impor' : 'Run Import'}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Player History Modal */}
      {historyPlayer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/45 p-4" role="dialog" aria-modal="true" aria-labelledby="history-modal-title">
          <div className="w-full max-w-xl bg-white border border-[#E5E7EB] rounded-lg shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#E5E7EB]">
              <div>
                <h2 id="history-modal-title" className="text-sm font-semibold text-[#111827]">
                  {historyPlayer.fullName} — {isId ? 'Riwayat Partisipasi' : 'Tournament History'}
                </h2>
                <p className="text-xs text-[#6B7280] font-mono">
                  {historyPlayer.playerCode} · {historyPlayer.clubName || 'Independen'}
                </p>
              </div>
              <button type="button" onClick={() => setHistoryPlayer(null)} aria-label="Close" className="p-1 text-[#6B7280] hover:text-[#111827] rounded">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 max-h-80 overflow-y-auto">
              {historyLoading ? (
                <p className="text-xs text-[#6B7280]">{isId ? 'Memuat riwayat...' : 'Loading history...'}</p>
              ) : historyItems.length === 0 ? (
                <p className="text-xs text-[#6B7280]">
                  {isId ? 'Pemain ini belum pernah terdaftar pada turnamen mana pun.' : 'This player has no tournament entries yet.'}
                </p>
              ) : (
                <ul className="divide-y divide-[#F3F4F6] text-xs">
                  {historyItems.map((h) => (
                    <li key={h.entryId} className="py-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#111827]">{h.tournamentName}</span>
                        <span className="font-mono text-[#6B7280]">{h.tournamentStartDate}</span>
                      </div>
                      <p className="text-[#4B5563] mt-0.5">
                        <span className="font-mono text-[#15803D]">{h.categoryCode}</span> · {h.displayNameSnapshot}
                        {h.clubNameSnapshot ? ` (${h.clubNameSnapshot})` : ''}
                        {h.seedNumber ? ` · Seed #${h.seedNumber}` : ''}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Confirm Delete Dialogs */}
      <ConfirmDialog
        open={deleteEntryTarget !== null}
        title={isId ? 'Hapus Pendaftaran?' : 'Remove Registration?'}
        description={`${deleteEntryTarget?.displayName ?? ''} (${deleteEntryTarget?.categoryCode ?? ''})`}
        confirmLabel={isId ? 'Hapus' : 'Remove'}
        cancelLabel={isId ? 'Batal' : 'Cancel'}
        danger
        busy={entryBusy}
        onConfirm={handleDeleteEntry}
        onCancel={() => setDeleteEntryTarget(null)}
      />
      <ConfirmDialog
        open={deletePlayerTarget !== null}
        title={isId ? 'Hapus Pemain?' : 'Delete Player?'}
        description={`${deletePlayerTarget?.fullName ?? ''} (${deletePlayerTarget?.playerCode ?? ''})`}
        confirmLabel={isId ? 'Hapus' : 'Delete'}
        cancelLabel={isId ? 'Batal' : 'Cancel'}
        danger
        busy={playerBusy}
        onConfirm={handleDeletePlayer}
        onCancel={() => setDeletePlayerTarget(null)}
      />
      <ConfirmDialog
        open={deleteClubTarget !== null}
        title={isId ? 'Hapus Klub?' : 'Delete Club?'}
        description={`${deleteClubTarget?.name ?? ''}`}
        confirmLabel={isId ? 'Hapus' : 'Delete'}
        cancelLabel={isId ? 'Batal' : 'Cancel'}
        danger
        busy={clubBusy}
        onConfirm={handleDeleteClub}
        onCancel={() => setDeleteClubTarget(null)}
      />
      <ConfirmDialog
        open={deleteTeamTarget !== null}
        title={isId ? 'Hapus Tim?' : 'Delete Team?'}
        description={`${deleteTeamTarget?.name ?? ''}`}
        confirmLabel={isId ? 'Hapus' : 'Delete'}
        cancelLabel={isId ? 'Batal' : 'Cancel'}
        danger
        busy={teamBusy}
        onConfirm={handleDeleteTeam}
        onCancel={() => setDeleteTeamTarget(null)}
      />
    </div>
  );
}
