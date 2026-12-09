import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  CheckCircle2,
  Circle,
  Copy,
  Edit3,
  Plus,
  Search,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  NavSectionId,
  TournamentRecord,
  TournamentStatus,
  UpsertTournamentPayload,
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

interface TournamentsViewProps {
  tournaments: TournamentRecord[];
  activeTournamentId: number | null;
  onSelectTournament: (id: number) => void;
  onNavigate: (section: NavSectionId) => void;
  settings: AppSettings;
  onCreateTournament: (payload: UpsertTournamentPayload) => Promise<TournamentRecord>;
  onUpdateTournament: (id: number, payload: UpsertTournamentPayload) => Promise<TournamentRecord>;
  onDuplicateTournament: (id: number) => Promise<TournamentRecord>;
  onSetTournamentStatus: (id: number, status: TournamentStatus) => Promise<TournamentRecord>;
  onDeleteTournament: (id: number) => Promise<void>;
}

const STATUS_LABELS: Record<TournamentStatus, { id: string; en: string; tone: 'success' | 'warning' | 'info' | 'neutral' }> = {
  draft: { id: 'Draft', en: 'Draft', tone: 'neutral' },
  registration_open: { id: 'Pendaftaran Dibuka', en: 'Registration Open', tone: 'info' },
  registration_closed: { id: 'Pendaftaran Ditutup', en: 'Registration Closed', tone: 'warning' },
  draw_published: { id: 'Undian Dipublikasi', en: 'Draw Published', tone: 'info' },
  in_progress: { id: 'Sedang Berjalan', en: 'In Progress', tone: 'success' },
  completed: { id: 'Selesai', en: 'Completed', tone: 'success' },
  archived: { id: 'Diarsipkan', en: 'Archived', tone: 'neutral' },
};

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function emptyTournamentForm(settings: AppSettings): UpsertTournamentPayload {
  const today = todayIso();
  return {
    name: '',
    organizer: settings.organizationName,
    director: settings.adminName,
    referee: '',
    venue: '',
    city: '',
    country: 'Indonesia',
    startDate: today,
    endDate: today,
    registrationOpenDate: today,
    registrationCloseDate: today,
    description: '',
    contactInfo: settings.contactPhone || settings.contactEmail || '',
    website: '',
    regulations: `Best of ${settings.defaultMatchBestOf}, ${settings.defaultPointsToWin} poin (maks. ${settings.defaultMaxPoints}).`,
    status: 'draft',
  };
}

