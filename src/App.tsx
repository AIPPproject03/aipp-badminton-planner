import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, RefreshCw } from 'lucide-react';
import { aippApi } from './client/api';
import { AppShell } from './components/layout/AppShell';
import { Button } from './components/ui/Primitives';
import { CategoriesView } from './components/views/CategoriesView';
import { DashboardView } from './components/views/DashboardView';
import { DrawsView } from './components/views/DrawsView';
import { FinanceView } from './components/views/FinanceView';
import { LiveControlView } from './components/views/LiveControlView';
import { MatchesView } from './components/views/MatchesView';
import { ParticipantsView } from './components/views/ParticipantsView';
import { ReportsView } from './components/views/ReportsView';
import { ScheduledModuleView } from './components/views/ScheduledModuleView';
import { SchedulingView } from './components/views/SchedulingView';
import { SettingsView } from './components/views/SettingsView';
import { StandingsView } from './components/views/StandingsView';
import { TournamentsView } from './components/views/TournamentsView';
import { getTranslations } from './shared/i18n';
import type {
  ActivityLogItem,
  AppSettings,
  BackupRecord,
  CategoryRecord,
  ClubRecord,
  DashboardOverview,
  DatabaseStorageInfo,
  EntryRecord,
  IntegrityCheckResult,
  NavSectionId,
  PlayerRecord,
  TeamRecord,
  TournamentRecord,
  TournamentStatus,
  UpdateSettingsPayload,
  UpsertCategoryPayload,
  UpsertTournamentPayload,
} from './shared/types';

