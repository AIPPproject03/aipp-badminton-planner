import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Award,
  Bell,
  CalendarClock,
  ChevronRight,
  Database,
  FileSpreadsheet,
  GitBranch,
  HardDriveDownload,
  LayoutDashboard,
  ListChecks,
  Menu,
  Search,
  Settings,
  Swords,
  Trophy,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { aippApi } from '../../client/api';
import { formatTimestamp } from '../../shared/formatters';
import { getTranslations } from '../../shared/i18n';
import type {
  ActivityLogItem,
  AppSettings,
  GlobalSearchResultItem,
  NavSectionId,
} from '../../shared/types';
import { BrandMark } from '../ui/BrandMark';
import { Button } from '../ui/Primitives';

interface AppShellProps {
  activeSection: NavSectionId;
  onSelectSection: (section: NavSectionId) => void;
  settings: AppSettings;
  notifications: ActivityLogItem[];
  onRefreshNotifications: () => Promise<void>;
  onQuickBackup: () => Promise<void>;
  backingUp: boolean;
  children: React.ReactNode;
}

interface NavItemConfig {
  id: NavSectionId;
  icon: React.ComponentType<{ className?: string }>;
  phase: number;
  requiresFinance?: boolean;
}

const NAV_GROUPS: Array<{ key: 'operations' | 'competition' | 'records'; items: NavItemConfig[] }> = [
  {
    key: 'operations',
    items: [
      { id: 'dashboard', icon: LayoutDashboard, phase: 1 },
      { id: 'tournaments', icon: Trophy, phase: 2 },
      { id: 'categories', icon: ListChecks, phase: 2 },
      { id: 'participants', icon: Users, phase: 2 },
    ],
  },
  {
    key: 'competition',
    items: [
      { id: 'draws', icon: GitBranch, phase: 3 },
      { id: 'scheduling', icon: CalendarClock, phase: 4 },
      { id: 'matches', icon: Swords, phase: 4 },
      { id: 'live-control', icon: Activity, phase: 4 },
    ],
  },
  {
    key: 'records',
    items: [
      { id: 'standings', icon: Award, phase: 5 },
      { id: 'reports', icon: FileSpreadsheet, phase: 5 },
      { id: 'finance', icon: Wallet, phase: 5, requiresFinance: true },
      { id: 'database', icon: Database, phase: 1 },
      { id: 'settings', icon: Settings, phase: 1 },
    ],
  },
];

