import React, { useEffect, useMemo, useState } from 'react';
import { ExternalLink, FileSpreadsheet, FileText, History, Leaf, LogOut, QrCode, Shield, Trash2, UserPlus } from 'lucide-react';
import { api, getAuthToken, setAuthToken } from '../api';
import {
  CarbonSummaryData,
  MonitoringSummary,
  PlantationDrive,
  PublicConfig,
  Role,
  SPECIES_RATES,
  SurvivalReport,
  TreeMonitoringRecord,
  TreePhoto,
  TreeRecord,
  User,
} from '../types';
import { TreeMonitoringStatsBar } from '../components/TreeMonitoringStatsBar';
import { RegisterTreeModal } from '../components/RegisterTreeModal';
import { SurvivalUpdateModal } from '../components/SurvivalUpdateModal';

interface AuthAndPortalPageProps {
  user: User | null;
  config: PublicConfig | null;
  drives: PlantationDrive[];
  trees: TreeRecord[];
  monitoringSummary: MonitoringSummary | null;
  survivalReports: SurvivalReport[];
  carbonSummary: CarbonSummaryData | null;
  onAuthSuccess: (user: User, token: string) => Promise<void>;
  onLogout: () => void;
  onRefresh: () => Promise<void>;
  onNavigate: (tab: string) => void;
  onOpenPublicTree: (treeUid: string) => void;
}