export default function App() {
  const [activeSection, setActiveSection] = useState<NavSectionId>('dashboard');
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [dashboard, setDashboard] = useState<DashboardOverview | null>(null);
  const [notifications, setNotifications] = useState<ActivityLogItem[]>([]);
  const [storage, setStorage] = useState<DatabaseStorageInfo | null>(null);
  const [backups, setBackups] = useState<BackupRecord[]>([]);

  // Phase 2 Live SQLite State
  const [tournaments, setTournaments] = useState<TournamentRecord[]>([]);
  const [activeTournamentId, setActiveTournamentId] = useState<number | null>(null);
  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [entries, setEntries] = useState<EntryRecord[]>([]);
  const [teams, setTeams] = useState<TeamRecord[]>([]);
  const [players, setPlayers] = useState<PlayerRecord[]>([]);
  const [clubs, setClubs] = useState<ClubRecord[]>([]);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const showTransientBanner = useCallback((type: 'success' | 'error', message: string) => {
    setBanner({ type, message });
    setTimeout(() => {
      setBanner((prev) => (prev?.message === message ? null : prev));
    }, 5000);
  }, []);

  const loadTournamentScopedData = useCallback(async (tournamentId: number | null) => {
    if (!tournamentId) {
      setCategories([]);
      setEntries([]);
      setTeams([]);
      return;
    }
    const [catRes, entryRes, teamRes] = await Promise.all([
      aippApi.listCategories(tournamentId),
      aippApi.listEntries(tournamentId),
      aippApi.listTeams(tournamentId),
    ]);
    setCategories(catRes);
    setEntries(entryRes);
    setTeams(teamRes);
  }, []);

  const loadAllData = useCallback(
    async (preferredTournamentId?: number | null) => {
      setLoadError(null);
      try {
        const [
          settingsRes,
          dashboardRes,
          dbStatusRes,
          notifRes,
          tournamentsRes,
          playersRes,
          clubsRes,
        ] = await Promise.all([
          aippApi.getSettings(),
          aippApi.getDashboard(),
          aippApi.getDatabaseStatus(),
          aippApi.getNotifications(),
          aippApi.listTournaments(true),
          aippApi.listPlayers(),
          aippApi.listClubs(),
        ]);

        setSettings(settingsRes);
        setDashboard(dashboardRes);
        setStorage(dbStatusRes.storage);
        setBackups(dbStatusRes.backups);
        setNotifications(notifRes);
        setTournaments(tournamentsRes);
        setPlayers(playersRes);
        setClubs(clubsRes);
        document.documentElement.lang = settingsRes.language;

        const desiredId =
          preferredTournamentId !== undefined ? preferredTournamentId : activeTournamentId;
        const resolvedId =
          desiredId && tournamentsRes.some((t) => t.id === desiredId)
            ? desiredId
            : tournamentsRes[0]?.id ?? null;

        setActiveTournamentId(resolvedId);
        await loadTournamentScopedData(resolvedId);
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : 'Unable to load application data');
      } finally {
        setLoading(false);
      }
    },
    [activeTournamentId, loadTournamentScopedData]
  );

  useEffect(() => {
    void loadAllData();
    // Initial boot load
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectTournament = async (id: number) => {
    setActiveTournamentId(id);
    try {
      await loadTournamentScopedData(id);
    } catch (err) {
      showTransientBanner('error', err instanceof Error ? err.message : 'Failed to load tournament');
    }
  };

  // --- Phase 1 Handlers ---
  const handleSaveSettings = async (payload: UpdateSettingsPayload) => {
    const updated = await aippApi.updateSettings(payload);
    setSettings(updated);
    document.documentElement.lang = updated.language;
    await loadAllData();
  };

  const handleToggleLanguage = async () => {
    if (!settings) return;
    setBusyAction('language');
    try {
      const nextLang = settings.language === 'id' ? 'en' : 'id';
      const updated = await aippApi.updateSettings({
        organizationName: settings.organizationName,
        organizationTagline: settings.organizationTagline,
        organizationLogoDataUrl: settings.organizationLogoDataUrl,
        contactEmail: settings.contactEmail,
        contactPhone: settings.contactPhone,
        contactAddress: settings.contactAddress,
        adminName: settings.adminName,
        adminRole: settings.adminRole,
        language: nextLang,
        dateFormat: settings.dateFormat,
        timeFormat: settings.timeFormat,
        currency: settings.currency,
        defaultMatchBestOf: settings.defaultMatchBestOf,
        defaultPointsToWin: settings.defaultPointsToWin,
        defaultMaxPoints: settings.defaultMaxPoints,
        defaultMatchDurationMinutes: settings.defaultMatchDurationMinutes,
        defaultRestPeriodMinutes: settings.defaultRestPeriodMinutes,
        defaultCourtCount: settings.defaultCourtCount,
        defaultCourtOpenTime: settings.defaultCourtOpenTime,
        defaultCourtCloseTime: settings.defaultCourtCloseTime,
        enableFinancialModule: settings.enableFinancialModule,
        pdfHeaderNote: settings.pdfHeaderNote,
        pdfFooterNote: settings.pdfFooterNote,
        certificateSignatoryName: settings.certificateSignatoryName,
        certificateSignatoryTitle: settings.certificateSignatoryTitle,
      });
      setSettings(updated);
      document.documentElement.lang = updated.language;
      await loadAllData();
      showTransientBanner(
        'success',
        nextLang === 'id'
          ? 'Bahasa antarmuka diubah ke Bahasa Indonesia.'
          : 'Interface language switched to English.'
      );
    } catch (err) {
      showTransientBanner('error', err instanceof Error ? err.message : 'Failed to update language');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateBackup = async (reason = 'Manual backup') => {
    setBusyAction('backup');
    try {
      const record = await aippApi.createBackup(reason);
      await loadAllData();
      showTransientBanner(
        'success',
        settings?.language === 'en'
          ? `Backup created: ${record.filename}`
          : `Cadangan berhasil dibuat: ${record.filename}`
      );
    } catch (err) {
      showTransientBanner('error', err instanceof Error ? err.message : 'Backup failed');
      throw err;
    } finally {
      setBusyAction(null);
    }
  };

  const handleRestoreBackup = async (filename: string) => {
    setBusyAction('restore');
    try {
      await aippApi.restoreBackup(filename);
      await loadAllData();
      showTransientBanner(
        'success',
        settings?.language === 'en'
          ? `Database restored from ${filename}`
          : `Database dipulihkan dari ${filename}`
      );
    } catch (err) {
      showTransientBanner('error', err instanceof Error ? err.message : 'Restore failed');
      throw err;
    } finally {
      setBusyAction(null);
    }
  };

  const handleRunIntegrityCheck = async (): Promise<IntegrityCheckResult> => {
    setBusyAction('integrity');
    try {
      const res = await aippApi.runIntegrityCheck();
      await loadAllData();
      showTransientBanner(
        res.ok ? 'success' : 'error',
        res.ok
          ? settings?.language === 'en'
            ? 'SQLite integrity check passed (OK).'
            : 'Pemeriksaan integritas SQLite berhasil (OK).'
          : `Integrity check error: ${res.messages.join('; ')}`
      );
      return res;
    } finally {
      setBusyAction(null);
    }
  };

  const handleRefreshNotifications = async () => {
    const list = await aippApi.getNotifications();
    setNotifications(list);
  };

  // --- Phase 2 Handlers ---
  const handleCreateTournament = async (payload: UpsertTournamentPayload) => {
    const created = await aippApi.createTournament(payload);
    await loadAllData(created.id);
    showTransientBanner(
      'success',
      settings?.language === 'en'
        ? `Tournament "${created.name}" created.`
        : `Turnamen "${created.name}" berhasil dibuat.`
    );
    return created;
  };

  const handleUpdateTournament = async (id: number, payload: UpsertTournamentPayload) => {
    const updated = await aippApi.updateTournament(id, payload);
    await loadAllData(id);
    showTransientBanner(
      'success',
      settings?.language === 'en'
        ? `Tournament "${updated.name}" updated.`
        : `Turnamen "${updated.name}" diperbarui.`
    );
    return updated;
  };

  const handleDuplicateTournament = async (id: number) => {
    const copy = await aippApi.duplicateTournament(id);
    await loadAllData(copy.id);
    showTransientBanner(
      'success',
      settings?.language === 'en'
        ? `Duplicated tournament as "${copy.name}".`
        : `Turnamen diduplikasi sebagai "${copy.name}".`
    );
    return copy;
  };

  const handleSetTournamentStatus = async (id: number, status: TournamentStatus) => {
    const updated = await aippApi.setTournamentStatus(id, status);
    await loadAllData(id);
    showTransientBanner(
      'success',
      settings?.language === 'en'
        ? `Updated status for "${updated.name}".`
        : `Status turnamen "${updated.name}" diperbarui.`
    );
    return updated;
  };

  const handleDeleteTournament = async (id: number) => {
    try {
      await aippApi.deleteTournament(id);
      await loadAllData(activeTournamentId === id ? null : activeTournamentId);
      showTransientBanner(
        'success',
        settings?.language === 'en' ? 'Tournament deleted.' : 'Turnamen berhasil dihapus.'
      );
    } catch (err) {
      showTransientBanner('error', err instanceof Error ? err.message : 'Delete failed');
    }
  };

  const handleAddStandardPresets = async (tournamentId: number) => {
    await aippApi.createStandardCategories(tournamentId);
    await loadAllData(tournamentId);
    showTransientBanner(
      'success',
      settings?.language === 'en'
        ? 'Standard categories (MS, WS, MD, WD, XD) initialized.'
        : 'Kategori standar (MS, WS, MD, WD, XD) berhasil ditambahkan.'
    );
  };

  const handleCreateCategory = async (payload: UpsertCategoryPayload) => {
    await aippApi.createCategory(payload);
    await loadAllData(payload.tournamentId);
    showTransientBanner(
      'success',
      settings?.language === 'en'
        ? `Category ${payload.code} added.`
        : `Kategori ${payload.code} berhasil ditambahkan.`
    );
  };

  const handleUpdateCategory = async (id: number, payload: UpsertCategoryPayload) => {
    await aippApi.updateCategory(id, payload);
    await loadAllData(payload.tournamentId);
    showTransientBanner(
      'success',
      settings?.language === 'en'
        ? `Category ${payload.code} updated.`
        : `Kategori ${payload.code} diperbarui.`
    );
  };

  const handleDeleteCategory = async (id: number) => {
    try {
      await aippApi.deleteCategory(id);
      await loadAllData();
      showTransientBanner(
        'success',
        settings?.language === 'en' ? 'Category deleted.' : 'Kategori berhasil dihapus.'
      );
    } catch (err) {
      showTransientBanner('error', err instanceof Error ? err.message : 'Delete failed');
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <p className="text-sm font-semibold text-[#111827]">AIPP Badminton Planner</p>
          <p className="text-xs text-[#6B7280]">Memuat data dari database lokal...</p>
        </div>
      </div>
    );
  }

  if (loadError || !settings || !dashboard || !storage) {
    const t = getTranslations('id');
    return (
      <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#E5E7EB] rounded-lg p-6 space-y-4">
          <div className="flex items-center gap-2 text-[#B91C1C]">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <h1 className="text-sm font-semibold">{t.common.errorLoad}</h1>
          </div>
          {loadError && <p className="text-xs text-[#4B5563] font-mono">{loadError}</p>}
          <Button variant="primary" size="sm" onClick={() => void loadAllData()}>
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{t.common.retry}</span>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <AppShell
      activeSection={activeSection}
      onSelectSection={setActiveSection}
      settings={settings}
      notifications={notifications}
      onRefreshNotifications={handleRefreshNotifications}
      onQuickBackup={() => handleCreateBackup('Quick header backup')}
      backingUp={busyAction === 'backup'}
    >
      {banner && (
        <div
          role="status"
          className={`mb-5 px-4 py-3 text-xs font-medium rounded-md border flex items-center gap-2 ${
            banner.type === 'success'
              ? 'bg-[#F0FDF4] text-[#14532D] border-[#BBF7D0]'
              : 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]'
          }`}
        >
          {banner.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          )}
          <span>{banner.message}</span>
        </div>
      )}

      {activeSection === 'dashboard' ? (
        <DashboardView
          overview={dashboard}
          settings={settings}
          onNavigate={setActiveSection}
          onQuickBackup={() => handleCreateBackup('Dashboard quick backup')}
          onRunIntegrityCheck={async () => {
            await handleRunIntegrityCheck();
          }}
          onToggleLanguage={handleToggleLanguage}
          busyAction={busyAction}
        />
      ) : activeSection === 'tournaments' ? (
        <TournamentsView
          tournaments={tournaments}
          activeTournamentId={activeTournamentId}
          onSelectTournament={(id) => void handleSelectTournament(id)}
          onNavigate={setActiveSection}
          settings={settings}
          onCreateTournament={handleCreateTournament}
          onUpdateTournament={handleUpdateTournament}
          onDuplicateTournament={handleDuplicateTournament}
          onSetTournamentStatus={handleSetTournamentStatus}
          onDeleteTournament={handleDeleteTournament}
        />
      ) : activeSection === 'categories' ? (
        <CategoriesView
          tournaments={tournaments}
          activeTournamentId={activeTournamentId}
          onSelectTournament={(id) => void handleSelectTournament(id)}
          categories={categories}
          settings={settings}
          onNavigate={setActiveSection}
          onAddStandardPresets={handleAddStandardPresets}
          onCreateCategory={handleCreateCategory}
          onUpdateCategory={handleUpdateCategory}
          onDeleteCategory={handleDeleteCategory}
        />
      ) : activeSection === 'participants' ? (
        <ParticipantsView
          tournaments={tournaments}
          activeTournamentId={activeTournamentId}
          onSelectTournament={(id) => void handleSelectTournament(id)}
          categories={categories}
          entries={entries}
          players={players}
          clubs={clubs}
          teams={teams}
          settings={settings}
          onNavigate={setActiveSection}
          onRefreshAll={() => loadAllData()}
          onNotify={showTransientBanner}
        />
      ) : activeSection === 'draws' ? (
        <DrawsView
          tournaments={tournaments}
          activeTournamentId={activeTournamentId}
          onSelectTournament={(id) => void handleSelectTournament(id)}
          categories={categories}
          settings={settings}
          onNavigate={setActiveSection}
          onRefreshAll={() => loadAllData()}
          onNotify={showTransientBanner}
        />
      ) : activeSection === 'scheduling' ? (
        <SchedulingView
          tournaments={tournaments}
          activeTournamentId={activeTournamentId}
          onSelectTournament={(id) => void handleSelectTournament(id)}
          categories={categories}
          settings={settings}
          onNavigate={setActiveSection}
          onRefreshAll={() => loadAllData()}
          onNotify={showTransientBanner}
        />
      ) : activeSection === 'matches' ? (
        <MatchesView
          tournaments={tournaments}
          activeTournamentId={activeTournamentId}
          onSelectTournament={(id) => void handleSelectTournament(id)}
          categories={categories}
          settings={settings}
          onNavigate={setActiveSection}
          onRefreshAll={() => loadAllData()}
          onNotify={showTransientBanner}
        />
      ) : activeSection === 'live-control' ? (
        <LiveControlView
          tournaments={tournaments}
          activeTournamentId={activeTournamentId}
          onSelectTournament={(id) => void handleSelectTournament(id)}
          settings={settings}
          onNavigate={setActiveSection}
          onRefreshAll={() => loadAllData()}
          onNotify={showTransientBanner}
        />
      ) : activeSection === 'standings' ? (
        <StandingsView
          tournaments={tournaments}
          activeTournamentId={activeTournamentId}
          onSelectTournament={(id) => void handleSelectTournament(id)}
          settings={settings}
          onNavigate={setActiveSection}
          onNotify={showTransientBanner}
        />
      ) : activeSection === 'reports' ? (
        <ReportsView
          tournaments={tournaments}
          activeTournamentId={activeTournamentId}
          onSelectTournament={(id) => void handleSelectTournament(id)}
          settings={settings}
          onNavigate={setActiveSection}
          onNotify={showTransientBanner}
        />
      ) : activeSection === 'finance' ? (
        <FinanceView
          tournaments={tournaments}
          activeTournamentId={activeTournamentId}
          onSelectTournament={(id) => void handleSelectTournament(id)}
          settings={settings}
          onNavigate={setActiveSection}
          onRefreshAll={() => loadAllData()}
          onNotify={showTransientBanner}
        />
      ) : activeSection === 'settings' || activeSection === 'database' ? (
        <SettingsView
          settings={settings}
          storage={storage}
          backups={backups}
          initialTab={activeSection === 'database' ? 'database' : 'general'}
          onSaveSettings={handleSaveSettings}
          onCreateBackup={handleCreateBackup}
          onRestoreBackup={handleRestoreBackup}
          onRunIntegrityCheck={handleRunIntegrityCheck}
        />
      ) : (
        <ScheduledModuleView
          section={activeSection}
          language={settings.language}
          onNavigate={setActiveSection}
        />
      )}
    </AppShell>
  );
}
