import React, { useEffect, useState } from 'react';
import {
  Bell,
  CheckCheck,
  Database,
  HardDrive,
  HeartPulse,
  Leaf,
  Moon,
  Save,
  Settings,
  Sun,
  UserCircle2,
  Users,
} from 'lucide-react';
import { api, setAuthToken } from '../api';
import { NotificationItem, PublicConfig, User } from '../types';
import { useToast } from '../components/ToastContext';

interface PortalSettingsViewsProps {
  mode: 'notifications' | 'profile' | 'settings';
  user: User;
  config: PublicConfig | null;
  dark: boolean;
  onToggleDark: () => void;
  onAuthSuccess: (user: User, token: string) => Promise<void>;
  onNavigate: (tab: string) => void;
}

const SEEN_NOTIFS_KEY = 'gt360_seen_notifications';

export function PortalSettingsViews({
  mode,
  user,
  config,
  dark,
  onToggleDark,
  onAuthSuccess,
  onNavigate,
}: PortalSettingsViewsProps) {
  const toast = useToast();

  // Notifications state
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<'all' | NotificationItem['category']>('all');
  const [loadingNotifs, setLoadingNotifs] = useState(false);

  // Profile state
  const [profName, setProfName] = useState(user.name);
  const [profPhone, setProfPhone] = useState(user.phone || '');
  const [profOrg, setProfOrg] = useState(user.organization || '');
  const [profPassword, setProfPassword] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  // Settings preferences
  const [compactTables, setCompactTables] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('gt360_compact_tables') === 'true';
    } catch {
      return false;
    }
  });
  const [defaultLanding, setDefaultLanding] = useState<string>(() => {
    try {
      return window.localStorage.getItem('gt360_default_landing') || 'dashboard';
    } catch {
      return 'dashboard';
    }
  });

  useEffect(() => {
    setProfName(user.name);
    setProfPhone(user.phone || '');
    setProfOrg(user.organization || '');
  }, [user]);

  useEffect(() => {
    if (mode !== 'notifications') return;
    setLoadingNotifs(true);
    api
      .get<{ notifications: NotificationItem[] }>('/api/notifications')
      .then((res) => setNotifications(res.notifications || []))
      .catch((err) => toast.error((err as Error).message, 'Could not load notifications'))
      .finally(() => setLoadingNotifs(false));
  }, [mode]);

  const handleMarkAllRead = () => {
    try {
      const existing = JSON.parse(window.localStorage.getItem(SEEN_NOTIFS_KEY) || '[]') as string[];
      const merged = Array.from(new Set([...existing, ...notifications.map((n) => n.id)]));
      window.localStorage.setItem(SEEN_NOTIFS_KEY, JSON.stringify(merged));
      toast.success('All notifications marked as read.');
    } catch {
      // ignore storage errors
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await api.put<{ user: User; token: string }>('/api/auth/profile', {
        name: profName.trim(),
        phone: profPhone.trim(),
        organization: profOrg.trim(),
        password: profPassword || undefined,
      });
      setProfPassword('');
      setAuthToken(res.token);
      await onAuthSuccess(res.user, res.token);
      toast.success('Profile details updated in the database.');
    } catch (err) {
      toast.error((err as Error).message, 'Profile update failed');
    } finally {
      setSavingProfile(false);
    }
  };

  if (mode === 'notifications') {
    const filtered = notifications.filter((n) => categoryFilter === 'all' || n.category === categoryFilter);
    const catIcon = (c: NotificationItem['category']) => {
      if (c === 'carbon') return Leaf;
      if (c === 'volunteer') return Users;
      if (c === 'monitoring' || c === 'survival') return HeartPulse;
      return Bell;
    };

    return (
      <div className="space-y-6 animate-fade-up">
        <section className="gt-section-canopy gt-card rounded-3xl p-6 sm:p-7 flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="text-[11px] font-mono uppercase tracking-[0.2em] text-[var(--g7)] font-semibold">
              Live Field Stream
            </span>
            <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-[var(--g9)]">
              Notifications &amp; Field Activity Feed
            </h1>
            <p className="mt-1 text-sm text-[var(--mu)]">
              Live updates across plantation drives, sapling survival records, volunteer joins, and carbon recalculations.
            </p>
          </div>
          <button
            type="button"
            onClick={handleMarkAllRead}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--g7)] bg-[var(--card)]/90 px-4 py-2 text-xs font-semibold text-[var(--g7)] hover:bg-[var(--g1)] cursor-pointer"
          >
            <CheckCheck className="h-4 w-4" />
            Mark All Read
          </button>
        </section>

        <div className="flex flex-wrap gap-2">
          {(
            [
              ['all', 'All Alerts'],
              ['drive', 'Drives'],
              ['monitoring', 'Tree Monitoring'],
              ['survival', 'Survival Reports'],
              ['carbon', 'Carbon Offsets'],
              ...(user.role === 'admin' ? [['volunteer', 'Volunteers']] : []),
            ] as Array<[typeof categoryFilter, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setCategoryFilter(id)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
                categoryFilter === id
                  ? 'bg-[var(--g7)] text-white'
                  : 'gt-card text-[var(--mu)] hover:text-[var(--tx)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="gt-card rounded-2xl divide-y divide-[var(--bd)]">
          {loadingNotifs ? (
            <div className="p-8 text-center text-sm text-[var(--mu)]">Loading activity feed...</div>
          ) : filtered.length === 0 ? (
            <div className="p-8 text-center text-sm text-[var(--mu)]">No notifications in this category yet.</div>
          ) : (
            filtered.map((n) => {
              const Icon = catIcon(n.category);
              return (
                <div key={n.id} className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 hover:bg-[var(--g1)]/30">
                  <div className="flex items-start gap-3.5 min-w-0 flex-1">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        n.severity === 'warning'
                          ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                          : 'bg-[var(--g1)] text-[var(--g7)]'
                      }`}
                    >
                      <Icon className="h-4.5 w-4.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm text-[var(--tx)]">{n.title}</span>
                        <span className="font-mono text-[10px] text-[var(--mu)]">{String(n.timestamp).slice(0, 16)}</span>
                      </div>
                      <p className="mt-0.5 text-xs text-[var(--mu)]">{n.message}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate(n.tab || 'dashboard')}
                    className="rounded-lg border border-[var(--bd)] px-3 py-1.5 text-xs font-semibold text-[var(--g7)] hover:bg-[var(--g1)] cursor-pointer"
                  >
                    Open Section
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }

  if (mode === 'profile') {
    return (
      <div className="max-w-3xl space-y-6 animate-fade-up">
        <section className="gt-section-canopy gt-card rounded-3xl p-6 sm:p-7">
          <span className="text-[11px] font-mono uppercase tracking-[0.2em] text-[var(--g7)] font-semibold">
            Identity &amp; Attribution
          </span>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-[var(--g9)]">Account Profile</h1>
          <p className="mt-1 text-sm text-[var(--mu)]">
            Update your personal contact details, organization attribution, or account password.
          </p>
        </section>

        <form onSubmit={handleSaveProfile} className="gt-card rounded-2xl p-6 space-y-5">
          <div className="flex items-center gap-3 pb-4 border-b border-[var(--bd)]">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#14532d] to-[#059669] text-white font-bold text-lg">
              <UserCircle2 className="h-7 w-7" />
            </div>
            <div>
              <div className="font-bold text-base text-[var(--tx)]">{user.name}</div>
              <div className="text-xs font-mono text-[var(--mu)]">
                {user.email} · {user.role.toUpperCase()}
              </div>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-[var(--tx)] mb-1">Full Name</label>
              <input
                required
                value={profName}
                onChange={(e) => setProfName(e.target.value)}
                className="w-full rounded-xl border border-[var(--bd)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--tx)] mb-1">Email (Read-Only)</label>
              <input
                disabled
                value={user.email}
                className="w-full rounded-xl border border-[var(--bd)] bg-[var(--bg)]/60 px-3.5 py-2.5 text-sm opacity-70"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--tx)] mb-1">Mobile Number</label>
              <input
                value={profPhone}
                onChange={(e) => setProfPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="w-full rounded-xl border border-[var(--bd)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--tx)] mb-1">Organization / Group</label>
              <input
                value={profOrg}
                onChange={(e) => setProfOrg(e.target.value)}
                placeholder="Eco Club / Community"
                className="w-full rounded-xl border border-[var(--bd)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[var(--tx)] mb-1">
                New Password (Leave blank to keep current password)
              </label>
              <input
                type="password"
                minLength={6}
                value={profPassword}
                onChange={(e) => setProfPassword(e.target.value)}
                placeholder="Enter new password (min 6 characters)"
                className="w-full rounded-xl border border-[var(--bd)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingProfile}
              className="gt-btn-primary inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              <Save className="h-4 w-4" />
              {savingProfile ? 'Saving...' : 'Save Profile Changes'}
            </button>
          </div>
        </form>
      </div>
    );
  }

  // Settings View
  return (
    <div className="max-w-3xl space-y-6 animate-fade-up">
      <section className="gt-section-canopy gt-card rounded-3xl p-6 sm:p-7">
        <span className="text-[11px] font-mono uppercase tracking-[0.2em] text-[var(--g7)] font-semibold">
          Environment Preferences
        </span>
        <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-[var(--g9)]">Workspace Settings</h1>
        <p className="mt-1 text-sm text-[var(--mu)]">
          Customize your visual theme, workspace behavior, and review backend integration status.
        </p>
      </section>

      <div className="gt-card rounded-2xl p-6 space-y-5">
        <h2 className="font-display text-base font-bold text-[var(--tx)] flex items-center gap-2">
          <Settings className="h-4 w-4 text-[var(--g7)]" />
          Appearance &amp; Preferences
        </h2>

        <div className="flex items-center justify-between gap-4 rounded-xl border border-[var(--bd)] bg-[var(--bg)] p-4">
          <div>
            <div className="text-sm font-semibold text-[var(--tx)]">Color Theme</div>
            <div className="text-xs text-[var(--mu)]">Switch between Forest Light and Deep Canopy Dark mode.</div>
          </div>
          <button
            type="button"
            onClick={onToggleDark}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--bd)] bg-[var(--card)] px-4 py-2 text-xs font-semibold text-[var(--tx)] hover:bg-[var(--g1)] cursor-pointer"
          >
            {dark ? <Sun className="h-4 w-4 text-amber-500" /> : <Moon className="h-4 w-4 text-[#14532d]" />}
            {dark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          </button>
        </div>

        <div className="flex items-center justify-between gap-4 rounded-xl border border-[var(--bd)] bg-[var(--bg)] p-4">
          <div>
            <div className="text-sm font-semibold text-[var(--tx)]">Compact Data Tables</div>
            <div className="text-xs text-[var(--mu)]">Store table density preference in your browser.</div>
          </div>
          <button
            type="button"
            onClick={() => {
              const next = !compactTables;
              setCompactTables(next);
              document.documentElement.classList.toggle('gt-compact', next);
              try {
                window.localStorage.setItem('gt360_compact_tables', String(next));
              } catch {
                // ignore
              }
              toast.success(`Table density set to ${next ? 'Compact' : 'Comfortable'}.`);
            }}
            className={`rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer ${
              compactTables
                ? 'bg-[var(--g7)] text-white'
                : 'border border-[var(--bd)] bg-[var(--card)] text-[var(--tx)]'
            }`}
          >
            {compactTables ? 'Compact Enabled' : 'Comfortable Default'}
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--bd)] bg-[var(--bg)] p-4">
          <div>
            <div className="text-sm font-semibold text-[var(--tx)]">Default Sign-In Workspace</div>
            <div className="text-xs text-[var(--mu)]">Choose which section opens first after signing in.</div>
          </div>
          <select
            value={defaultLanding}
            onChange={(e) => {
              setDefaultLanding(e.target.value);
              try {
                window.localStorage.setItem('gt360_default_landing', e.target.value);
              } catch {
                // ignore
              }
              toast.success('Default landing page preference saved.');
            }}
            className="rounded-xl border border-[var(--bd)] bg-[var(--card)] px-3 py-2 text-xs font-semibold"
          >
            <option value="dashboard">Dashboard Analytics</option>
            <option value="drives">Plantation Drives</option>
            <option value="monitoring">Tree Monitoring</option>
            <option value="carbon">Carbon Offset</option>
          </select>
        </div>
      </div>

      <div className="gt-card gt-leaf-pattern rounded-2xl p-6 space-y-3">
        <h2 className="font-display text-base font-bold text-[var(--tx)] flex items-center gap-2">
          <Database className="h-4 w-4 text-[var(--g7)]" />
          Platform Configuration
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 text-xs">
          <div className="rounded-xl border border-[var(--bd)] bg-[var(--bg)] p-3.5">
            <div className="text-[var(--mu)]">Database Backend</div>
            <div className="mt-1 font-mono font-bold text-[var(--g7)] uppercase">
              {config?.dbClient || 'sqlite'} (Persistent)
            </div>
          </div>
          <div className="rounded-xl border border-[var(--bd)] bg-[var(--bg)] p-3.5">
            <div className="text-[var(--mu)]">Google Drive Export Integration</div>
            <div className="mt-1 font-semibold text-[var(--tx)] flex items-center gap-1.5">
              <HardDrive className="h-3.5 w-3.5 text-[var(--g7)]" />
              {config?.googleClientId ? 'Configured via OAuth Client ID' : 'Local PDF / CSV / Excel Active'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
