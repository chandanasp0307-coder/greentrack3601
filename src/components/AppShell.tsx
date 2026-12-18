import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Bell,
  Calendar,
  CheckCheck,
  FileSpreadsheet,
  HeartPulse,
  Home,
  LayoutDashboard,
  Leaf,
  LogOut,
  MapPin,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  Sun,
  Trees,
  UserCircle2,
  Users,
  X,
} from 'lucide-react';
import { api } from '../api';
import { LocationSite, NotificationItem, PlantationDrive, TreeRecord, User } from '../types';
import { ConfirmDialog } from './ConfirmDialog';

export type AppTab =
  | 'home'
  | 'dashboard'
  | 'drives'
  | 'volunteers'
  | 'monitoring'
  | 'plantations'
  | 'map'
  | 'carbon'
  | 'reports'
  | 'notifications'
  | 'profile'
  | 'settings'
  | 'auth';

interface AppShellProps {
  user: User | null;
  activeTab: AppTab;
  publicTreeUid: string | null;
  dark: boolean;
  onToggleDark: () => void;
  onNavigate: (tab: AppTab) => void;
  onLogout: () => void;
  drives: PlantationDrive[];
  trees: TreeRecord[];
  locations: LocationSite[];
  volunteers?: User[];
  onSelectMapLocation?: (locationId: number) => void;
  onOpenPublicTree?: (treeUid: string) => void;
  children: React.ReactNode;
}

const SEEN_NOTIFS_KEY = 'gt360_seen_notifications';