export function AppShell({
  activeSection,
  onSelectSection,
  settings,
  notifications,
  onRefreshNotifications,
  onQuickBackup,
  backingUp,
  children,
}: AppShellProps) {
  const t = getTranslations(settings.language);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<GlobalSearchResultItem[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
        setNotifOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (searchOpen) {
      setTimeout(() => searchInputRef.current?.focus(), 20);
    }
  }, [searchOpen]);

  useEffect(() => {
    if (!notifOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [notifOpen]);

  useEffect(() => {
    if (!searchOpen) return;
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setSearchResults([]);
      setSearchLoading(false);
      return;
    }

    let cancelled = false;
    setSearchLoading(true);
    const timer = setTimeout(async () => {
      try {
        const res = await aippApi.globalSearch(trimmed);
        if (!cancelled) {
          setSearchResults(res.results);
        }
      } catch {
        if (!cancelled) setSearchResults([]);
      } finally {
        if (!cancelled) setSearchLoading(false);
      }
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery, searchOpen]);

  const handleMarkAllRead = async () => {
    await aippApi.markNotificationRead({ markAll: true });
    await onRefreshNotifications();
  };

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-[#0F172A] text-slate-100 border-r border-slate-800">
      {/* Brand Header */}
      <div className="flex items-center gap-3 px-4 h-16 border-b border-slate-800/90 shrink-0">
        <div className="w-9 h-9 rounded-lg bg-slate-800/90 border border-slate-700/80 flex items-center justify-center shrink-0">
          <BrandMark size={28} />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-bold text-white tracking-[-0.015em] truncate">
            {t.appTitle}
          </p>
          <p className="text-[11px] text-slate-400 truncate">{settings.organizationName}</p>
        </div>
      </div>

      {/* Navigation Sections */}
      <nav aria-label="Main navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter(
            (item) => !item.requiresFinance || settings.enableFinancialModule
          );
          return (
            <div key={group.key}>
              <p className="px-2.5 mb-1.5 text-[11px] font-semibold text-slate-400 tracking-[0.02em]">
                {t.navGroups[group.key]}
              </p>
              <ul className="space-y-0.5">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeSection === item.id;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectSection(item.id);
                          setMobileNavOpen(false);
                        }}
                        aria-current={isActive ? 'page' : undefined}
                        className={`w-full min-h-[44px] sm:min-h-[36px] flex items-center justify-between gap-2 px-2.5 py-2 rounded-md text-[13px] transition-colors duration-150 ${
                          isActive
                            ? 'bg-white/10 text-white font-semibold border-l-2 border-[#22C55E]'
                            : 'text-slate-300 hover:bg-white/5 hover:text-white font-medium border-l-2 border-transparent'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon
                            className={`w-4 h-4 shrink-0 ${
                              isActive ? 'text-[#4ADE80]' : 'text-slate-400'
                            }`}
                            aria-hidden="true"
                          />
                          <span className="truncate">{t.nav[item.id]}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      {/* Administrator Profile Footer */}
      <div className="px-4 py-3 border-t border-slate-800/90 shrink-0 bg-slate-900/60">
        <button
          type="button"
          onClick={() => {
            onSelectSection('settings');
            setMobileNavOpen(false);
          }}
          className="w-full min-h-[44px] flex items-center gap-2.5 text-left rounded-md p-1.5 -m-1.5 hover:bg-white/5 transition-colors"
        >
          <div className="w-8 h-8 rounded-md bg-[#15803D] text-white text-xs font-semibold flex items-center justify-center shrink-0">
            {settings.adminName
              .split(/\s+/)
              .slice(0, 2)
              .map((w) => w[0]?.toUpperCase() ?? '')
              .join('') || 'AD'}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-white truncate">{settings.adminName}</p>
            <p className="text-[11px] text-slate-400 truncate">{settings.adminRole}</p>
          </div>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F4F6F5] text-[#111827]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Slide-Over Sidebar */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#111827]/40"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-64 max-w-[82vw] h-full shadow-xl">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-[#E2E8F0] px-4 lg:px-6 flex items-center justify-between gap-4">
          {/* Left: Mobile Menu + Breadcrumbs */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden min-w-[44px] min-h-[44px] flex items-center justify-center -ml-2 text-[#374151] hover:text-[#111827] hover:bg-[#EEF2F0] rounded-md"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>

            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs min-w-0">
              <button
                type="button"
                onClick={() => onSelectSection('dashboard')}
                className="text-[#4B5563] hover:text-[#111827] whitespace-nowrap shrink-0 font-medium"
              >
                {t.header.breadcrumbRoot}
              </button>
              <ChevronRight className="w-3.5 h-3.5 text-[#9CA3AF] shrink-0" aria-hidden="true" />
              <span className="font-semibold text-[#111827] truncate">
                {t.nav[activeSection]}
              </span>
            </nav>
          </div>

          {/* Right: Search Trigger + Notifications + Primary Quick Action */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label={t.search.title}
              className="hidden sm:flex items-center justify-between gap-3 w-64 lg:w-72 px-3 py-1.5 text-xs text-[#4B5563] bg-[#F8FAFC] hover:bg-[#EEF2F0] border border-[#CBD5E1] rounded-md transition-colors"
            >
              <span className="flex items-center gap-2 truncate">
                <Search className="w-3.5 h-3.5 text-[#4B5563] shrink-0" aria-hidden="true" />
                <span className="truncate">{t.header.searchPlaceholder}</span>
              </span>
              <kbd className="font-mono text-[11px] text-[#4B5563] shrink-0">
                {t.header.searchShortcut}
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label={t.search.title}
              className="sm:hidden min-w-[44px] min-h-[44px] flex items-center justify-center text-[#374151] hover:text-[#111827] hover:bg-[#EEF2F0] rounded-md"
            >
              <Search className="w-4 h-4" aria-hidden="true" />
            </button>

            {/* Notification Center */}
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => setNotifOpen((prev) => !prev)}
                aria-label={`${t.header.notifications}${unreadCount > 0 ? ` (${unreadCount})` : ''}`}
                aria-expanded={notifOpen}
                className="relative min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-[#374151] hover:text-[#111827] hover:bg-[#EEF2F0] rounded-md transition-colors"
              >
                <Bell className="w-4 h-4" aria-hidden="true" />
                {unreadCount > 0 && (
                  <span className="font-mono tabular-nums text-[11px] font-semibold text-[#15803D]">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-[#E5E7EB] rounded-lg shadow-lg overflow-hidden z-40">
                  <div className="flex items-center justify-between px-4 py-3 border-b border-[#E5E7EB]">
                    <span className="text-xs font-semibold text-[#111827]">
                      {t.header.notifications}
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={handleMarkAllRead}
                        className="text-xs font-medium text-[#15803D] hover:text-[#166534]"
                      >
                        {t.header.markAllRead}
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-[#F3F4F6]">
                    {notifications.length === 0 ? (
                      <p className="px-4 py-6 text-xs text-[#6B7280] text-center">
                        {t.header.noNotifications}
                      </p>
                    ) : (
                      notifications.slice(0, 10).map((item) => (
                        <div
                          key={item.id}
                          className={`px-4 py-3 text-xs ${item.isRead ? 'bg-white' : 'bg-[#F0FDF4]/60'}`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[#111827]">{item.action}</span>
                            <span className="font-mono tabular-nums text-[11px] text-[#6B7280] shrink-0">
                              {formatTimestamp(
                                item.createdAt,
                                settings.dateFormat,
                                settings.timeFormat,
                                settings.language
                              )}
                            </span>
                          </div>
                          {item.details && (
                            <p className="text-[#4B5563] mt-1 leading-relaxed">{item.details}</p>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <Button
              variant="primary"
              size="sm"
              onClick={onQuickBackup}
              disabled={backingUp}
            >
              <HardDriveDownload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.header.quickBackup}</span>
            </Button>
          </div>
        </header>

        {/* Main Workspace Content */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>

      {/* Global Search Dialog */}
      {searchOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center pt-20 bg-[#111827]/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={t.search.title}
        >
          <div className="w-full max-w-xl bg-white border border-[#E5E7EB] rounded-lg shadow-xl overflow-hidden">
            <div className="flex items-center gap-3 px-4 py-3 border-b border-[#E2E8F0] focus-within:ring-2 focus-within:ring-inset focus-within:ring-[#15803D]">
              <Search className="w-4 h-4 text-[#4B5563] shrink-0" aria-hidden="true" />
              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.search.placeholder}
                aria-label={t.search.title}
                className="flex-1 text-sm text-[#111827] placeholder:text-[#6B7280] bg-transparent"
              />
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                aria-label={t.search.close}
                className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-1.5 text-[#4B5563] hover:text-[#111827] rounded"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="max-h-80 overflow-y-auto divide-y divide-[#F3F4F6]">
              {searchQuery.trim().length < 2 ? (
                <p className="px-4 py-8 text-xs text-[#6B7280] text-center">
                  {t.search.emptyPrompt}
                </p>
              ) : searchLoading ? (
                <p className="px-4 py-8 text-xs text-[#6B7280] text-center">{t.common.loading}</p>
              ) : searchResults.length === 0 ? (
                <p className="px-4 py-8 text-xs text-[#6B7280] text-center">
                  {t.search.noResults}
                </p>
              ) : (
                searchResults.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectSection(item.section);
                      setSearchOpen(false);
                    }}
                    className="w-full px-4 py-3 text-left hover:bg-[#F9FAFB] flex items-center justify-between gap-4 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#111827] truncate">{item.title}</p>
                      <p className="text-xs text-[#6B7280] truncate">{item.subtitle}</p>
                    </div>
                    <span className="text-xs text-[#6B7280] capitalize shrink-0">
                      {item.entityType}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
