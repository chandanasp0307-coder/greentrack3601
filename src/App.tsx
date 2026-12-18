import React, { useCallback, useEffect, useState } from 'react';
import { api, getAuthToken, setAuthToken } from './api';
import {
  CarbonSummaryData,
  DashboardData,
  FeedbackItem,
  LocationSite,
  MonitoringSummary,
  PhotoItem,
  PlantationDrive,
  PlantationRecord,
  PublicConfig,
  SurvivalReport,
  TreeRecord,
  User,
} from './types';
import { HomePage } from './pages/HomePage';
import { DashboardPage } from './pages/DashboardPage';
import { PlantationDrivesPage } from './pages/PlantationDrivesPage';
import { PlantationsHealthCarbonPage } from './pages/PlantationsHealthCarbonPage';
import { ReportsPage } from './pages/ReportsPage';
import { PublicTreePage } from './pages/PublicTreePage';
import { VolunteerManagementPage } from './pages/VolunteerManagementPage';
import { PortalSettingsViews } from './pages/PortalSettingsViews';
import { AuthViews } from './components/AuthViews';
import { LiveMap } from './components/LiveMap';
import { ToastProvider } from './components/ToastContext';
import { AppShell, AppTab } from './components/AppShell';
import urbanForestImg from './assets/images/urban_forest_growth_1797397338884.jpg';

function readTreeUidFromUrl(): string | null {
  const params = new URLSearchParams(window.location.search);
  const qTree = params.get('tree');
  if (qTree) return qTree.trim();
  const match = window.location.pathname.match(/^\/trees\/([^/]+)$/);
  return match ? decodeURIComponent(match[1]) : null;
}