export function AppShell({
  user,
  activeTab,
  publicTreeUid,
  dark,
  onToggleDark,
  onNavigate,
  onLogout,
  drives,
  trees,
  locations,
  volunteers = [],
  onSelectMapLocation,
  onOpenPublicTree,
  children,
}: AppShellProps) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);

  // Global Search
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const searchRef = useRef<HTMLDivElement | null>(null);

  // Notifications Dropdown
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [seenIds, setSeenIds] = useState<string[]>(() => {
    try {
      const raw = window.localStorage.getItem(SEEN_NOTIFS_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const notifRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      const compact = window.localStorage.getItem('gt360_compact_tables') === 'true';
      document.documentElement.classList.toggle('gt-compact', compact);
    } catch {
      // ignore storage errors
    }
  }, [activeTab]);

  useEffect(() => {
    if (!user) {
      setNotifications([]);
      return;
    }
    let cancelled = false;
    api
      .get<{ notifications: NotificationItem[] }>('/api/notifications')
      .then((res) => {
        if (!cancelled && Array.isArray(res.notifications)) {
          setNotifications(res.notifications);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user, activeTab]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const unreadCount = useMemo(() => {
    const seenSet = new Set(seenIds);
    return notifications.filter((n) => !seenSet.has(n.id)).length;
  }, [notifications, seenIds]);

  const markAllSeen = () => {
    const allIds = notifications.map((n) => n.id);
    const merged = Array.from(new Set([...seenIds, ...allIds])).slice(-100);
    setSeenIds(merged);
    try {
      window.localStorage.setItem(SEEN_NOTIFS_KEY, JSON.stringify(merged));
    } catch {
      // ignore storage errors
    }
  };

  const handleOpenNotifBell = () => {
    const next = !notifOpen;
    setNotifOpen(next);
    if (next && unreadCount > 0) {
      markAllSeen();
    }
  };

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return { drives: [], trees: [], locations: [], volunteers: [] };
    return {
      drives: drives
        .filter((d) => `${d.title} ${d.drive_code} ${d.location_name} ${d.species}`.toLowerCase().includes(q))
        .slice(0, 4),
      trees: trees
        .filter((t) => `${t.tree_name} ${t.tree_uid} ${t.species} ${t.drive_title}`.toLowerCase().includes(q))
        .slice(0, 4),
      locations: locations
        .filter((l) => `${l.name} ${l.city} ${l.state} ${l.address}`.toLowerCase().includes(q))
        .slice(0, 3),
      volunteers:
        user?.role === 'admin'
          ? volunteers
              .filter((v) => `${v.name} ${v.email} ${v.organization || ''}`.toLowerCase().includes(q))
              .slice(0, 3)
          : [],
    };
  }, [searchQuery, drives, trees, locations, volunteers, user]);

  const hasSearchResults =
    searchResults.drives.length +
      searchResults.trees.length +
      searchResults.locations.length +
      searchResults.volunteers.length >
    0;

  const adminSidebarItems: Array<{ id: AppTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'drives', label: 'Plantation Drives', icon: Calendar },
    { id: 'volunteers', label: 'Volunteer Management', icon: Users },
    { id: 'monitoring', label: 'Tree Monitoring', icon: HeartPulse },
    { id: 'carbon', label: 'Carbon Offset', icon: Leaf },
    { id: 'reports', label: 'Reports', icon: FileSpreadsheet },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'profile', label: 'Profile', icon: UserCircle2 },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const volunteerSidebarItems: Array<{ id: AppTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'drives', label: 'Plantation Drives', icon: Calendar },
    { id: 'monitoring', label: 'Tree Monitoring', icon: HeartPulse },
    { id: 'map', label: 'Live Map', icon: MapPin },
    { id: 'carbon', label: 'Carbon Offset', icon: Leaf },
    { id: 'reports', label: 'Reports', icon: FileSpreadsheet },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'profile', label: 'Profile', icon: UserCircle2 },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const publicNavItems: Array<{ id: AppTab; label: string }> = [
    { id: 'home', label: 'Home' },
    { id: 'drives', label: 'Drives' },
    { id: 'map', label: 'Live Map' },
    { id: 'carbon', label: 'Carbon' },
    { id: 'reports', label: 'Reports' },
  ];

  const handleNavClick = (tabId: AppTab) => {
    setMobileOpen(false);
    onNavigate(tabId);
  };

  // Public Unauthenticated Header Layout (clean 3-zone top bar)
  if (!user) {
    return (
      <div className="min-h-screen flex flex-col bg-[var(--bg)] text-[var(--tx)]">
        <header className="sticky top-0 z-40 border-b border-[var(--bd)] bg-[var(--card)]/92 backdrop-blur-lg shadow-[0_1px_12px_rgba(20,83,45,0.05)]">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-6 px-4 sm:px-6 py-3">
            <button
              type="button"
              onClick={() => handleNavClick('home')}
              className="flex items-center gap-2.5 text-lg font-extrabold tracking-tight text-[var(--g9)] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-[#14532d] to-[#059669] text-white shadow-sm">
                <Trees className="h-4.5 w-4.5" />
              </span>
              <span className="font-display">GreenTrack 360</span>
            </button>

            <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[var(--mu)]">
              {publicNavItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  className={`py-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                    !publicTreeUid && activeTab === item.id
                      ? 'border-[var(--g7)] text-[var(--g9)] font-semibold'
                      : 'border-transparent hover:text-[var(--tx)]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </nav>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={onToggleDark}
                aria-label="Toggle color theme"
                className="rounded-xl border border-[var(--bd)] bg-[var(--card)] p-2 text-[var(--mu)] hover:text-[var(--tx)] hover:bg-[var(--g1)] transition cursor-pointer"
              >
                {dark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => handleNavClick('auth')}
                className="gt-btn-primary rounded-xl px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => setMobileOpen((m) => !m)}
                aria-label="Toggle menu"
                className="md:hidden rounded-xl border border-[var(--bd)] p-2 text-[var(--tx)] cursor-pointer"
              >
                {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {mobileOpen && (
            <div className="md:hidden border-t border-[var(--bd)] bg-[var(--card)] px-4 py-3 flex flex-wrap gap-2">
              {publicNavItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  className={`rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                    !publicTreeUid && activeTab === item.id
                      ? 'bg-[var(--g1)] text-[var(--g7)]'
                      : 'text-[var(--mu)] hover:bg-[var(--bg)]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}
        </header>

        <main className={activeTab === 'auth' ? 'flex-1' : 'mx-auto w-full max-w-7xl flex-1 px-4 sm:px-6 py-6 sm:py-8'}>
          {children}
        </main>

        {activeTab !== 'auth' && (
          <footer className="border-t border-[var(--bd)] bg-[var(--card)]/90 py-5 text-center text-xs text-[var(--mu)] px-4">
            GreenTrack 360 · Smart Plantation Drive &amp; Tree Monitoring System · Carbon figures are species-rate estimates, not verified credits
          </footer>
        )}
      </div>
    );
  }

  // Authenticated SaaS Sidebar + Top Workspace Shell
  const sidebarItems = user.role === 'admin' ? adminSidebarItems : volunteerSidebarItems;
  const initials = (user.name || 'U')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  const activeLabel =
    publicTreeUid
      ? 'Tree Passport'
      : sidebarItems.find((i) => i.id === activeTab)?.label ||
        (activeTab === 'plantations' ? 'Plantations & Health' : activeTab === 'map' ? 'Live Map' : 'Overview');

  return (
    <div className="min-h-screen flex bg-[var(--bg)] text-[var(--tx)]">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 border-r border-[var(--bd)] gt-sidebar-wash backdrop-blur-md transition-[width] duration-200 sticky top-0 h-screen z-30 ${
          sidebarCollapsed ? 'w-[76px]' : 'w-[264px]'
        }`}
      >
        <div className="flex items-center justify-between gap-2 px-4 py-4 border-b border-[var(--bd)] bg-gradient-to-br from-[var(--g1)]/80 to-transparent">
          <button
            type="button"
            onClick={() => handleNavClick('dashboard')}
            className="flex items-center gap-2.5 overflow-hidden cursor-pointer group"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#14532d] to-[#059669] text-white shadow-sm transition-transform duration-150 group-hover:scale-105">
              <Trees className="h-5 w-5" />
            </span>
            {!sidebarCollapsed && (
              <div className="text-left leading-tight">
                <div className="font-display text-base font-extrabold text-[var(--g9)] whitespace-nowrap">
                  GreenTrack 360
                </div>
                <div className="text-[11px] font-medium text-[var(--mu)] whitespace-nowrap">
                  {user.role === 'admin' ? 'Admin Console' : 'Volunteer Portal'}
                </div>
              </div>
            )}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {!sidebarCollapsed && (
            <div className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--mu)]">
              Workspace
            </div>
          )}
          {sidebarItems.map((item, idx) => {
            const Icon = item.icon;
            const active = !publicTreeUid && activeTab === item.id;
            const showAccountDivider = !sidebarCollapsed && item.id === 'notifications';
            return (
              <React.Fragment key={item.id}>
                {showAccountDivider && (
                  <div className="pt-3.5 pb-1.5 px-3 text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--mu)] border-t border-[var(--bd)] mt-2.5">
                    Account &amp; Alerts
                  </div>
                )}
                {sidebarCollapsed && idx === sidebarItems.findIndex((i) => i.id === 'notifications') && (
                  <div className="my-2 border-t border-[var(--bd)]" />
                )}
                <button
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  title={sidebarCollapsed ? item.label : undefined}
                  className={`group w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-xs font-semibold transition-all duration-150 cursor-pointer ${
                    active
                      ? 'bg-gradient-to-r from-[#14532d] to-[#059669] text-white shadow-[0_6px_16px_-6px_rgba(5,150,105,0.55)]'
                      : 'text-[var(--mu)] hover:bg-[var(--g1)]/85 hover:text-[var(--g9)]'
                  } ${sidebarCollapsed ? 'justify-center' : ''}`}
                >
                  <Icon className="h-4.5 w-4.5 shrink-0 transition-transform duration-150 group-hover:scale-105" />
                  {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                  {!sidebarCollapsed && item.id === 'notifications' && unreadCount > 0 && (
                    <span
                      className={`ml-auto font-mono text-[11px] font-bold tabular-nums ${
                        active ? 'text-white/95' : 'text-[var(--g7)]'
                      }`}
                    >
                      {unreadCount}
                    </span>
                  )}
                </button>
              </React.Fragment>
            );
          })}

          <div className="pt-2">
            <button
              type="button"
              onClick={() => setLogoutConfirmOpen(true)}
              title={sidebarCollapsed ? 'Logout' : undefined}
              className={`w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition cursor-pointer ${
                sidebarCollapsed ? 'justify-center' : ''
              }`}
            >
              <LogOut className="h-4.5 w-4.5 shrink-0" />
              {!sidebarCollapsed && <span>Logout</span>}
            </button>
          </div>
        </nav>

        {!sidebarCollapsed && (
          <div className="border-t border-[var(--bd)] p-3 bg-[var(--bg)]/55">
            <button
              type="button"
              onClick={() => handleNavClick('profile')}
              className="w-full flex items-center gap-2.5 rounded-xl bg-[var(--card)] border border-[var(--bd)] p-2.5 text-left hover:border-[var(--g7)]/45 hover:shadow-xs transition cursor-pointer"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#14532d] to-[#059669] text-xs font-bold text-white shadow-xs">
                {initials}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-bold text-[var(--tx)]">{user.name}</div>
                <div className="truncate text-[11px] text-[var(--mu)]">{user.organization || user.email}</div>
              </div>
            </button>
          </div>
        )}
      </aside>

      {/* Mobile Slide-over Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/55 backdrop-blur-xs" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 w-[272px] max-w-[85vw] gt-sidebar-wash border-r border-[var(--bd)] flex flex-col h-full shadow-2xl">
            <div className="flex items-center justify-between px-4 py-4 border-b border-[var(--bd)] bg-gradient-to-r from-[var(--g1)]/75 to-transparent">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-[#14532d] to-[#059669] text-white">
                  <Trees className="h-4.5 w-4.5" />
                </span>
                <div>
                  <div className="font-display font-extrabold text-sm text-[var(--g9)]">GreenTrack 360</div>
                  <div className="text-[11px] text-[var(--mu)]">
                    {user.role === 'admin' ? 'Admin Console' : 'Volunteer Portal'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation menu"
                className="rounded-lg border border-[var(--bd)] p-1.5 text-[var(--mu)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
              {sidebarItems.map((item) => {
                const Icon = item.icon;
                const active = !publicTreeUid && activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavClick(item.id)}
                    className={`w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-xs font-semibold transition cursor-pointer ${
                      active
                        ? 'bg-gradient-to-r from-[#14532d] to-[#059669] text-white shadow-sm'
                        : 'text-[var(--mu)] hover:bg-[var(--g1)] hover:text-[var(--g9)]'
                    }`}
                  >
                    <Icon className="h-4.5 w-4.5 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  setLogoutConfirmOpen(true);
                }}
                className="w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-xs font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
              >
                <LogOut className="h-4.5 w-4.5 shrink-0" />
                <span>Logout</span>
              </button>
            </nav>
          </aside>
        </div>
      )}

      {/* Workspace Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 border-b border-[var(--bd)] bg-[var(--card)]/90 backdrop-blur-lg">
          <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3">
            <div className="flex items-center gap-2.5 flex-1 min-w-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Open navigation menu"
                className="lg:hidden rounded-xl border border-[var(--bd)] p-2 text-[var(--tx)] cursor-pointer"
              >
                <Menu className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setSidebarCollapsed((c) => !c)}
                aria-label="Toggle sidebar width"
                className="hidden lg:inline-flex rounded-xl border border-[var(--bd)] p-2 text-[var(--mu)] hover:text-[var(--tx)] hover:bg-[var(--g1)] transition cursor-pointer"
              >
                {sidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
              </button>

              <div className="hidden xl:flex items-center gap-2 text-xs text-[var(--mu)] pr-2 border-r border-[var(--bd)] shrink-0 whitespace-nowrap">
                <span>GreenTrack 360</span>
                <span aria-hidden="true">/</span>
                <span className="font-semibold text-[var(--g9)]">{activeLabel}</span>
              </div>

              {/* Global Search */}
              <div ref={searchRef} className="relative flex-1 max-w-md group">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--mu)] transition-colors group-focus-within:text-[var(--g7)]" />
                <input
                  value={searchQuery}
                  onFocus={() => setSearchFocused(true)}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setSearchFocused(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setSearchFocused(false);
                  }}
                  placeholder="Search drives, trees, sites, or volunteers..."
                  className="w-full rounded-xl border border-[var(--bd)] bg-[var(--bg)] pl-9 pr-8 py-2 text-xs"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-2.5 text-[var(--mu)] hover:text-[var(--tx)] cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}

                {searchFocused && searchQuery.trim().length > 0 && (
                  <div className="animate-fade-up absolute left-0 right-0 mt-1.5 rounded-xl border border-[var(--bd)] bg-[var(--card)] shadow-2xl p-2 z-50 max-h-80 overflow-y-auto space-y-2 text-xs">
                    {!hasSearchResults ? (
                      <div className="px-3 py-4 text-center text-[var(--mu)]">
                        No matching drives, trees, or sites found.
                      </div>
                    ) : (
                      <>
                        {searchResults.drives.length > 0 && (
                          <div>
                            <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--mu)]">
                              Plantation Drives
                            </div>
                            {searchResults.drives.map((d) => (
                              <button
                                key={`sd-${d.id}`}
                                type="button"
                                onClick={() => {
                                  setSearchFocused(false);
                                  handleNavClick('drives');
                                }}
                                className="w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--g1)] cursor-pointer"
                              >
                                <span className="font-semibold text-[var(--tx)] truncate">{d.title}</span>
                                <span className="font-mono text-[10px] text-[var(--mu)] shrink-0">{d.drive_code}</span>
                              </button>
                            ))}
                          </div>
                        )}
                        {searchResults.trees.length > 0 && (
                          <div>
                            <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--mu)]">
                              Monitored Trees
                            </div>
                            {searchResults.trees.map((t) => (
                              <button
                                key={`st-${t.id}`}
                                type="button"
                                onClick={() => {
                                  setSearchFocused(false);
                                  if (onOpenPublicTree) {
                                    onOpenPublicTree(t.tree_uid);
                                  } else {
                                    handleNavClick('monitoring');
                                  }
                                }}
                                className="w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--g1)] cursor-pointer"
                              >
                                <span className="font-semibold text-[var(--tx)] truncate">
                                  {t.tree_name} ({t.species})
                                </span>
                                <span className="font-mono text-[10px] text-[var(--g7)] shrink-0">{t.tree_uid}</span>
                              </button>
                            ))}
                          </div>
                        )}
                        {searchResults.locations.length > 0 && (
                          <div>
                            <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--mu)]">
                              Plantation Sites
                            </div>
                            {searchResults.locations.map((l) => (
                              <button
                                key={`sl-${l.id}`}
                                type="button"
                                onClick={() => {
                                  setSearchFocused(false);
                                  if (onSelectMapLocation) {
                                    onSelectMapLocation(l.id);
                                  } else {
                                    handleNavClick('map');
                                  }
                                }}
                                className="w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--g1)] cursor-pointer"
                              >
                                <span className="font-semibold text-[var(--tx)] truncate">{l.name}</span>
                                <span className="text-[10px] text-[var(--mu)] shrink-0">
                                  {l.city}, {l.state}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                        {searchResults.volunteers.length > 0 && (
                          <div>
                            <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--mu)]">
                              Volunteers
                            </div>
                            {searchResults.volunteers.map((v) => (
                              <button
                                key={`sv-${v.id}`}
                                type="button"
                                onClick={() => {
                                  setSearchFocused(false);
                                  handleNavClick('volunteers');
                                }}
                                className="w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--g1)] cursor-pointer"
                              >
                                <span className="font-semibold text-[var(--tx)] truncate">{v.name}</span>
                                <span className="text-[10px] text-[var(--mu)] shrink-0">{v.email}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleNavClick('home')}
                title="Public Overview"
                className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-[var(--bd)] px-2.5 py-1.5 text-xs font-medium text-[var(--mu)] hover:text-[var(--tx)] hover:bg-[var(--g1)] cursor-pointer"
              >
                <Home className="h-3.5 w-3.5" />
                <span className="hidden xl:inline">Overview</span>
              </button>

              <button
                type="button"
                onClick={() => handleNavClick('map')}
                title="Live GPS Map"
                className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-[var(--bd)] px-2.5 py-1.5 text-xs font-medium text-[var(--mu)] hover:text-[var(--tx)] hover:bg-[var(--g1)] cursor-pointer"
              >
                <MapPin className="h-3.5 w-3.5 text-[var(--g7)]" />
                <span className="hidden xl:inline">Live Map</span>
              </button>

              <button
                type="button"
                onClick={() => handleNavClick('plantations')}
                title="Plantation Logs"
                className="hidden md:inline-flex items-center gap-1.5 rounded-lg border border-[var(--bd)] px-2.5 py-1.5 text-xs font-medium text-[var(--mu)] hover:text-[var(--tx)] hover:bg-[var(--g1)] cursor-pointer"
              >
                <BarChart3 className="h-3.5 w-3.5 text-[var(--g7)]" />
                <span className="hidden xl:inline">Logs</span>
              </button>

              {/* Notification Bell */}
              <div ref={notifRef} className="relative">
                <button
                  type="button"
                  onClick={handleOpenNotifBell}
                  aria-label="Open notifications"
                  className="relative rounded-lg border border-[var(--bd)] bg-[var(--card)] p-2 text-[var(--mu)] hover:text-[var(--tx)] hover:bg-[var(--g1)] transition cursor-pointer"
                >
                  <Bell className="h-4 w-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#059669] px-1 text-[9px] font-bold text-white">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="animate-fade-up absolute right-0 mt-2 w-80 max-w-[90vw] rounded-2xl border border-[var(--bd)] bg-[var(--card)] shadow-2xl overflow-hidden z-50">
                    <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--bd)] bg-gradient-to-r from-[var(--g1)]/70 to-transparent">
                      <span className="text-xs font-bold text-[var(--tx)]">Notifications</span>
                      <button
                        type="button"
                        onClick={markAllSeen}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--g7)] hover:underline cursor-pointer"
                      >
                        <CheckCheck className="h-3 w-3" />
                        Mark read
                      </button>
                    </div>
                    <div className="max-h-72 overflow-y-auto divide-y divide-[var(--bd)]">
                      {notifications.length === 0 ? (
                        <div className="px-4 py-6 text-center text-xs text-[var(--mu)]">
                          No recent activity alerts.
                        </div>
                      ) : (
                        notifications.slice(0, 7).map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => {
                              setNotifOpen(false);
                              handleNavClick((n.tab as AppTab) || 'notifications');
                            }}
                            className="w-full px-4 py-2.5 text-left hover:bg-[var(--g1)]/60 transition cursor-pointer"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-[var(--tx)] truncate">{n.title}</span>
                              <span className="text-[10px] font-mono text-[var(--mu)] shrink-0">
                                {String(n.timestamp).slice(0, 10)}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[11px] text-[var(--mu)] line-clamp-2">{n.message}</p>
                          </button>
                        ))
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        handleNavClick('notifications');
                      }}
                      className="w-full border-t border-[var(--bd)] bg-[var(--bg)] py-2 text-center text-xs font-semibold text-[var(--g7)] hover:bg-[var(--g1)] cursor-pointer"
                    >
                      View All Notifications
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={onToggleDark}
                aria-label="Toggle color theme"
                className="rounded-lg border border-[var(--bd)] bg-[var(--card)] p-2 text-[var(--mu)] hover:text-[var(--tx)] hover:bg-[var(--g1)] transition cursor-pointer"
              >
                {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>

              <button
                type="button"
                onClick={() => handleNavClick('profile')}
                className="hidden sm:inline-flex items-center gap-2 rounded-xl border border-[var(--bd)] bg-[var(--bg)] px-2.5 py-1.5 text-xs font-semibold text-[var(--tx)] hover:bg-[var(--g1)] cursor-pointer"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#14532d] text-[10px] font-bold text-white">
                  {initials}
                </span>
                <span className="max-w-[110px] truncate">{user.name}</span>
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 mx-auto w-full max-w-7xl px-4 sm:px-6 py-6 sm:py-8">{children}</main>

        <footer className="border-t border-[var(--bd)] bg-[var(--card)] py-4 text-center text-xs text-[var(--mu)] px-4">
          GreenTrack 360 · Smart Plantation Drive &amp; Tree Monitoring System · Carbon figures are species-rate estimates, not verified credits
        </footer>
      </div>

      <ConfirmDialog
        open={logoutConfirmOpen}
        title="Sign Out of GreenTrack 360?"
        message="You will be signed out of your active workspace session. All saved drives, tree tags, and monitoring photos remain stored safely in the database."
        confirmLabel="Sign Out"
        variant="primary"
        onConfirm={() => {
          setLogoutConfirmOpen(false);
          onLogout();
        }}
        onCancel={() => setLogoutConfirmOpen(false)}
      />
    </div>
  );
}