export function TournamentsView({
  tournaments,
  activeTournamentId,
  onSelectTournament,
  onNavigate,
  settings,
  onCreateTournament,
  onUpdateTournament,
  onDuplicateTournament,
  onSetTournamentStatus,
  onDeleteTournament,
}: TournamentsViewProps) {
  const isId = settings.language === 'id';
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'draft' | 'completed' | 'archived'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TournamentRecord | null>(null);
  const [form, setForm] = useState<UpsertTournamentPayload>(() => emptyTournamentForm(settings));
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<TournamentRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const activeTournament = useMemo(
    () => tournaments.find((t) => t.id === activeTournamentId) ?? tournaments[0] ?? null,
    [tournaments, activeTournamentId]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tournaments.filter((t) => {
      if (statusFilter === 'active') {
        if (!['registration_open', 'registration_closed', 'draw_published', 'in_progress'].includes(t.status)) {
          return false;
        }
      } else if (statusFilter === 'draft' && t.status !== 'draft') {
        return false;
      } else if (statusFilter === 'completed' && t.status !== 'completed') {
        return false;
      } else if (statusFilter === 'archived' && t.status !== 'archived') {
        return false;
      }

      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.city.toLowerCase().includes(q) ||
        t.venue.toLowerCase().includes(q) ||
        t.organizer.toLowerCase().includes(q)
      );
    });
  }, [tournaments, search, statusFilter]);

  const openCreateModal = () => {
    setEditing(null);
    setForm(emptyTournamentForm(settings));
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (t: TournamentRecord) => {
    setEditing(t);
    setForm({
      name: t.name,
      organizer: t.organizer,
      director: t.director,
      referee: t.referee,
      venue: t.venue,
      city: t.city,
      country: t.country,
      startDate: t.startDate,
      endDate: t.endDate,
      registrationOpenDate: t.registrationOpenDate,
      registrationCloseDate: t.registrationCloseDate,
      description: t.description,
      contactInfo: t.contactInfo,
      website: t.website,
      regulations: t.regulations,
      status: t.status,
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFormError(null);
    try {
      if (editing) {
        await onUpdateTournament(editing.id, form);
      } else {
        const created = await onCreateTournament(form);
        onSelectTournament(created.id);
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save tournament');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await onDeleteTournament(deleteTarget.id);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#111827] tracking-[-0.02em]">
            {isId ? 'Manajemen Turnamen' : 'Tournament Management'}
          </h1>
          <p className="text-sm text-[#6B7280] mt-1">
            {isId
              ? 'Kelola banyak turnamen secara terisolasi lengkap dengan regulasi, kategori, lapangan, dan status resmi.'
              : 'Manage multiple isolated tournaments with dedicated regulations, categories, courts, and lifecycle statuses.'}
          </p>
        </div>
        <Button variant="primary" size="sm" onClick={openCreateModal}>
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>{isId ? 'Buat Turnamen Baru' : 'Create Tournament'}</span>
        </Button>
      </div>

      {/* Active Tournament Workflow Summary */}
      {activeTournament && (
        <Surface>
          <SectionHeader
            title={`${isId ? 'Turnamen Aktif' : 'Active Tournament'}: ${activeTournament.name}`}
            subtitle={`${activeTournament.venue || '-'} · ${activeTournament.city || '-'} · ${activeTournament.startDate} – ${activeTournament.endDate}`}
            action={
              <div className="flex items-center gap-2">
                <Button variant="secondary" size="sm" onClick={() => onNavigate('categories')}>
                  {isId ? 'Atur Kategori' : 'Manage Categories'}
                </Button>
                <Button variant="primary" size="sm" onClick={() => onNavigate('participants')}>
                  {isId ? 'Kelola Peserta' : 'Manage Participants'}
                </Button>
              </div>
            }
          />
          <div className="px-5 py-4 grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
            {[
              {
                step: '01',
                label: isId ? 'Turnamen Dibuat' : 'Tournament Created',
                done: true,
                detail: STATUS_LABELS[activeTournament.status][isId ? 'id' : 'en'],
              },
              {
                step: '02',
                label: isId ? 'Kategori Dikonfigurasi' : 'Categories Configured',
                done: activeTournament.categoryCount > 0,
                detail: `${activeTournament.categoryCount} ${isId ? 'kategori' : 'categories'}`,
              },
              {
                step: '03',
                label: isId ? 'Peserta Terdaftar' : 'Participants Registered',
                done: activeTournament.entryCount > 0,
                detail: `${activeTournament.entryCount} ${isId ? 'entri' : 'entries'}`,
              },
              {
                step: '04',
                label: isId ? 'Lapangan Siap' : 'Courts Provisioned',
                done: activeTournament.courtCount > 0,
                detail: `${activeTournament.courtCount} ${isId ? 'lapangan' : 'courts'}`,
              },
            ].map((item) => (
              <div key={item.step} className="flex items-start gap-2.5">
                {item.done ? (
                  <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0 mt-0.5" aria-hidden="true" />
                ) : (
                  <Circle className="w-4 h-4 text-[#9CA3AF] shrink-0 mt-0.5" aria-hidden="true" />
                )}
                <div>
                  <p className="font-semibold text-[#111827]">
                    <span className="font-mono text-[#6B7280] mr-1">{item.step}.</span>
                    {item.label}
                  </p>
                  <p className="text-[#6B7280] font-mono tabular-nums mt-0.5">{item.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </Surface>
      )}

      {/* Filter Toolbar & Table */}
      <Surface>
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-[#E5E7EB]">
          <div className="inline-flex items-center gap-1 p-1 bg-[#F3F4F6] rounded-md">
            {(
              [
                ['all', isId ? 'Semua' : 'All'],
                ['active', isId ? 'Aktif' : 'Active'],
                ['draft', 'Draft'],
                ['completed', isId ? 'Selesai' : 'Completed'],
                ['archived', isId ? 'Arsip' : 'Archived'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors ${
                  statusFilter === key
                    ? 'bg-white text-[#111827] shadow-xs'
                    : 'text-[#4B5563] hover:text-[#111827]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search
              className="w-3.5 h-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isId ? 'Cari nama, kota, atau GOR...' : 'Search name, city, venue...'}
              aria-label={isId ? 'Cari turnamen' : 'Search tournaments'}
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-[#D1D5DB] rounded-md text-[#111827] focus:border-[#15803D]"
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <Trophy className="w-7 h-7 text-[#9CA3AF] mx-auto" aria-hidden="true" />
            <p className="text-sm font-medium text-[#111827]">
              {tournaments.length === 0
                ? isId
                  ? 'Belum ada turnamen tersimpan'
                  : 'No tournaments created yet'
                : isId
                  ? 'Tidak ada turnamen yang cocok dengan filter'
                  : 'No tournaments match your current filter'}
            </p>
            <p className="text-xs text-[#6B7280] max-w-md mx-auto">
              {isId
                ? 'Buat turnamen pertama untuk mulai mengatur kategori, mendaftarkan pemain/pasangan, dan mempersiapkan undian.'
                : 'Create your first tournament to configure categories, register participants, and prepare official draws.'}
            </p>
            {tournaments.length === 0 && (
              <div className="pt-1">
                <Button variant="primary" size="sm" onClick={openCreateModal}>
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isId ? 'Buat Turnamen Pertama' : 'Create First Tournament'}</span>
                </Button>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-[11px] font-semibold text-[#6B7280]">
                  <th className="py-2.5 px-5">{isId ? 'Turnamen & Lokasi' : 'Tournament & Venue'}</th>
                  <th className="py-2.5 px-4">{isId ? 'Tanggal' : 'Dates'}</th>
                  <th className="py-2.5 px-4 text-right">{isId ? 'Kategori' : 'Events'}</th>
                  <th className="py-2.5 px-4 text-right">{isId ? 'Entri' : 'Entries'}</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-5 text-right">{isId ? 'Aksi' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F4F6]">
                {filtered.map((t) => {
                  const isSelected = activeTournament?.id === t.id;
                  const statusMeta = STATUS_LABELS[t.status];
                  return (
                    <tr
                      key={t.id}
                      className={`transition-colors ${
                        isSelected ? 'bg-[#F0FDF4]/60' : 'hover:bg-[#F9FAFB]'
                      }`}
                    >
                      <td className="py-3.5 px-5">
                        <button
                          type="button"
                          onClick={() => onSelectTournament(t.id)}
                          className="text-left group"
                        >
                          <p className="text-sm font-semibold text-[#111827] group-hover:text-[#15803D]">
                            {t.name}
                          </p>
                          <p className="text-xs text-[#6B7280] mt-0.5">
                            {[t.venue, t.city, t.organizer].filter(Boolean).join(' · ') || '-'}
                          </p>
                        </button>
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-[#374151] whitespace-nowrap">
                        {t.startDate} – {t.endDate}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-medium text-[#111827]">
                        {t.categoryCount}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-medium text-[#111827]">
                        {t.entryCount}
                      </td>
                      <td className="py-3.5 px-4">
                        <StatusText
                          tone={statusMeta.tone}
                          label={statusMeta[isId ? 'id' : 'en']}
                        />
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`${isId ? 'Edit' : 'Edit'} ${t.name}`}
                            onClick={() => openEditModal(t)}
                          >
                            <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`${isId ? 'Duplikasi' : 'Duplicate'} ${t.name}`}
                            onClick={() => void onDuplicateTournament(t.id)}
                          >
                            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          </Button>
                          {t.status === 'archived' ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`${isId ? 'Buka kembali' : 'Reopen'} ${t.name}`}
                              onClick={() => void onSetTournamentStatus(t.id, 'completed')}
                            >
                              <ArchiveRestore className="w-3.5 h-3.5" aria-hidden="true" />
                            </Button>
                          ) : (
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`${isId ? 'Arsipkan' : 'Archive'} ${t.name}`}
                              onClick={() => void onSetTournamentStatus(t.id, 'archived')}
                            >
                              <Archive className="w-3.5 h-3.5" aria-hidden="true" />
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`${isId ? 'Hapus' : 'Delete'} ${t.name}`}
                            onClick={() => setDeleteTarget(t)}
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

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/45 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="tournament-modal-title"
        >
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-2xl bg-white border border-[#E5E7EB] rounded-lg shadow-xl overflow-hidden my-8"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#E5E7EB]">
              <h2 id="tournament-modal-title" className="text-sm font-semibold text-[#111827]">
                {editing
                  ? isId
                    ? 'Edit Informasi Turnamen'
                    : 'Edit Tournament Details'
                  : isId
                    ? 'Buat Turnamen Baru'
                    : 'Create New Tournament'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label={isId ? 'Tutup' : 'Close'}
                className="p-1 text-[#6B7280] hover:text-[#111827] rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 max-h-[72vh] overflow-y-auto space-y-4">
              {formError && (
                <div className="px-3.5 py-2.5 text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-md">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="md:col-span-2">
                  <InputField
                    label={isId ? 'Nama Turnamen' : 'Tournament Name'}
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder={isId ? 'mis. Kejuaraan Bulutangkis Kota Surabaya 2026' : 'e.g. Surabaya Open Championship 2026'}
                    required
                  />
                </div>
                <InputField
                  label={isId ? 'Penyelenggara' : 'Organizer'}
                  value={form.organizer}
                  onChange={(e) => setForm({ ...form, organizer: e.target.value })}
                />
                <SelectField
                  label={isId ? 'Status Turnamen' : 'Tournament Status'}
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as TournamentStatus })}
                  options={(Object.keys(STATUS_LABELS) as TournamentStatus[]).map((key) => ({
                    value: key,
                    label: STATUS_LABELS[key][isId ? 'id' : 'en'],
                  }))}
                />
                <InputField
                  label={isId ? 'Direktur Turnamen' : 'Tournament Director'}
                  value={form.director}
                  onChange={(e) => setForm({ ...form, director: e.target.value })}
                />
                <InputField
                  label={isId ? 'Referee / Kepala Wasit' : 'Chief Referee'}
                  value={form.referee}
                  onChange={(e) => setForm({ ...form, referee: e.target.value })}
                />
                <InputField
                  label={isId ? 'Venue / GOR' : 'Venue'}
                  value={form.venue}
                  onChange={(e) => setForm({ ...form, venue: e.target.value })}
                />
                <div className="grid grid-cols-2 gap-3">
                  <InputField
                    label={isId ? 'Kota' : 'City'}
                    value={form.city}
                    onChange={(e) => setForm({ ...form, city: e.target.value })}
                  />
                  <InputField
                    label={isId ? 'Negara' : 'Country'}
                    value={form.country}
                    onChange={(e) => setForm({ ...form, country: e.target.value })}
                  />
                </div>
                <InputField
                  label={isId ? 'Tanggal Mulai' : 'Start Date'}
                  type="date"
                  value={form.startDate}
                  onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                  required
                />
                <InputField
                  label={isId ? 'Tanggal Selesai' : 'End Date'}
                  type="date"
                  value={form.endDate}
                  onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                  required
                />
                <InputField
                  label={isId ? 'Buka Pendaftaran' : 'Registration Opens'}
                  type="date"
                  value={form.registrationOpenDate ?? ''}
                  onChange={(e) =>
                    setForm({ ...form, registrationOpenDate: e.target.value || null })
                  }
                />
                <InputField
                  label={isId ? 'Tutup Pendaftaran' : 'Registration Closes'}
                  type="date"
                  value={form.registrationCloseDate ?? ''}
                  onChange={(e) =>
                    setForm({ ...form, registrationCloseDate: e.target.value || null })
                  }
                />
                <InputField
                  label={isId ? 'Kontak Panitia' : 'Contact Information'}
                  value={form.contactInfo}
                  onChange={(e) => setForm({ ...form, contactInfo: e.target.value })}
                />
                <InputField
                  label={isId ? 'Situs Web / Media Sosial' : 'Website / Social Link'}
                  value={form.website}
                  onChange={(e) => setForm({ ...form, website: e.target.value })}
                  placeholder="https://..."
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="tournament-description"
                  className="block text-xs font-medium text-[#374151]"
                >
                  {isId ? 'Deskripsi & Regulasi Singkat' : 'Description & Regulations'}
                </label>
                <textarea
                  id="tournament-description"
                  rows={3}
                  value={form.regulations}
                  onChange={(e) => setForm({ ...form, regulations: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-md text-[#111827] focus:border-[#15803D]"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 px-5 py-3 bg-[#F9FAFB] border-t border-[#E5E7EB]">
              <Button variant="secondary" size="sm" onClick={() => setModalOpen(false)} disabled={submitting}>
                {isId ? 'Batal' : 'Cancel'}
              </Button>
              <Button type="submit" variant="primary" size="sm" disabled={submitting}>
                {submitting
                  ? isId
                    ? 'Menyimpan...'
                    : 'Saving...'
                  : editing
                    ? isId
                      ? 'Simpan Perubahan'
                      : 'Save Changes'
                    : isId
                      ? 'Simpan Turnamen'
                      : 'Create Tournament'}
              </Button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        title={isId ? 'Hapus Turnamen?' : 'Delete Tournament?'}
        description={
          isId
            ? `Apakah Anda yakin ingin menghapus "${deleteTarget?.name ?? ''}"? Turnamen yang sudah memiliki peserta atau pertandingan tidak dapat dihapus langsung.`
            : `Are you sure you want to permanently delete "${deleteTarget?.name ?? ''}"? Tournaments with registered entries or matches are protected from deletion.`
        }
        confirmLabel={isId ? 'Hapus Turnamen' : 'Delete Tournament'}
        cancelLabel={isId ? 'Batal' : 'Cancel'}
        danger
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