export default function App() {
  const [tab, setTab] = useState<AppTab>('home');
  const [dark, setDark] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('gt360_theme') === 'dark';
    } catch {
      return false;
    }
  });
  const [publicTreeUid, setPublicTreeUid] = useState<string | null>(() => readTreeUidFromUrl());

  const [user, setUser] = useState<User | null>(null);
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [locations, setLocations] = useState<LocationSite[]>([]);
  const [drives, setDrives] = useState<PlantationDrive[]>([]);
  const [trees, setTrees] = useState<TreeRecord[]>([]);
  const [monitoringSummary, setMonitoringSummary] = useState<MonitoringSummary | null>(null);
  const [survivalReports, setSurvivalReports] = useState<SurvivalReport[]>([]);
  const [carbonSummary, setCarbonSummary] = useState<CarbonSummaryData | null>(null);
  const [records, setRecords] = useState<PlantationRecord[]>([]);
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  const [feedback, setFeedback] = useState<FeedbackItem[]>([]);
  const [volunteersList, setVolunteersList] = useState<User[]>([]);
  const [selectedMapLocationId, setSelectedMapLocationId] = useState<number | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    try {
      window.localStorage.setItem('gt360_theme', dark ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [dark]);

  useEffect(() => {
    const onPopState = () => {
      setPublicTreeUid(readTreeUidFromUrl());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const loadAllData = useCallback(async (roleHint?: User['role']) => {
    const [cfg, dash, locs, drvs, trs, monSum, survReps, carbSum, recs, phs, fbs] = await Promise.all([
      api.get<PublicConfig>('/api/config/public'),
      api.get<DashboardData>('/api/dashboard'),
      api.get<{ locations: LocationSite[] }>('/api/locations'),
      api.get<{ drives: PlantationDrive[] }>('/api/drives'),
      api.get<{ trees: TreeRecord[] }>('/api/trees'),
      api.get<MonitoringSummary>('/api/monitoring/summary'),
      api.get<{ reports: SurvivalReport[] }>('/api/survival-reports'),
      api.get<CarbonSummaryData>('/api/carbon/summary'),
      api.get<{ records: PlantationRecord[] }>('/api/plantations'),
      api.get<{ photos: PhotoItem[] }>('/api/photos'),
      api.get<{ feedback: FeedbackItem[] }>('/api/feedback'),
    ]);
    setConfig(cfg);
    setDashboard(dash);
    setLocations(locs.locations);
    setDrives(drvs.drives);
    setTrees(trs.trees);
    setMonitoringSummary(monSum);
    setSurvivalReports(survReps.reports);
    setCarbonSummary(carbSum);
    setRecords(recs.records);
    setPhotos(phs.photos);
    setFeedback(fbs.feedback);

    if (roleHint === 'admin') {
      api
        .get<{ users: User[] }>('/api/users')
        .then((res) => setVolunteersList(res.users || []))
        .catch(() => {});
    } else if (roleHint !== undefined) {
      setVolunteersList([]);
    }
  }, []);

  useEffect(() => {
    const bootstrap = async () => {
      let signedUser: User | null = null;
      const token = getAuthToken();
      if (token) {
        try {
          const me = await api.get<{ user: User }>('/api/auth/me');
          if (me?.user) {
            signedUser = me.user;
            setUser(me.user);
            setTab((curr) => (curr === 'home' ? 'dashboard' : curr));
          }
        } catch {
          setAuthToken(null);
          setUser(null);
        }
      }
      await loadAllData(signedUser?.role);
    };
    bootstrap().catch((err) => console.error('Initial load error:', err));
  }, [loadAllData]);

  const navigate = (next: string) => {
    if (publicTreeUid) {
      setPublicTreeUid(null);
      window.history.pushState({}, '', '/');
    }
    setTab(next as AppTab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openPublicTree = (treeUid: string) => {
    setPublicTreeUid(treeUid);
    window.history.pushState({}, '', `/?tree=${encodeURIComponent(treeUid)}`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const closePublicTree = () => {
    setPublicTreeUid(null);
    window.history.pushState({}, '', '/');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleViewOnMap = (locationId: number) => {
    setSelectedMapLocationId(locationId);
    navigate('map');
  };

  const handleAuthSuccess = async (signedInUser: User, token: string) => {
    setAuthToken(token);
    setUser(signedInUser);
    await loadAllData(signedInUser.role);
    if (tab === 'auth' || tab === 'home') {
      let preferred: AppTab = 'dashboard';
      try {
        const stored = window.localStorage.getItem('gt360_default_landing') as AppTab | null;
        if (stored && ['dashboard', 'drives', 'monitoring', 'carbon'].includes(stored)) {
          preferred = stored;
        }
      } catch {
        // ignore
      }
      navigate(preferred);
    }
  };

  const handleLogout = () => {
    setAuthToken(null);
    setUser(null);
    setVolunteersList([]);
    loadAllData().catch(() => {});
    navigate('home');
  };

  const refreshAll = useCallback(() => loadAllData(user?.role), [loadAllData, user?.role]);

  return (
    <ToastProvider>
      <AppShell
        user={user}
        activeTab={tab}
        publicTreeUid={publicTreeUid}
        dark={dark}
        onToggleDark={() => setDark((d) => !d)}
        onNavigate={(next) => navigate(next)}
        onLogout={handleLogout}
        drives={drives}
        trees={trees}
        locations={locations}
        volunteers={volunteersList}
        onSelectMapLocation={handleViewOnMap}
        onOpenPublicTree={openPublicTree}
      >
        {publicTreeUid ? (
          <PublicTreePage treeUid={publicTreeUid} onBack={closePublicTree} />
        ) : (
          <>
            {tab === 'home' && (
              <HomePage
                dashboard={dashboard}
                carbonSummary={carbonSummary}
                drives={drives}
                user={user}
                onNavigate={navigate}
              />
            )}

            {tab === 'dashboard' && (
              <DashboardPage
                user={user}
                dashboard={dashboard}
                carbonSummary={carbonSummary}
                locations={locations}
                drives={drives}
                trees={trees}
                photos={photos}
                onNavigate={navigate}
              />
            )}

            {(tab === 'drives' || tab === 'monitoring') && (
              <PlantationDrivesPage
                user={user}
                locations={locations}
                drives={drives}
                trees={trees}
                monitoringSummary={monitoringSummary}
                survivalReports={survivalReports}
                feedback={feedback}
                initialSubTab={tab === 'monitoring' ? 'monitoring' : 'drives'}
                onRefresh={refreshAll}
                onViewOnMap={handleViewOnMap}
                onRequireLogin={() => navigate('auth')}
                onOpenPublicTree={openPublicTree}
              />
            )}

            {tab === 'volunteers' && user?.role === 'admin' && (
              <VolunteerManagementPage currentUser={user} onRefresh={refreshAll} />
            )}

            {tab === 'plantations' && (
              <PlantationsHealthCarbonPage
                mode="plantations"
                user={user}
                records={records}
                locations={locations}
                drives={drives}
                carbonSummary={carbonSummary}
                onRefresh={refreshAll}
              />
            )}

            {tab === 'carbon' && (
              <PlantationsHealthCarbonPage
                mode="carbon"
                user={user}
                records={records}
                locations={locations}
                drives={drives}
                carbonSummary={carbonSummary}
                onRefresh={refreshAll}
              />
            )}

            {tab === 'map' && (
              <div className="space-y-4 animate-fade-up">
                <section className="relative overflow-hidden rounded-3xl border border-[var(--bd)] shadow-lg">
                  <img
                    src={urbanForestImg}
                    alt="Forest plantation geography"
                    className="absolute inset-0 h-full w-full object-cover object-center"
                  />
                  <div className="absolute inset-0 bg-gradient-to-r from-[#072614]/92 via-[#14532d]/82 to-[#059669]/72" />
                  <div className="relative z-10 p-6 sm:p-7 flex flex-wrap items-center justify-between gap-4">
                    <div className="text-white">
                      <span className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#a7f3d0] font-semibold">
                        Geospatial Monitoring
                      </span>
                      <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
                        Live Plantation Map &amp; GPS
                      </h1>
                      <p className="mt-1 text-sm text-emerald-100/90">
                        Explore exact plantation locations, saved GPS coordinates, Google Maps links, and turn-by-turn directions.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('drives')}
                      className="rounded-xl border border-white/25 bg-white/10 backdrop-blur-md px-4 py-2 text-xs font-semibold text-white hover:bg-white/20 transition whitespace-nowrap cursor-pointer"
                    >
                      Manage Drives &amp; Locations
                    </button>
                  </div>
                </section>
                <LiveMap
                  locations={locations}
                  drives={drives}
                  selectedLocationId={selectedMapLocationId}
                  onSelectLocation={(loc) => setSelectedMapLocationId(loc.id)}
                  heightClass="h-[520px]"
                />
              </div>
            )}

            {tab === 'reports' && (
              <ReportsPage
                user={user}
                config={config}
                drives={drives}
                locations={locations}
                photos={photos}
                dashboard={dashboard}
                carbonSummary={carbonSummary}
                survivalReports={survivalReports}
              />
            )}

            {(tab === 'notifications' || tab === 'profile' || tab === 'settings') && user && (
              <PortalSettingsViews
                mode={tab}
                user={user}
                config={config}
                dark={dark}
                onToggleDark={() => setDark((d) => !d)}
                onAuthSuccess={handleAuthSuccess}
                onNavigate={navigate}
              />
            )}

            {tab === 'auth' && !user && (
              <AuthViews config={config} onAuthSuccess={handleAuthSuccess} />
            )}
          </>
        )}
      </AppShell>
    </ToastProvider>
  );
}