export function AuthAndPortalPage({
  user,
  config,
  drives,
  trees,
  monitoringSummary,
  survivalReports,
  carbonSummary,
  onAuthSuccess,
  onLogout,
  onRefresh,
  onNavigate,
  onOpenPublicTree,
}: AuthAndPortalPageProps) {
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'create-admin'>(
    config && !config.adminClaimed ? 'create-admin' : 'login'
  );
  const [userSelectedMode, setUserSelectedMode] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [organization, setOrganization] = useState('');
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Admin User Management
  const [usersList, setUsersList] = useState<User[]>([]);
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState<Role>('volunteer');

  // Profile Edit
  const [profName, setProfName] = useState(user?.name || '');
  const [profPhone, setProfPhone] = useState(user?.phone || '');
  const [profOrg, setProfOrg] = useState(user?.organization || '');
  const [profPassword, setProfPassword] = useState('');

  // Quick Modals & History Modal inside Portal
  const [showAddTreeModal, setShowAddTreeModal] = useState(false);
  const [preselectedDrive, setPreselectedDrive] = useState<PlantationDrive | undefined>(undefined);
  const [showSurvivalModal, setShowSurvivalModal] = useState(false);
  const [survivalDriveId, setSurvivalDriveId] = useState<number | undefined>(undefined);
  const [historyTree, setHistoryTree] = useState<TreeRecord | null>(null);
  const [treeHistory, setTreeHistory] = useState<TreeMonitoringRecord[]>([]);
  const [treePhotos, setTreePhotos] = useState<TreePhoto[]>([]);

  // Admin Tree Monitoring Filters
  const [filterDriveId, setFilterDriveId] = useState('');
  const [filterVolunteerId, setFilterVolunteerId] = useState('');
  const [filterSpecies, setFilterSpecies] = useState('');
  const [filterCondition, setFilterCondition] = useState('');
  const [filterPlantationDate, setFilterPlantationDate] = useState('');
  const [filterMonitoringDate, setFilterMonitoringDate] = useState('');

  useEffect(() => {
    if (!user && !userSelectedMode && config && !config.adminClaimed) {
      setAuthMode('create-admin');
    }
  }, [user, config, userSelectedMode]);

  useEffect(() => {
    if (user) {
      setProfName(user.name);
      setProfPhone(user.phone || '');
      setProfOrg(user.organization || '');
      if (user.role === 'admin') {
        api
          .get<{ users: User[] }>('/api/users')
          .then((res) => setUsersList(res.users))
          .catch(() => {});
      }
    }
  }, [user]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (authMode === 'create-admin') {
        const res = await api.post<{ user: User; token: string }>('/api/auth/create-admin', {
          name,
          email,
          password,
          phone,
          organization,
          passcode,
        });
        setAuthToken(res.token);
        await onAuthSuccess(res.user, res.token);
      } else if (authMode === 'register') {
        const res = await api.post<{ user: User; token: string }>('/api/auth/register', {
          name,
          email,
          password,
          phone,
          organization,
        });
        setAuthToken(res.token);
        await onAuthSuccess(res.user, res.token);
      } else {
        const res = await api.post<{ user: User; token: string }>('/api/auth/login', {
          email,
          password,
        });
        setAuthToken(res.token);
        await onAuthSuccess(res.user, res.token);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const res = await api.put<{ user: User; token: string }>('/api/auth/profile', {
        name: profName,
        phone: profPhone,
        organization: profOrg,
        password: profPassword || undefined,
      });
      setProfPassword('');
      setAuthToken(res.token);
      await onAuthSuccess(res.user, res.token);
      setNotice('Profile saved successfully.');
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await api.post('/api/users', {
        name: newUserName,
        email: newUserEmail,
        password: newUserPassword,
        role: newUserRole,
      });
      setNewUserName('');
      setNewUserEmail('');
      setNewUserPassword('');
      const res = await api.get<{ users: User[] }>('/api/users');
      setUsersList(res.users);
      setNotice(`Created ${newUserRole} account.`);
      await onRefresh();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleUpdateUser = async (id: number, patch: { role?: Role; status?: 'active' | 'suspended' }) => {
    setError(null);
    try {
      await api.patch(`/api/users/${id}`, patch);
      const res = await api.get<{ users: User[] }>('/api/users');
      setUsersList(res.users);
      await onRefresh();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleDeleteUser = async (id: number) => {
    setError(null);
    try {
      await api.del(`/api/users/${id}`);
      const res = await api.get<{ users: User[] }>('/api/users');
      setUsersList(res.users);
      await onRefresh();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const openTreeHistory = async (tree: TreeRecord) => {
    setError(null);
    setHistoryTree(tree);
    try {
      const res = await api.get<{ history: TreeMonitoringRecord[]; photos: TreePhoto[] }>(
        `/api/trees/${tree.id}/history`
      );
      setTreeHistory(res.history);
      setTreePhotos(res.photos);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleDownloadCarbonReport = async (format: 'pdf' | 'excel') => {
    setError(null);
    try {
      const token = getAuthToken();
      const endpoint =
        format === 'pdf' ? '/api/carbon/reports/export/pdf' : '/api/carbon/reports/export/excel';
      const res = await fetch(endpoint, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        const msg = await res.text();
        throw new Error(msg || `Failed to export carbon ${format.toUpperCase()} report.`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download =
        format === 'pdf'
          ? 'GreenTrack360_Carbon_Offset_Report.pdf'
          : 'GreenTrack360_Carbon_Offset_Report.xlsx';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const joinedDrivesList = useMemo(() => drives.filter((d) => d.joined), [drives]);
  const joinedDriveIds = useMemo(() => new Set(joinedDrivesList.map((d) => d.id)), [joinedDrivesList]);

  const volunteerTrees = useMemo(
    () => trees.filter((t) => joinedDriveIds.has(t.drive_id)),
    [trees, joinedDriveIds]
  );

  const volunteerSurvivalReports = useMemo(
    () => survivalReports.filter((r) => joinedDriveIds.has(r.drive_id) || r.volunteer_id === user?.id),
    [survivalReports, joinedDriveIds, user?.id]
  );

  const adminFilteredTrees = useMemo(() => {
    return trees.filter((t) => {
      if (filterDriveId && t.drive_id !== Number(filterDriveId)) return false;
      if (filterVolunteerId && t.volunteer_id !== Number(filterVolunteerId)) return false;
      if (filterSpecies && t.species !== filterSpecies) return false;
      if (filterCondition && t.current_condition !== filterCondition) return false;
      if (filterPlantationDate && t.planting_date !== filterPlantationDate) return false;
      if (filterMonitoringDate && t.last_monitored_date !== filterMonitoringDate) return false;
      return true;
    });
  }, [
    trees,
    filterDriveId,
    filterVolunteerId,
    filterSpecies,
    filterCondition,
    filterPlantationDate,
    filterMonitoringDate,
  ]);

  const adminFilteredSurvival = useMemo(() => {
    return survivalReports.filter((r) => {
      if (filterDriveId && r.drive_id !== Number(filterDriveId)) return false;
      if (filterVolunteerId && r.volunteer_id !== Number(filterVolunteerId)) return false;
      if (filterMonitoringDate && r.monitoring_date !== filterMonitoringDate) return false;
      return true;
    });
  }, [survivalReports, filterDriveId, filterVolunteerId, filterMonitoringDate]);

  if (!user) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-[var(--bd)] bg-[var(--card)] p-6 sm:p-8 space-y-5">
        <div className="flex items-center gap-1 rounded-lg bg-[var(--g1)] p-1">
          <button
            type="button"
            onClick={() => {
              setUserSelectedMode(true);
              setError(null);
              setAuthMode('login');
            }}
            className={`flex-1 rounded-md py-1.5 text-xs font-semibold cursor-pointer ${
              authMode === 'login' ? 'bg-[var(--card)] text-[var(--g7)] shadow-sm' : 'text-[var(--mu)]'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setUserSelectedMode(true);
              setError(null);
              setAuthMode('register');
            }}
            className={`flex-1 rounded-md py-1.5 text-xs font-semibold cursor-pointer ${
              authMode === 'register' ? 'bg-[var(--card)] text-[var(--g7)] shadow-sm' : 'text-[var(--mu)]'
            }`}
          >
            Create Volunteer
          </button>
          <button
            type="button"
            onClick={() => {
              setUserSelectedMode(true);
              setError(null);
              setAuthMode('create-admin');
            }}
            className={`flex-1 rounded-md py-1.5 text-xs font-semibold cursor-pointer ${
              authMode === 'create-admin' ? 'bg-[var(--card)] text-[var(--g7)] shadow-sm' : 'text-[var(--mu)]'
            }`}
          >
            Create Admin
          </button>
        </div>

        <div>
          <h1 className="text-xl font-bold text-[var(--tx)]">
            {authMode === 'create-admin'
              ? 'Create Admin Account'
              : authMode === 'register'
              ? 'Create Volunteer Account'
              : 'Sign In to GreenTrack 360'}
          </h1>
          <p className="mt-1 text-xs text-[var(--mu)]">
            {authMode === 'create-admin'
              ? 'Create an Administrator account to manage plantation drives, volunteers, and tree monitoring.'
              : authMode === 'register'
              ? 'Register as a volunteer to join plantation drives, plant trees, upload photos, and log tree health.'
              : 'Sign in with your Admin or Volunteer credentials.'}
          </p>
        </div>

        <form onSubmit={handleAuthSubmit} className="space-y-3">
          {(authMode === 'register' || authMode === 'create-admin') && (
            <div>
              <label className="block text-xs text-[var(--mu)] mb-1">Full Name</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Aarav Sharma"
                className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
              />
            </div>
          )}

          <div>
            <label className="block text-xs text-[var(--mu)] mb-1">Email Address</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@organization.org"
              className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs text-[var(--mu)] mb-1">Password (min 6 characters)</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
            />
          </div>

          {(authMode === 'register' || authMode === 'create-admin') && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">Phone (Optional)</label>
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">Organization</label>
                <input
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                  placeholder={authMode === 'create-admin' ? 'GreenTrack 360 HQ' : 'Eco Club'}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-xs"
                />
              </div>
            </div>
          )}

          {authMode === 'create-admin' && config?.bootstrapRequired && (
            <div>
              <label className="block text-xs text-[var(--mu)] mb-1">Admin Setup Passcode</label>
              <input
                type="password"
                required
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
              />
            </div>
          )}

          {error && <div className="text-xs font-medium text-red-600">{error}</div>}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-[var(--g7)] py-2.5 text-sm font-semibold text-white hover:brightness-110 disabled:opacity-50 cursor-pointer"
          >
            {submitting
              ? 'Processing...'
              : authMode === 'create-admin'
              ? 'Create Admin Account'
              : authMode === 'register'
              ? 'Create Volunteer Account'
              : 'Sign In'}
          </button>
        </form>
      </div>
    );
  }

  const joinedDrives = drives.filter((d) => d.joined);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[var(--g9)]">
            {user.role === 'admin' ? 'Admin Dashboard & Portal' : 'Volunteer Dashboard & Profile'}
          </h1>
          <p className="mt-1 text-sm text-[var(--mu)]">
            Signed in as <strong className="text-[var(--tx)]">{user.name}</strong> · Role:{' '}
            <span className="font-mono uppercase text-[var(--g7)]">{user.role}</span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('drives')}
            className="rounded-lg bg-[var(--g7)] px-4 py-2 text-xs font-semibold text-white hover:brightness-110 cursor-pointer"
          >
            {user.role === 'admin'
              ? 'Manage Plantation Drives & Tree Monitoring'
              : 'Available Plantation Drives & Tree Monitoring'}
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--bd)] px-4 py-2 text-xs font-semibold text-[var(--tx)] hover:bg-[var(--g1)] cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-lg border border-emerald-300 bg-[var(--g1)] px-4 py-2.5 text-xs font-medium text-[var(--g9)]">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-red-300 bg-red-50 dark:bg-red-950/30 px-4 py-2.5 text-xs font-medium text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Profile Settings */}
      <form onSubmit={handleSaveProfile} className="rounded-xl border border-[var(--bd)] bg-[var(--card)] p-5 space-y-4">
        <h2 className="text-base font-bold text-[var(--tx)]">Account Profile</h2>
        <div className="grid gap-3 sm:grid-cols-4">
          <div>
            <label className="block text-xs text-[var(--mu)] mb-1">Full Name</label>
            <input
              required
              value={profName}
              onChange={(e) => setProfName(e.target.value)}
              className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--mu)] mb-1">Phone</label>
            <input
              value={profPhone}
              onChange={(e) => setProfPhone(e.target.value)}
              className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--mu)] mb-1">Organization</label>
            <input
              value={profOrg}
              onChange={(e) => setProfOrg(e.target.value)}
              className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--mu)] mb-1">New Password (Optional)</label>
            <input
              type="password"
              value={profPassword}
              onChange={(e) => setProfPassword(e.target.value)}
              placeholder="Leave blank to keep"
              className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
            />
          </div>
        </div>
        <button
          type="submit"
          className="rounded-lg bg-[var(--g7)] px-4 py-2 text-xs font-semibold text-white hover:brightness-110 cursor-pointer"
        >
          Save Profile Changes
        </button>
      </form>

      {/* VOLUNTEER DASHBOARD: TREE MONITORING STATS, SURVIVAL UPDATES & JOINED DRIVES */}
      {user.role === 'volunteer' && (
        <div className="space-y-6">
          <TreeMonitoringStatsBar
            isAdmin={false}
            summary={monitoringSummary}
            joinedDrives={joinedDrivesList}
            onOpenSurvivalUpdate={(drv) => {
              if (joinedDrivesList.length === 0) {
                setError('Join a plantation drive first before updating tree survival counts.');
                return;
              }
              setSurvivalDriveId(drv?.id || joinedDrivesList[0].id);
              setShowSurvivalModal(true);
            }}
            onOpenAddTree={(drv) => {
              if (joinedDrivesList.length === 0) {
                setError('Join a plantation drive first before registering newly planted trees.');
                return;
              }
              setPreselectedDrive(drv || joinedDrivesList[0]);
              setShowAddTreeModal(true);
            }}
          />

          {/* Organisation Carbon Offset Summary */}
          {carbonSummary?.organisationSummary?.myOrganisation && (
            <div className="rounded-xl border border-[var(--bd)] bg-[var(--card)] p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div>
                <div className="font-bold text-sm text-[var(--tx)]">
                  Organisation Carbon Offset · {carbonSummary.organisationSummary.myOrganisation.organization}
                </div>
                <div className="mt-0.5 text-[var(--mu)]">
                  {carbonSummary.organisationSummary.myOrganisation.totalTreesPlanted} planted ·{' '}
                  {carbonSummary.organisationSummary.myOrganisation.aliveTrees} verified alive (deduplicated by Tree ID)
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="text-right font-mono font-bold text-[var(--g7)]">
                  Est. {carbonSummary.organisationSummary.myOrganisation.estimatedAnnualCo2Kg.toLocaleString()} kg CO₂/yr (
                  {carbonSummary.organisationSummary.myOrganisation.estimatedAnnualCo2Tonnes.toFixed(4)} t/yr)
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('carbon')}
                  className="rounded-lg border border-[var(--g7)] px-3 py-1.5 text-xs font-semibold text-[var(--g7)] hover:bg-[var(--g1)] cursor-pointer"
                >
                  Open Carbon Dashboard
                </button>
              </div>
            </div>
          )}

          <div className="rounded-xl border border-[var(--bd)] bg-[var(--card)] p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[var(--tx)]">My Joined Plantation Drives</h2>
              <button
                type="button"
                onClick={() => onNavigate('drives')}
                className="text-xs font-semibold text-[var(--g7)] hover:underline cursor-pointer"
              >
                Open Full Drives &amp; Monitoring Workspace
              </button>
            </div>
            {joinedDrives.length === 0 ? (
              <p className="text-sm text-[var(--mu)]">
                You have not joined any plantation drives yet. Visit Drives &amp; Trees to join a published drive!
              </p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {joinedDrives.map((d) => (
                  <div key={d.id} className="rounded-lg border border-[var(--bd)] p-3.5 text-xs space-y-2">
                    <div>
                      <div className="font-mono text-[var(--mu)]">
                        {d.drive_date} at {d.drive_time} · {d.status.toUpperCase()}
                      </div>
                      <div className="text-sm font-bold text-[var(--tx)]">{d.title}</div>
                      <div className="text-[var(--mu)]">
                        {d.location_name} · Target: {d.target_trees} trees · Monitored: {d.trees_monitored}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setPreselectedDrive(d);
                          setShowAddTreeModal(true);
                        }}
                        className="rounded-md bg-[var(--g7)] px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                      >
                        Register Tree
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSurvivalDriveId(d.id);
                          setShowSurvivalModal(true);
                        }}
                        className="rounded-md border border-[var(--g7)] px-2.5 py-1 text-[11px] font-semibold text-[var(--g7)] cursor-pointer"
                      >
                        Update Survival Status
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Volunteer Recent Survival Count Updates */}
          <div className="rounded-xl border border-[var(--bd)] bg-[var(--card)] p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[var(--tx)]">Drive Tree Survival Updates</h2>
              {joinedDrivesList.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSurvivalDriveId(joinedDrivesList[0].id);
                    setShowSurvivalModal(true);
                  }}
                  className="rounded-lg border border-[var(--g7)] px-3 py-1.5 text-xs font-semibold text-[var(--g7)] hover:bg-[var(--g1)] cursor-pointer"
                >
                  + Update Tree Survival Status
                </button>
              )}
            </div>
            {volunteerSurvivalReports.length === 0 ? (
              <p className="text-xs text-[var(--mu)]">
                No survival updates submitted yet for your joined drives.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--bd)] text-[var(--mu)]">
                      <th className="py-2 pr-3">Date</th>
                      <th className="py-2 pr-3">Drive</th>
                      <th className="py-2 pr-3 text-right">Planted</th>
                      <th className="py-2 pr-3 text-right">Alive</th>
                      <th className="py-2 pr-3 text-right">Dead</th>
                      <th className="py-2 pr-3 text-right">Attention</th>
                      <th className="py-2 pr-3 text-right">Unclassified</th>
                      <th className="py-2 pr-3">Notes</th>
                      <th className="py-2">Photo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {volunteerSurvivalReports.map((rep) => (
                      <tr key={rep.id} className="border-b border-[var(--bd)] last:border-b-0">
                        <td className="py-2 pr-3 font-mono whitespace-nowrap">{rep.monitoring_date}</td>
                        <td className="py-2 pr-3 font-semibold text-[var(--tx)]">{rep.drive_title}</td>
                        <td className="py-2 pr-3 text-right font-mono">{rep.total_trees_planted}</td>
                        <td className="py-2 pr-3 text-right font-mono text-[#15803d] font-semibold">{rep.total_trees_alive}</td>
                        <td className="py-2 pr-3 text-right font-mono text-[#dc2626] font-semibold">{rep.total_trees_dead}</td>
                        <td className="py-2 pr-3 text-right font-mono text-[#d97706] font-semibold">
                          {rep.total_trees_needing_attention}
                        </td>
                        <td className="py-2 pr-3 text-right font-mono text-[var(--mu)]">{rep.unclassified_trees}</td>
                        <td className="py-2 pr-3 text-[var(--mu)]">{rep.notes || '—'}</td>
                        <td className="py-2">
                          {rep.photo_url ? (
                            <a href={rep.photo_url} target="_blank" rel="noopener noreferrer">
                              <img
                                src={rep.photo_url}
                                alt="Survival update"
                                referrerPolicy="no-referrer"
                                className="h-8 w-10 rounded object-cover border border-[var(--bd)]"
                              />
                            </a>
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Volunteer Registered / Monitored Trees */}
          {volunteerTrees.length > 0 && (
            <div className="rounded-xl border border-[var(--bd)] bg-[var(--card)] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-[var(--tx)]">Monitored Trees in Joined Drives ({volunteerTrees.length})</h2>
                <button
                  type="button"
                  onClick={() => onNavigate('drives')}
                  className="text-xs font-semibold text-[var(--g7)] hover:underline cursor-pointer"
                >
                  Open Drives &amp; Tree Monitoring
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {volunteerTrees.map((t) => (
                  <div key={t.id} className="rounded-lg border border-[var(--bd)] p-3 text-xs flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="font-mono text-[var(--mu)]">
                        {t.tree_uid} · <strong className="text-[var(--g7)]">{t.current_condition}</strong>
                      </div>
                      <div className="font-bold text-sm text-[var(--tx)]">{t.tree_name}</div>
                      <div className="text-[var(--mu)]">
                        {t.species} · {t.drive_title} · Planted {t.planting_date}
                      </div>
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => openTreeHistory(t)}
                          className="inline-flex items-center gap-1 rounded border border-[var(--bd)] px-2 py-1 text-[11px] font-semibold cursor-pointer"
                        >
                          <History className="h-3 w-3" />
                          History ({t.monitoring_count})
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenPublicTree(t.tree_uid)}
                          className="inline-flex items-center gap-1 rounded border border-[var(--g7)] px-2 py-1 text-[11px] font-semibold text-[var(--g7)] cursor-pointer"
                        >
                          <QrCode className="h-3 w-3" />
                          Public Passport
                        </button>
                      </div>
                    </div>
                    {(t.latest_photo_url || t.photo_url) && (
                      <img
                        src={t.latest_photo_url || t.photo_url || ''}
                        alt={t.tree_name}
                        referrerPolicy="no-referrer"
                        className="h-14 w-16 rounded object-cover border border-[var(--bd)] shrink-0"
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ADMIN TREE MONITORING & SURVIVAL MANAGEMENT */}
      {user.role === 'admin' && (
        <div className="space-y-5">
          <TreeMonitoringStatsBar
            isAdmin={true}
            summary={monitoringSummary}
            joinedDrives={drives}
            onOpenSurvivalUpdate={() => {
              if (drives.length > 0) {
                setSurvivalDriveId(drives[0].id);
                setShowSurvivalModal(true);
              }
            }}
            onOpenAddTree={() => {
              if (drives.length > 0) {
                setPreselectedDrive(drives[0]);
                setShowAddTreeModal(true);
              }
            }}
          />

          {/* Admin Carbon Offset Summary & Report Downloads */}
          {carbonSummary && (
            <div className="rounded-xl border border-[var(--bd)] bg-[var(--card)] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-[var(--tx)] flex items-center gap-2">
                    <Leaf className="h-4 w-4 text-[var(--g7)]" />
                    Carbon Offset Estimate Overview (Verified Living Trees Only)
                  </h2>
                  <p className="text-xs text-[var(--mu)]">
                    Estimated using Admin-configured species/age assumptions (not a certified carbon credit).
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleDownloadCarbonReport('pdf')}
                    className="inline-flex items-center gap-1 rounded-lg bg-[var(--g7)] px-3 py-1.5 text-xs font-semibold text-white hover:brightness-110 cursor-pointer"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    Carbon PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadCarbonReport('excel')}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--g7)] px-3 py-1.5 text-xs font-semibold text-[var(--g7)] hover:bg-[var(--g1)] cursor-pointer"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                    Carbon Excel
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('carbon')}
                    className="rounded-lg border border-[var(--bd)] px-3 py-1.5 text-xs font-semibold text-[var(--tx)] hover:bg-[var(--g1)] cursor-pointer"
                  >
                    Configure Rates &amp; Details
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
                <div className="rounded-lg border border-[var(--bd)] bg-[var(--bg)] p-3">
                  <div className="text-[11px] text-[var(--mu)]">Planted</div>
                  <div className="text-lg font-bold font-mono">{carbonSummary.summary.totalTreesPlanted}</div>
                </div>
                <div className="rounded-lg border border-[var(--bd)] bg-[var(--bg)] p-3">
                  <div className="text-[11px] text-[var(--mu)]">Verified Alive</div>
                  <div className="text-lg font-bold font-mono text-[#15803d]">{carbonSummary.summary.aliveTrees}</div>
                </div>
                <div className="rounded-lg border border-[var(--bd)] bg-[var(--bg)] p-3">
                  <div className="text-[11px] text-[var(--mu)]">Needs Attention</div>
                  <div className="text-lg font-bold font-mono text-[#d97706]">{carbonSummary.summary.needsAttentionTrees}</div>
                </div>
                <div className="rounded-lg border border-[var(--bd)] bg-[var(--bg)] p-3">
                  <div className="text-[11px] text-[var(--mu)]">Not Surviving</div>
                  <div className="text-lg font-bold font-mono text-[#dc2626]">{carbonSummary.summary.notSurvivingTrees}</div>
                </div>
                <div className="rounded-lg border border-[var(--g7)]/40 bg-[var(--g1)]/60 p-3">
                  <div className="text-[11px] text-[var(--g9)]">Annual CO₂ (kg)</div>
                  <div className="text-lg font-bold font-mono text-[var(--g7)]">
                    {carbonSummary.summary.estimatedAnnualCo2Kg.toLocaleString()} kg
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--g7)]/40 bg-[var(--g1)]/60 p-3">
                  <div className="text-[11px] text-[var(--g9)]">Annual CO₂ (t)</div>
                  <div className="text-lg font-bold font-mono text-[var(--g7)]">
                    {carbonSummary.summary.estimatedAnnualCo2Tonnes.toFixed(3)} t
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="rounded-xl border border-[var(--bd)] bg-[var(--card)] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-[var(--tx)]">Tree Monitoring &amp; Survival Records (All Drives)</h2>
                <p className="text-xs text-[var(--mu)]">
                  Filter by plantation drive, volunteer, species, condition, plantation date, or monitoring date.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setFilterDriveId('');
                  setFilterVolunteerId('');
                  setFilterSpecies('');
                  setFilterCondition('');
                  setFilterPlantationDate('');
                  setFilterMonitoringDate('');
                }}
                className="text-xs font-semibold text-[var(--g7)] hover:underline cursor-pointer"
              >
                Reset Filters
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <select
                value={filterDriveId}
                onChange={(e) => setFilterDriveId(e.target.value)}
                className="rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-2.5 py-2 text-xs"
              >
                <option value="">All Drives</option>
                {drives.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title}
                  </option>
                ))}
              </select>
              <select
                value={filterVolunteerId}
                onChange={(e) => setFilterVolunteerId(e.target.value)}
                className="rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-2.5 py-2 text-xs"
              >
                <option value="">All Volunteers</option>
                {(monitoringSummary?.volunteers || []).map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
              <select
                value={filterSpecies}
                onChange={(e) => setFilterSpecies(e.target.value)}
                className="rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-2.5 py-2 text-xs"
              >
                <option value="">All Species</option>
                {Object.keys(SPECIES_RATES).map((sp) => (
                  <option key={sp} value={sp}>
                    {sp}
                  </option>
                ))}
              </select>
              <select
                value={filterCondition}
                onChange={(e) => setFilterCondition(e.target.value)}
                className="rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-2.5 py-2 text-xs"
              >
                <option value="">All Conditions</option>
                <option value="Healthy">Healthy</option>
                <option value="Needs Attention">Needs Attention</option>
                <option value="Not Surviving">Not Surviving</option>
              </select>
              <input
                type="date"
                title="Plantation Date"
                value={filterPlantationDate}
                onChange={(e) => setFilterPlantationDate(e.target.value)}
                className="rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-2.5 py-2 text-xs"
              />
              <input
                type="date"
                title="Monitoring Date"
                value={filterMonitoringDate}
                onChange={(e) => setFilterMonitoringDate(e.target.value)}
                className="rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-2.5 py-2 text-xs"
              />
            </div>

            {adminFilteredSurvival.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--mu)]">
                  Submitted Drive Survival Updates ({adminFilteredSurvival.length})
                </h3>
                <div className="overflow-x-auto rounded-lg border border-[var(--bd)]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[var(--bg)]">
                      <tr className="border-b border-[var(--bd)] text-[var(--mu)]">
                        <th className="px-3 py-2">Date</th>
                        <th className="px-3 py-2">Drive</th>
                        <th className="px-3 py-2">Volunteer</th>
                        <th className="px-3 py-2 text-right">Planted</th>
                        <th className="px-3 py-2 text-right">Alive</th>
                        <th className="px-3 py-2 text-right">Dead</th>
                        <th className="px-3 py-2 text-right">Attention</th>
                        <th className="px-3 py-2 text-right">Unclassified</th>
                        <th className="px-3 py-2">Notes</th>
                        <th className="px-3 py-2">Photo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {adminFilteredSurvival.map((rep) => (
                        <tr key={rep.id} className="border-b border-[var(--bd)] last:border-b-0">
                          <td className="px-3 py-2 font-mono whitespace-nowrap">{rep.monitoring_date}</td>
                          <td className="px-3 py-2 font-semibold">{rep.drive_title}</td>
                          <td className="px-3 py-2 text-[var(--mu)]">{rep.volunteer_name}</td>
                          <td className="px-3 py-2 text-right font-mono">{rep.total_trees_planted}</td>
                          <td className="px-3 py-2 text-right font-mono text-[#15803d] font-semibold">{rep.total_trees_alive}</td>
                          <td className="px-3 py-2 text-right font-mono text-[#dc2626] font-semibold">{rep.total_trees_dead}</td>
                          <td className="px-3 py-2 text-right font-mono text-[#d97706] font-semibold">
                            {rep.total_trees_needing_attention}
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-[var(--mu)]">{rep.unclassified_trees}</td>
                          <td className="px-3 py-2 text-[var(--mu)]">{rep.notes || '—'}</td>
                          <td className="px-3 py-2">
                            {rep.photo_url ? (
                              <a href={rep.photo_url} target="_blank" rel="noopener noreferrer">
                                <img
                                  src={rep.photo_url}
                                  alt="Survival evidence"
                                  referrerPolicy="no-referrer"
                                  className="h-8 w-10 rounded object-cover border border-[var(--bd)]"
                                />
                              </a>
                            ) : (
                              '—'
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--mu)]">
                Individual Monitored Trees ({adminFilteredTrees.length})
              </h3>
              {adminFilteredTrees.length === 0 ? (
                <p className="text-xs text-[var(--mu)] py-2">No tree records match the selected filters.</p>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-[var(--bd)]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[var(--bg)]">
                      <tr className="border-b border-[var(--bd)] text-[var(--mu)]">
                        <th className="px-3 py-2">Tree ID &amp; Name</th>
                        <th className="px-3 py-2">Species</th>
                        <th className="px-3 py-2">Drive</th>
                        <th className="px-3 py-2">Volunteer</th>
                        <th className="px-3 py-2">Condition</th>
                        <th className="px-3 py-2">Dates</th>
                        <th className="px-3 py-2">Photo</th>
                        <th className="px-3 py-2 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {adminFilteredTrees.map((t) => (
                        <tr key={t.id} className="border-b border-[var(--bd)] last:border-b-0">
                          <td className="px-3 py-2">
                            <div className="font-mono text-[var(--mu)]">{t.tree_uid}</div>
                            <div className="font-semibold text-[var(--tx)]">{t.tree_name}</div>
                          </td>
                          <td className="px-3 py-2">{t.species}</td>
                          <td className="px-3 py-2">{t.drive_title}</td>
                          <td className="px-3 py-2 text-[var(--mu)]">{t.added_by_name || 'Field Steward'}</td>
                          <td className="px-3 py-2 font-semibold">{t.current_condition}</td>
                          <td className="px-3 py-2 font-mono text-[var(--mu)]">
                            Planted: {t.planting_date}
                            <br />
                            Monitored: {t.last_monitored_date || t.planting_date}
                          </td>
                          <td className="px-3 py-2">
                            {(t.latest_photo_url || t.photo_url) ? (
                              <img
                                src={t.latest_photo_url || t.photo_url || ''}
                                alt={t.tree_name}
                                referrerPolicy="no-referrer"
                                className="h-9 w-12 rounded object-cover border border-[var(--bd)]"
                              />
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="px-3 py-2 text-right whitespace-nowrap space-x-1">
                            <button
                              type="button"
                              onClick={() => openTreeHistory(t)}
                              className="rounded border border-[var(--bd)] px-2 py-1 text-[11px] font-semibold hover:bg-[var(--g1)] cursor-pointer"
                            >
                              History ({t.monitoring_count})
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenPublicTree(t.tree_uid)}
                              className="inline-flex items-center gap-1 rounded border border-[var(--g7)] px-2 py-1 text-[11px] font-semibold text-[var(--g7)] hover:bg-[var(--g1)] cursor-pointer"
                            >
                              <ExternalLink className="h-3 w-3" />
                              QR Page
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Admin User Management (Strictly Admin & Volunteer) */}
      {user.role === 'admin' && (
        <div className="rounded-xl border border-[var(--bd)] bg-[var(--card)] p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-[var(--g7)]" />
              <h2 className="text-base font-bold text-[var(--tx)]">Create Admin / Volunteer Account &amp; User Management</h2>
            </div>
            <button
              type="button"
              onClick={() => setNewUserRole('admin')}
              className="rounded-lg border border-[var(--g7)] px-3 py-1.5 text-xs font-semibold text-[var(--g7)] hover:bg-[var(--g1)] cursor-pointer"
            >
              Preset Role: Admin
            </button>
          </div>

          <form onSubmit={handleCreateUser} className="grid gap-3 rounded-lg border border-[var(--bd)] p-4 sm:grid-cols-5 items-end">
            <div>
              <label className="block text-xs text-[var(--mu)] mb-1">Name</label>
              <input
                required
                value={newUserName}
                onChange={(e) => setNewUserName(e.target.value)}
                placeholder="Priya Nair"
                className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--mu)] mb-1">Email</label>
              <input
                type="email"
                required
                value={newUserEmail}
                onChange={(e) => setNewUserEmail(e.target.value)}
                placeholder="priya@greentrack.org"
                className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--mu)] mb-1">Temp Password</label>
              <input
                type="password"
                required
                minLength={6}
                value={newUserPassword}
                onChange={(e) => setNewUserPassword(e.target.value)}
                className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--mu)] mb-1">Role</label>
              <select
                value={newUserRole}
                onChange={(e) => setNewUserRole(e.target.value as Role)}
                className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-xs"
              >
                <option value="volunteer">Volunteer</option>
                <option value="admin">Admin</option>
              </select>
            </div>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--g7)] px-3 py-2 text-xs font-semibold text-white hover:brightness-110 cursor-pointer"
            >
              <UserPlus className="h-3.5 w-3.5" />
              {newUserRole === 'admin' ? 'Create Admin' : 'Create Volunteer'}
            </button>
          </form>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--bd)] text-[var(--mu)]">
                  <th className="py-2 pr-3">Name</th>
                  <th className="py-2 pr-3">Email</th>
                  <th className="py-2 pr-3">Role</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {usersList.map((u) => (
                  <tr key={u.id} className="border-b border-[var(--bd)]">
                    <td className="py-2.5 pr-3 font-semibold text-[var(--tx)]">{u.name}</td>
                    <td className="py-2.5 pr-3 text-[var(--mu)]">{u.email}</td>
                    <td className="py-2.5 pr-3">
                      {u.id !== user.id ? (
                        <select
                          value={u.role}
                          onChange={(e) => handleUpdateUser(u.id, { role: e.target.value as Role })}
                          className="rounded border border-[var(--bd)] bg-[var(--bg)] px-2 py-1 text-xs"
                        >
                          <option value="volunteer">volunteer</option>
                          <option value="admin">admin</option>
                        </select>
                      ) : (
                        <span className="font-mono uppercase">{u.role}</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3">
                      <span className={u.status === 'suspended' ? 'text-red-600 font-semibold' : 'text-[var(--g7)]'}>
                        {u.status || 'active'}
                      </span>
                    </td>
                    <td className="py-2.5 text-right whitespace-nowrap">
                      {u.id !== user.id && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateUser(u.id, { status: u.status === 'suspended' ? 'active' : 'suspended' })
                            }
                            className="rounded border border-[var(--bd)] px-2.5 py-1 text-xs font-medium hover:bg-[var(--g1)] mr-1 cursor-pointer"
                          >
                            {u.status === 'suspended' ? 'Activate' : 'Suspend'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteUser(u.id)}
                            className="rounded border border-red-300 px-2 py-1 text-xs text-red-600 hover:bg-red-50 cursor-pointer"
                            title="Delete user"
                          >
                            <Trash2 className="h-3 w-3 inline" />
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* REGISTER NEWLY PLANTED TREE MODAL */}
      {showAddTreeModal && (
        <RegisterTreeModal
          drives={user.role === 'admin' ? drives : joinedDrivesList}
          initialDrive={preselectedDrive}
          onClose={() => setShowAddTreeModal(false)}
          onSuccess={async (tree) => {
            setNotice(`Registered tree ${tree.tree_uid} (${tree.tree_name}) with QR passport!`);
            await onRefresh();
          }}
          onOpenPublicTree={(uid) => {
            setShowAddTreeModal(false);
            onOpenPublicTree(uid);
          }}
        />
      )}

      {/* UPDATE TREE SURVIVAL STATUS MODAL */}
      {showSurvivalModal && (
        <SurvivalUpdateModal
          drives={user.role === 'admin' ? drives : joinedDrivesList}
          initialDriveId={survivalDriveId}
          onClose={() => setShowSurvivalModal(false)}
          onSuccess={async (rep) => {
            setShowSurvivalModal(false);
            setNotice(
              `Saved survival update for ${rep.drive_title}: ${rep.total_trees_alive} alive, ${rep.total_trees_dead} dead, ${rep.total_trees_needing_attention} needing attention (${rep.total_trees_planted} planted).`
            );
            await onRefresh();
          }}
        />
      )}

      {/* TREE MONITORING HISTORY MODAL */}
      {historyTree && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-2xl rounded-xl border border-[var(--bd)] bg-[var(--card)] p-6 space-y-4 max-h-[88vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-[var(--tx)]">
                  Monitoring History · {historyTree.tree_name}
                </h3>
                <p className="text-xs font-mono text-[var(--mu)]">
                  {historyTree.tree_uid} · {historyTree.species}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryTree(null)}
                className="rounded-lg border border-[var(--bd)] px-3 py-1.5 text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>

            {treePhotos.length > 0 && (
              <div className="grid gap-3 sm:grid-cols-2">
                {treePhotos.map((p) => (
                  <div key={p.id} className="overflow-hidden rounded-lg border border-[var(--bd)]">
                    <img
                      src={p.photo_url}
                      alt={p.caption || historyTree.tree_name}
                      referrerPolicy="no-referrer"
                      className="aspect-[4/3] w-full object-cover"
                    />
                    <div className="p-2 text-xs text-[var(--mu)]">
                      {p.caption} {p.uploader_name ? `· ${p.uploader_name}` : ''}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-2.5">
              {treeHistory.map((h) => (
                <div key={h.id} className="rounded-lg border border-[var(--bd)] p-3 text-xs space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono">
                    <span className="font-semibold text-[var(--tx)]">
                      {h.monitoring_date} · {h.tree_condition}
                    </span>
                    <span className="text-[var(--mu)]">
                      Volunteer #{h.volunteer_id || '—'} ({h.volunteer_name || 'Field Steward'})
                    </span>
                  </div>
                  <p className="text-sm text-[var(--tx)]">{h.observations || h.notes}</p>
                  {h.maintenance_notes && (
                    <p className="text-xs text-[var(--mu)]">Maintenance: {h.maintenance_notes}</p>
                  )}
                  {h.photograph_url && (
                    <img
                      src={h.photograph_url}
                      alt="Monitoring evidence"
                      referrerPolicy="no-referrer"
                      className="mt-1 h-24 w-36 rounded object-cover border border-[var(--bd)]"
                    />
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
