import React, { useMemo, useState } from 'react';
import { Edit3, Layers, ListPlus, Plus, Trash2, X } from 'lucide-react';
import type {
  AppSettings,
  CategoryRecord,
  CompetitionFormat,
  EventType,
  GenderRestriction,
  NavSectionId,
  SeedingRule,
  TournamentRecord,
  UpsertCategoryPayload,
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

interface CategoriesViewProps {
  tournaments: TournamentRecord[];
  activeTournamentId: number | null;
  onSelectTournament: (id: number) => void;
  categories: CategoryRecord[];
  settings: AppSettings;
  onNavigate: (section: NavSectionId) => void;
  onAddStandardPresets: (tournamentId: number) => Promise<void>;
  onCreateCategory: (payload: UpsertCategoryPayload) => Promise<void>;
  onUpdateCategory: (id: number, payload: UpsertCategoryPayload) => Promise<void>;
  onDeleteCategory: (id: number) => Promise<void>;
}

const EVENT_TYPE_OPTIONS: Array<{ value: EventType; label: string; defaultGender: GenderRestriction }> = [
  { value: 'MS', label: "MS — Men's Singles (Tunggal Putra)", defaultGender: 'M' },
  { value: 'WS', label: "WS — Women's Singles (Tunggal Putri)", defaultGender: 'F' },
  { value: 'MD', label: "MD — Men's Doubles (Ganda Putra)", defaultGender: 'M' },
  { value: 'WD', label: "WD — Women's Doubles (Ganda Putri)", defaultGender: 'F' },
  { value: 'XD', label: 'XD — Mixed Doubles (Ganda Campuran)', defaultGender: 'mixed' },
  { value: 'MT', label: "MT — Men's Team (Beregu Putra)", defaultGender: 'M' },
  { value: 'WT', label: "WT — Women's Team (Beregu Putri)", defaultGender: 'F' },
  { value: 'XT', label: 'XT — Mixed Team (Beregu Campuran)', defaultGender: 'mixed' },
  { value: 'CUSTOM', label: 'CUSTOM — Kategori Kustom', defaultGender: 'any' },
];

const FORMAT_LABELS: Record<CompetitionFormat, { id: string; en: string }> = {
  single_elimination: { id: 'Sistem Gugur (Single Elimination)', en: 'Single Elimination' },
  double_elimination: { id: 'Gugur Ganda (Double Elimination)', en: 'Double Elimination' },
  round_robin: { id: 'Setengah Kompetisi (Round Robin)', en: 'Round Robin' },
  group_knockout: { id: 'Fase Grup + Gugur', en: 'Group Stage + Knockout' },
  league: { id: 'Liga', en: 'League' },
  custom: { id: 'Format Kustom', en: 'Custom Format' },
};

const DIVISION_PRESETS = ['Open', 'Junior (U19)', 'Remaja (U17)', 'Pemula (U15)', 'Senior', 'Veteran (40+)', 'Beginner', 'Intermediate', 'Advanced'];

function emptyCategoryForm(tournamentId: number, settings: AppSettings): UpsertCategoryPayload {
  return {
    tournamentId,
    code: 'MS-OPEN',
    name: "Tunggal Putra Open",
    eventType: 'MS',
    division: 'Open',
    competitionFormat: 'single_elimination',
    seedingRule: 'standard',
    minEntries: 2,
    maxEntries: 64,
    minAge: null,
    maxAge: null,
    genderRestriction: 'M',
    entryFee: 0,
    qualifiersPerGroup: 2,
    groupCount: 1,
    thirdPlacePlayoff: false,
    matchBestOf: settings.defaultMatchBestOf,
    pointsToWin: settings.defaultPointsToWin,
    maxPoints: settings.defaultMaxPoints,
  };
}

export function CategoriesView({
  tournaments,
  activeTournamentId,
  onSelectTournament,
  categories,
  settings,
  onNavigate,
  onAddStandardPresets,
  onCreateCategory,
  onUpdateCategory,
  onDeleteCategory,
}: CategoriesViewProps) {
  const isId = settings.language === 'id';
  const activeTournament = useMemo(
    () => tournaments.find((t) => t.id === activeTournamentId) ?? tournaments[0] ?? null,
    [tournaments, activeTournamentId]
  );

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CategoryRecord | null>(null);
  const [form, setForm] = useState<UpsertCategoryPayload>(() =>
    emptyCategoryForm(activeTournament?.id ?? 0, settings)
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [presetBusy, setPresetBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CategoryRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  if (!activeTournament) {
    return (
      <Surface className="p-10 text-center space-y-3 max-w-xl">
        <Layers className="w-7 h-7 text-[#9CA3AF] mx-auto" aria-hidden="true" />
        <h1 className="text-base font-semibold text-[#111827]">
          {isId ? 'Belum Ada Turnamen Dipilih' : 'No Tournament Available'}
        </h1>
        <p className="text-xs text-[#6B7280]">
          {isId
            ? 'Buat turnamen terlebih dahulu sebelum mengonfigurasi kategori dan nomor pertandingan.'
            : 'Create a tournament first before configuring competition categories and events.'}
        </p>
        <Button variant="primary" size="sm" onClick={() => onNavigate('tournaments')}>
          {isId ? 'Buka Manajemen Turnamen' : 'Go to Tournaments'}
        </Button>
      </Surface>
    );
  }

  const openCreate = () => {
    setEditing(null);
    setForm(emptyCategoryForm(activeTournament.id, settings));
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (cat: CategoryRecord) => {
    setEditing(cat);
    setForm({
      tournamentId: cat.tournamentId,
      code: cat.code,
      name: cat.name,
      eventType: cat.eventType,
      division: cat.division,
      competitionFormat: cat.competitionFormat,
      seedingRule: cat.seedingRule,
      minEntries: cat.minEntries,
      maxEntries: cat.maxEntries,
      minAge: cat.minAge,
      maxAge: cat.maxAge,
      genderRestriction: cat.genderRestriction,
      entryFee: cat.entryFee,
      qualifiersPerGroup: cat.qualifiersPerGroup,
      groupCount: cat.groupCount,
      thirdPlacePlayoff: cat.thirdPlacePlayoff,
      matchBestOf: cat.matchBestOf,
      pointsToWin: cat.pointsToWin,
      maxPoints: cat.maxPoints,
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleEventTypeChange = (nextType: EventType) => {
    const preset = EVENT_TYPE_OPTIONS.find((o) => o.value === nextType);
    setForm((prev) => ({
      ...prev,
      eventType: nextType,
      genderRestriction: preset ? preset.defaultGender : prev.genderRestriction,
      code: editing ? prev.code : nextType === 'CUSTOM' ? prev.code : `${nextType}-${prev.division.toUpperCase().slice(0, 6).replace(/[^A-Z0-9]/g, '') || 'OPEN'}`,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFormError(null);
    try {
      if (editing) {
        await onUpdateCategory(editing.id, { ...form, tournamentId: activeTournament.id });
      } else {
        await onCreateCategory({ ...form, tournamentId: activeTournament.id });
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save category');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePresets = async () => {
    setPresetBusy(true);
    try {
      await onAddStandardPresets(activeTournament.id);
    } finally {
      setPresetBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await onDeleteCategory(deleteTarget.id);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Tournament Selector */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex-1 min-w-[260px] max-w-xl">
          <h1 className="text-xl font-bold text-[#111827] tracking-[-0.02em]">
            {isId ? 'Kategori & Nomor Pertandingan' : 'Events & Categories'}
          </h1>
          <p className="text-sm text-[#6B7280] mt-1">
            {isId
              ? 'Konfigurasi nomor standar (MS, WS, MD, WD, XD, Beregu), batas usia/gender, kuota, dan format kompetisi.'
              : 'Configure standard events (MS, WS, MD, WD, XD, Team), age/gender eligibility, entry quotas, and competition formats.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <select
            aria-label={isId ? 'Pilih Turnamen Aktif' : 'Select Active Tournament'}
            value={activeTournament.id}
            onChange={(e) => onSelectTournament(Number(e.target.value))}
            className="px-3 py-1.5 text-xs font-medium bg-white border border-[#D1D5DB] rounded-md text-[#111827]"
          >
            {tournaments.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>

          <Button variant="secondary" size="sm" onClick={handlePresets} disabled={presetBusy}>
            <ListPlus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{isId ? 'Tambah 5 Kategori Standar' : 'Add Standard Events (5)'}</span>
          </Button>
          <Button variant="primary" size="sm" onClick={openCreate}>
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{isId ? 'Kategori Baru' : 'New Category'}</span>
          </Button>
        </div>
      </div>

      {/* Category Table */}
      <Surface>
        <SectionHeader
          title={`${activeTournament.name} — ${categories.length} ${isId ? 'Kategori' : 'Categories'}`}
          subtitle={
            isId
              ? 'Aturan kelayakan diterapkan otomatis saat panitia mendaftarkan pemain atau pasangan.'
              : 'Configured eligibility rules are enforced automatically during participant registration.'
          }
        />

        {categories.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <Layers className="w-7 h-7 text-[#9CA3AF] mx-auto" aria-hidden="true" />
            <p className="text-sm font-medium text-[#111827]">
              {isId ? 'Belum ada kategori pada turnamen ini' : 'No categories configured yet'}
            </p>
            <p className="text-xs text-[#6B7280] max-w-md mx-auto">
              {isId
                ? 'Gunakan tombol "Tambah 5 Kategori Standar" untuk membuat MS, WS, MD, WD, dan XD sekaligus, atau buat kategori kustom.'
                : 'Use "Add Standard Events (5)" to initialize MS, WS, MD, WD, and XD immediately, or create a custom category.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-[11px] font-semibold text-[#6B7280]">
                  <th className="py-2.5 px-5">{isId ? 'Kode & Nama' : 'Code & Event'}</th>
                  <th className="py-2.5 px-4">{isId ? 'Divisi & Format' : 'Division & Format'}</th>
                  <th className="py-2.5 px-4">{isId ? 'Kelayakan' : 'Eligibility'}</th>
                  <th className="py-2.5 px-4 text-right">{isId ? 'Peserta / Kuota' : 'Entries / Quota'}</th>
                  <th className="py-2.5 px-4 text-right">{isId ? 'Biaya' : 'Fee'}</th>
                  <th className="py-2.5 px-4">{isId ? 'Skor' : 'Scoring'}</th>
                  <th className="py-2.5 px-5 text-right">{isId ? 'Aksi' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F4F6]">
                {categories.map((cat) => (
                  <tr key={cat.id} className="hover:bg-[#F9FAFB]">
                    <td className="py-3.5 px-5">
                      <p className="font-semibold text-[#111827] text-sm">
                        <span className="font-mono text-[#15803D] mr-2">{cat.code}</span>
                        {cat.name}
                      </p>
                      <p className="text-[#6B7280] mt-0.5">
                        {cat.eventType} · {isId ? 'Seeding' : 'Seeding'}: {cat.seedingRule}
                      </p>
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="font-medium text-[#111827]">{cat.division}</p>
                      <p className="text-[#6B7280] mt-0.5">
                        {FORMAT_LABELS[cat.competitionFormat][isId ? 'id' : 'en']}
                      </p>
                    </td>
                    <td className="py-3.5 px-4 text-[#374151]">
                      <p>
                        {cat.genderRestriction === 'M'
                          ? isId
                            ? 'Putra (M)'
                            : 'Male (M)'
                          : cat.genderRestriction === 'F'
                            ? isId
                              ? 'Putri (F)'
                              : 'Female (F)'
                            : cat.genderRestriction === 'mixed'
                              ? isId
                                ? 'Campuran (M+F)'
                                : 'Mixed (M+F)'
                              : isId
                                ? 'Bebas'
                                : 'Any'}
                      </p>
                      <p className="text-[#6B7280] font-mono tabular-nums mt-0.5">
                        {cat.minAge || cat.maxAge
                          ? `${isId ? 'Usia' : 'Age'} ${cat.minAge ?? '—'}–${cat.maxAge ?? '—'}`
                          : isId
                            ? 'Tanpa batas usia'
                            : 'Open age'}
                      </p>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                      <span className="font-semibold text-[#111827]">{cat.confirmedEntryCount}</span>
                      <span className="text-[#6B7280]"> / {cat.maxEntries}</span>
                      {cat.entryCount !== cat.confirmedEntryCount && (
                        <p className="text-[11px] text-[#6B7280]">
                          ({cat.entryCount} total)
                        </p>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#111827]">
                      {cat.entryFee > 0
                        ? `${settings.currency} ${cat.entryFee.toLocaleString()}`
                        : isId
                          ? 'Gratis'
                          : 'Free'}
                    </td>
                    <td className="py-3.5 px-4 font-mono tabular-nums text-[#374151]">
                      Bo{cat.matchBestOf} · {cat.pointsToWin}/{cat.maxPoints}
                      {cat.drawPublished && (
                        <div className="mt-0.5">
                          <StatusText tone="info" label={isId ? 'Draw Terbit' : 'Draw Live'} />
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Edit ${cat.code}`}
                          onClick={() => openEdit(cat)}
                        >
                          <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Delete ${cat.code}`}
                          onClick={() => setDeleteTarget(cat)}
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

      {/* Add / Edit Category Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/45 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="category-modal-title"
        >
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-2xl bg-white border border-[#E5E7EB] rounded-lg shadow-xl overflow-hidden my-8"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#E5E7EB]">
              <h2 id="category-modal-title" className="text-sm font-semibold text-[#111827]">
                {editing
                  ? isId
                    ? `Edit Kategori ${editing.code}`
                    : `Edit Category ${editing.code}`
                  : isId
                    ? 'Tambah Kategori Baru'
                    : 'Create New Category'}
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
                <SelectField
                  label={isId ? 'Jenis Nomor Pertandingan' : 'Event Type'}
                  value={form.eventType}
                  onChange={(e) => handleEventTypeChange(e.target.value as EventType)}
                  options={EVENT_TYPE_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
                />
                <InputField
                  label={isId ? 'Kode Kategori' : 'Category Code'}
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                  placeholder="MS-U19"
                  required
                />
                <InputField
                  label={isId ? 'Nama Kategori' : 'Category Name'}
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                />
                <div className="space-y-1.5">
                  <label htmlFor="cat-division" className="block text-xs font-medium text-[#374151]">
                    {isId ? 'Divisi / Kelompok Usia' : 'Division / Age Group'}
                  </label>
                  <input
                    id="cat-division"
                    list="division-presets"
                    value={form.division}
                    onChange={(e) => setForm({ ...form, division: e.target.value })}
                    className="w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-md text-[#111827] focus:border-[#15803D]"
                    required
                  />
                  <datalist id="division-presets">
                    {DIVISION_PRESETS.map((d) => (
                      <option key={d} value={d} />
                    ))}
                  </datalist>
                </div>

                <SelectField
                  label={isId ? 'Format Kompetisi' : 'Competition Format'}
                  value={form.competitionFormat}
                  onChange={(e) =>
                    setForm({ ...form, competitionFormat: e.target.value as CompetitionFormat })
                  }
                  options={(Object.keys(FORMAT_LABELS) as CompetitionFormat[]).map((key) => ({
                    value: key,
                    label: FORMAT_LABELS[key][isId ? 'id' : 'en'],
                  }))}
                />
                <SelectField
                  label={isId ? 'Aturan Seeding' : 'Seeding Rule'}
                  value={form.seedingRule}
                  onChange={(e) => setForm({ ...form, seedingRule: e.target.value as SeedingRule })}
                  options={[
                    { value: 'standard', label: isId ? 'Standar BWF (Distribusi Terpisah)' : 'Standard BWF Separation' },
                    { value: 'manual', label: isId ? 'Penempatan Manual' : 'Manual Placement' },
                    { value: 'random', label: isId ? 'Acak Penuh' : 'Random Draw' },
                  ]}
                />

                <SelectField
                  label={isId ? 'Pembatasan Gender' : 'Gender Restriction'}
                  value={form.genderRestriction}
                  onChange={(e) =>
                    setForm({ ...form, genderRestriction: e.target.value as GenderRestriction })
                  }
                  options={[
                    { value: 'M', label: isId ? 'Putra (M)' : 'Male Only (M)' },
                    { value: 'F', label: isId ? 'Putri (F)' : 'Female Only (F)' },
                    { value: 'mixed', label: isId ? 'Campuran (M + F)' : 'Mixed (M + F)' },
                    { value: 'any', label: isId ? 'Bebas' : 'Any Gender' },
                  ]}
                />
                <InputField
                  label={`${isId ? 'Biaya Pendaftaran' : 'Entry Fee'} (${settings.currency})`}
                  type="number"
                  min={0}
                  value={form.entryFee}
                  onChange={(e) => setForm({ ...form, entryFee: Number(e.target.value) })}
                />

                <div className="grid grid-cols-2 gap-3">
                  <InputField
                    label={isId ? 'Min. Peserta' : 'Min Entries'}
                    type="number"
                    min={1}
                    max={256}
                    value={form.minEntries}
                    onChange={(e) => setForm({ ...form, minEntries: Number(e.target.value) })}
                  />
                  <InputField
                    label={isId ? 'Maks. Peserta' : 'Max Entries'}
                    type="number"
                    min={2}
                    max={512}
                    value={form.maxEntries}
                    onChange={(e) => setForm({ ...form, maxEntries: Number(e.target.value) })}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <InputField
                    label={isId ? 'Usia Min. (Opsional)' : 'Min Age (Optional)'}
                    type="number"
                    min={5}
                    max={99}
                    value={form.minAge ?? ''}
                    onChange={(e) =>
                      setForm({ ...form, minAge: e.target.value === '' ? null : Number(e.target.value) })
                    }
                  />
                  <InputField
                    label={isId ? 'Usia Maks. (Opsional)' : 'Max Age (Optional)'}
                    type="number"
                    min={5}
                    max={99}
                    value={form.maxAge ?? ''}
                    onChange={(e) =>
                      setForm({ ...form, maxAge: e.target.value === '' ? null : Number(e.target.value) })
                    }
                  />
                </div>

                <div className="grid grid-cols-3 gap-3 md:col-span-2">
                  <SelectField
                    label={isId ? 'Best of' : 'Best of'}
                    value={form.matchBestOf}
                    onChange={(e) => setForm({ ...form, matchBestOf: Number(e.target.value) })}
                    options={[
                      { value: 1, label: 'Best of 1' },
                      { value: 3, label: 'Best of 3' },
                      { value: 5, label: 'Best of 5' },
                    ]}
                  />
                  <InputField
                    label={isId ? 'Poin Menang' : 'Points to Win'}
                    type="number"
                    min={11}
                    max={31}
                    value={form.pointsToWin}
                    onChange={(e) => setForm({ ...form, pointsToWin: Number(e.target.value) })}
                  />
                  <InputField
                    label={isId ? 'Poin Maks.' : 'Max Cap'}
                    type="number"
                    min={15}
                    max={50}
                    value={form.maxPoints}
                    onChange={(e) => setForm({ ...form, maxPoints: Number(e.target.value) })}
                  />
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-xs text-[#374151] cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={form.thirdPlacePlayoff}
                  onChange={(e) => setForm({ ...form, thirdPlacePlayoff: e.target.checked })}
                  className="h-4 w-4 rounded border-[#D1D5DB] text-[#15803D]"
                />
                <span>
                  {isId
                    ? 'Sertakan pertandingan perebutan Juara 3 (Third-Place Playoff)'
                    : 'Include Third-Place Playoff match'}
                </span>
              </label>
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
                  : isId
                    ? 'Simpan Kategori'
                    : 'Save Category'}
              </Button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        title={isId ? 'Hapus Kategori?' : 'Delete Category?'}
        description={
          isId
            ? `Hapus kategori "${deleteTarget?.code ?? ''}"? Kategori yang sudah memiliki peserta terdaftar tidak dapat dihapus.`
            : `Delete category "${deleteTarget?.code ?? ''}"? Categories with registered entries cannot be deleted.`
        }
        confirmLabel={isId ? 'Hapus Kategori' : 'Delete Category'}
        cancelLabel={isId ? 'Batal' : 'Cancel'}
        danger
        busy={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
