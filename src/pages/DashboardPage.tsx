import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Filter,
  HeartPulse,
  Leaf,
  MapPin,
  Sprout,
  Trees,
  Users,
} from 'lucide-react';
import { api } from '../api';
import {
  CarbonSummaryData,
  DashboardData,
  LocationSite,
  NotificationItem,
  PhotoItem,
  PlantationDrive,
  TreeRecord,
  User,
} from '../types';
import { BarChart, DonutBreakdownChart, HealthDistributionBar, LineTrendChart } from '../components/Charts';
import { LiveMap } from '../components/LiveMap';
import { AnimatedNumber } from '../components/AnimatedNumber';
import { KpiGridSkeleton } from '../components/Skeletons';
import canopyBannerImg from '../assets/images/dashboard_canopy_aerial_1797574509551.jpg';

interface DashboardPageProps {
  user?: User | null;
  dashboard: DashboardData | null;
  carbonSummary?: CarbonSummaryData | null;
  locations: LocationSite[];
  drives: PlantationDrive[];
  trees?: TreeRecord[];
  photos?: PhotoItem[];
  onNavigate: (tab: string) => void;
}

type DatePreset = 'all' | '30d' | '90d' | 'year' | 'custom';

export function DashboardPage({
  user,
  dashboard,
  carbonSummary,
  locations,
  drives,
  trees = [],
  photos = [],
  onNavigate,
}: DashboardPageProps) {
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [recentActivity, setRecentActivity] = useState<NotificationItem[]>([]);

  useEffect(() => {
    if (!user) {
      setRecentActivity([]);
      return;
    }
    api
      .get<{ notifications: NotificationItem[] }>('/api/notifications')
      .then((res) => setRecentActivity(res.notifications || []))
      .catch(() => {});
  }, [user, drives.length, trees.length]);

  const dateBounds = useMemo(() => {
    const today = new Date();
    const toIso = (d: Date) => d.toISOString().slice(0, 10);
    if (datePreset === '30d') {
      const from = new Date(today);
      from.setDate(from.getDate() - 30);
      return { from: toIso(from), to: toIso(today) };
    }
    if (datePreset === '90d') {
      const from = new Date(today);
      from.setDate(from.getDate() - 90);
      return { from: toIso(from), to: toIso(today) };
    }
    if (datePreset === 'year') {
      return { from: `${today.getFullYear()}-01-01`, to: `${today.getFullYear()}-12-31` };
    }
    if (datePreset === 'custom') {
      return { from: customFrom, to: customTo };
    }
    return { from: '', to: '' };
  }, [datePreset, customFrom, customTo]);

  const inRange = (dateStr?: string | null) => {
    if (!dateBounds.from && !dateBounds.to) return true;
    const d = String(dateStr || '').slice(0, 10);
    if (!d) return true;
    if (dateBounds.from && d < dateBounds.from) return false;
    if (dateBounds.to && d > dateBounds.to) return false;
    return true;
  };

  const filteredDrives = useMemo(
    () => drives.filter((d) => inRange(d.drive_date)),
    [drives, dateBounds]
  );

  const filteredTrees = useMemo(
    () => trees.filter((t) => inRange(t.planting_date)),
    [trees, dateBounds]
  );

  if (!dashboard) {
    return (
      <div className="space-y-6">
        <div className="h-44 animate-pulse rounded-3xl border border-[var(--bd)] bg-[var(--card)]" />
        <KpiGridSkeleton count={6} />
      </div>
    );
  }

  const { stats, healthBreakdown, driveProgress, monthlyPlantations, yearlyCarbon, survivalBySite } = dashboard;
  const filteredDriveProgress = driveProgress.filter((dp) => inRange(dp.drive_date));
  const upcomingDrives = drives
    .filter((d) => d.status === 'published')
    .sort((a, b) => a.drive_date.localeCompare(b.drive_date))
    .slice(0, 4);

  // =========================
  // VOLUNTEER PERSONAL DASHBOARD
  // =========================
  if (user?.role === 'volunteer') {
    const joinedDrives = filteredDrives.filter((d) => d.joined);
    const availableDrives = filteredDrives.filter((d) => !d.joined && d.status === 'published');
    const myTrees = filteredTrees.filter((t) => Number(t.volunteer_id) === Number(user.id));
    const myHealthy = myTrees.filter((t) => t.current_condition === 'Healthy').length;
    const myAttention = myTrees.filter((t) => t.current_condition === 'Needs Attention').length;
    const myDead = myTrees.filter((t) => t.current_condition === 'Not Surviving').length;
    const mySurvivalPct = myTrees.length > 0 ? (myHealthy / myTrees.length) * 100 : 0;
    const myOrgCarbon = carbonSummary?.organisationSummary?.myOrganisation;
    const orgOffsetKg = myOrgCarbon?.estimatedAnnualCo2Kg ?? 0;

    return (
      <div className="space-y-7 animate-fade-up">
        {/* Canopy Hero Header */}
        <section className="relative overflow-hidden rounded-3xl border border-[var(--bd)] text-white shadow-lg">
          <img
            src={canopyBannerImg}
            alt="Aerial view of lush forest canopy"
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#0a2f1a]/92 via-[#14532d]/82 to-[#059669]/72" />
          <div className="relative p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
            <div className="max-w-2xl">
              <div className="text-xs font-semibold uppercase tracking-widest text-emerald-200">
                Volunteer Workspace · {user.organization || 'Community Steward'}
              </div>
              <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold tracking-tight">
                Welcome back, {user.name}
              </h1>
              <p className="mt-1.5 text-xs sm:text-sm text-emerald-50/90">
                Join upcoming drives, register planted saplings with GPS &amp; QR passports, and submit survival monitoring updates.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => onNavigate('drives')}
                className="rounded-xl bg-white px-4 py-2.5 text-xs font-semibold text-[#14532d] shadow-sm hover:bg-emerald-50 cursor-pointer"
              >
                Browse Plantation Drives
              </button>
              <button
                type="button"
                onClick={() => onNavigate('monitoring')}
                className="rounded-xl bg-[#0d3d20]/85 border border-white/20 px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#092c17] cursor-pointer"
              >
                Log Tree Monitoring
              </button>
            </div>
          </div>
        </section>

        {/* Date Filter Toolbar */}
        <div className="gt-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--tx)]">
            <Filter className="h-4 w-4 text-[var(--g7)]" />
            Filter Activity Period
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ['all', 'All Time'],
                ['30d', 'Last 30 Days'],
                ['90d', 'Last 90 Days'],
                ['year', 'This Year'],
                ['custom', 'Custom'],
              ] as Array<[DatePreset, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setDatePreset(id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  datePreset === id
                    ? 'bg-[var(--g7)] text-white'
                    : 'bg-[var(--bg)] text-[var(--mu)] hover:text-[var(--tx)]'
                }`}
              >
                {label}
              </button>
            ))}
            {datePreset === 'custom' && (
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-2.5 py-1 text-xs"
                />
                <span className="text-xs text-[var(--mu)]">to</span>
                <input
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-2.5 py-1 text-xs"
                />
              </div>
            )}
          </div>
        </div>

        {/* Volunteer KPI Cards */}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
          <div className="gt-card gt-card-interactive rounded-2xl p-5">
            <div className="flex items-center justify-between text-xs font-medium text-[var(--mu)]">
              <span>Joined Drives</span>
              <span className="gt-icon-box">
                <Calendar className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2 font-display text-2xl sm:text-3xl font-extrabold text-[var(--g7)] tabular-nums">
              <AnimatedNumber value={joinedDrives.length} />
            </div>
          </div>
          <div className="gt-card gt-card-interactive rounded-2xl p-5">
            <div className="flex items-center justify-between text-xs font-medium text-[var(--mu)]">
              <span>Available Drives</span>
              <span className="gt-icon-box">
                <Sprout className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2 font-display text-2xl sm:text-3xl font-extrabold text-[var(--tx)] tabular-nums">
              <AnimatedNumber value={availableDrives.length} />
            </div>
          </div>
          <div className="gt-card gt-card-interactive rounded-2xl p-5">
            <div className="flex items-center justify-between text-xs font-medium text-[var(--mu)]">
              <span>My Planted Trees</span>
              <span className="gt-icon-box">
                <Trees className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2 font-display text-2xl sm:text-3xl font-extrabold text-[var(--g7)] tabular-nums">
              <AnimatedNumber value={myTrees.length} />
            </div>
          </div>
          <div className="gt-card gt-card-interactive rounded-2xl p-5">
            <div className="flex items-center justify-between text-xs font-medium text-[var(--mu)]">
              <span>Survival Rate</span>
              <span className="gt-icon-box">
                <HeartPulse className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2 font-display text-2xl sm:text-3xl font-extrabold text-[#059669] tabular-nums">
              <AnimatedNumber value={mySurvivalPct} decimals={1} suffix="%" />
            </div>
          </div>
          <div className="gt-card gt-card-interactive rounded-2xl p-5 col-span-2 lg:col-span-1 bg-gradient-to-br from-[var(--g1)]/70 to-[var(--card)]">
            <div className="flex items-center justify-between text-xs font-medium text-[var(--mu)]">
              <span>Org Carbon Offset</span>
              <span className="gt-icon-box">
                <Leaf className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2 font-display text-2xl sm:text-3xl font-extrabold text-[var(--g7)] tabular-nums">
              <AnimatedNumber value={orgOffsetKg} suffix=" kg" />
            </div>
            <div className="text-[11px] text-[var(--mu)] mt-0.5 tabular-nums truncate">
              {myOrgCarbon ? `${myOrgCarbon.aliveTrees} verified alive · ${myOrgCarbon.organization}` : 'Organisation CO₂/yr'}
            </div>
          </div>
        </div>

        {/* Joined & Available Drives + My Survival Breakdown */}
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="gt-card rounded-2xl p-5 lg:col-span-7 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[var(--g9)]">My Joined &amp; Available Drives</h2>
              <button
                type="button"
                onClick={() => onNavigate('drives')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--g7)] hover:underline whitespace-nowrap cursor-pointer"
              >
                Open All Drives <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
            {filteredDrives.length === 0 ? (
              <p className="text-sm text-[var(--mu)] py-4">No drives fall within the selected date range.</p>
            ) : (
              <div className="space-y-2.5">
                {filteredDrives.slice(0, 5).map((drv) => (
                  <div
                    key={drv.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--bd)] bg-[var(--bg)]/70 p-3.5 transition hover:border-[var(--g7)]/40"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm text-[var(--tx)] truncate">{drv.title}</span>
                      </div>
                      <div className="mt-0.5 text-xs text-[var(--mu)] flex flex-wrap items-center gap-1.5">
                        <span className={`font-semibold ${drv.joined ? 'text-[#059669]' : 'text-[var(--mu)]'}`}>
                          {drv.joined ? 'Joined' : 'Open'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{drv.location_name}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{drv.drive_date}</span>
                        <span aria-hidden="true">·</span>
                        <span>{drv.species}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate('drives')}
                      className="rounded-xl border border-[var(--g7)] px-3 py-1.5 text-xs font-semibold text-[var(--g7)] hover:bg-[var(--g1)] transition whitespace-nowrap cursor-pointer"
                    >
                      {drv.joined ? 'Log / View' : 'Join Drive'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="gt-card rounded-2xl p-5 lg:col-span-5 space-y-4">
            <h2 className="font-display text-lg font-bold text-[var(--g9)]">My Trees Survival Status</h2>
            <DonutBreakdownChart
              segments={[
                { label: 'Healthy / Alive', value: myHealthy, color: '#059669' },
                { label: 'Needs Attention / At Risk', value: myAttention, color: '#f59e0b' },
                { label: 'Not Surviving / Dead', value: myDead, color: '#dc2626' },
              ]}
            />
            <div className="border-t border-[var(--bd)] pt-3">
              <div className="flex items-center justify-between text-xs mb-2">
                <span className="font-semibold text-[var(--tx)]">Recent Field Notifications</span>
                <button
                  type="button"
                  onClick={() => onNavigate('notifications')}
                  className="text-[var(--g7)] font-semibold hover:underline cursor-pointer"
                >
                  View all
                </button>
              </div>
              <div className="space-y-2 max-h-40 overflow-y-auto">
                {recentActivity.slice(0, 4).map((act) => (
                  <div key={act.id} className="rounded-xl border border-[var(--bd)]/70 bg-[var(--bg)]/70 px-3 py-2 text-xs">
                    <div className="font-semibold text-[var(--tx)]">{act.title}</div>
                    <div className="text-[11px] text-[var(--mu)] truncate">{act.message}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Live Map */}
        <section className="gt-card gt-topo-bg rounded-2xl p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-bold text-[var(--g9)]">Live Plantation Map</h2>
              <p className="text-xs text-[var(--mu)]">
                Explore drive coordinates, site locations, and Google Maps directions.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('map')}
              className="rounded-xl border border-[var(--g7)] px-3.5 py-2 text-xs font-semibold text-[var(--g7)] hover:bg-[var(--g1)] transition whitespace-nowrap cursor-pointer"
            >
              Open Full Map View
            </button>
          </div>
          <LiveMap locations={locations} drives={drives} heightClass="h-[360px]" />
        </section>
      </div>
    );
  }

  // =========================
  // ADMIN ANALYTICS & PUBLIC OVERVIEW DASHBOARD
  // =========================
  return (
    <div className="space-y-7 animate-fade-up">
      {/* Aerial Canopy Banner */}
      <section className="relative overflow-hidden rounded-3xl border border-[var(--bd)] text-white shadow-lg">
        <img
          src={canopyBannerImg}
          alt="Aerial canopy over active reforestation plots"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#0a2f1a]/92 via-[#14532d]/82 to-[#059669]/72" />
        <div className="relative p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
          <div className="max-w-2xl">
            <div className="text-xs font-semibold uppercase tracking-widest text-emerald-200">
              {user?.role === 'admin' ? 'Administrator Analytics Console' : 'Ecological Portfolio Analytics'}
            </div>
            <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold tracking-tight">
              Plantation Drive Progress &amp; Survival Dashboard
            </h1>
            <p className="mt-1.5 text-xs sm:text-sm text-emerald-50/90">
              Real-time database telemetry across plantation drives, active volunteers, tree survival verification, and annual CO₂ offsets.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('drives')}
              className="rounded-xl bg-white px-4 py-2.5 text-xs font-semibold text-[#14532d] shadow-sm hover:bg-emerald-50 whitespace-nowrap cursor-pointer"
            >
              Drives &amp; Monitoring
            </button>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="rounded-xl bg-[#0d3d20]/85 border border-white/20 px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#092c17] whitespace-nowrap cursor-pointer"
            >
              Export Reports
            </button>
          </div>
        </div>
      </section>

      {/* Date Range Filters */}
      <div className="gt-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--tx)]">
          <Filter className="h-4 w-4 text-[var(--g7)]" />
          Date Range Filter
          {(dateBounds.from || dateBounds.to) && (
            <span className="font-mono text-[11px] text-[var(--g7)]">
              ({filteredDrives.length} drive{filteredDrives.length === 1 ? '' : 's'} · {filteredTrees.length} tagged trees)
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ['all', 'All Time'],
              ['30d', 'Last 30 Days'],
              ['90d', 'Last 90 Days'],
              ['year', 'This Year'],
              ['custom', 'Custom Range'],
            ] as Array<[DatePreset, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setDatePreset(id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                datePreset === id
                  ? 'bg-[var(--g7)] text-white shadow-xs'
                  : 'bg-[var(--bg)] text-[var(--mu)] hover:text-[var(--tx)]'
              }`}
            >
              {label}
            </button>
          ))}
          {datePreset === 'custom' && (
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-2.5 py-1 text-xs"
              />
              <span className="text-xs text-[var(--mu)]">to</span>
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-2.5 py-1 text-xs"
              />
            </div>
          )}
        </div>
      </div>

      {/* 6 Primary Animated KPI Cards */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
        <div className="gt-card gt-card-interactive rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--mu)]">
            <span>Plantation Drives</span>
            <span className="gt-icon-box">
              <Calendar className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 font-display text-2xl font-extrabold text-[var(--g7)] tabular-nums">
            <AnimatedNumber value={datePreset === 'all' ? stats.totalDrives : filteredDrives.length} />
          </div>
          <div className="mt-0.5 text-[11px] text-[var(--mu)]">
            {stats.activeDrives} active · {stats.completedDrives} done
          </div>
        </div>

        <div className="gt-card gt-card-interactive rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--mu)]">
            <span>Trees Planted</span>
            <span className="gt-icon-box">
              <Trees className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 font-display text-2xl font-extrabold text-[var(--g7)] tabular-nums">
            <AnimatedNumber value={stats.totalTreesPlanted} />
          </div>
          <div className="mt-0.5 text-[11px] text-[var(--mu)]">
            {stats.totalTreesRegistered} GPS-tagged
          </div>
        </div>

        <div className="gt-card gt-card-interactive rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--mu)]">
            <span>Surviving Trees</span>
            <span className="gt-icon-box">
              <CheckCircle2 className="h-4 w-4 text-[#059669]" />
            </span>
          </div>
          <div className="mt-2 font-display text-2xl font-extrabold text-[#059669] tabular-nums">
            <AnimatedNumber value={stats.totalSurviving} />
          </div>
          <div className="mt-0.5 text-[11px] text-[var(--mu)]">
            {stats.treesHealthy} verified healthy
          </div>
        </div>

        <div className="gt-card gt-card-interactive rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--mu)]">
            <span>Total Volunteers</span>
            <span className="gt-icon-box">
              <Users className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 font-display text-2xl font-extrabold text-[var(--tx)] tabular-nums">
            <AnimatedNumber value={stats.totalRegisteredVolunteers} />
          </div>
          <div className="mt-0.5 text-[11px] text-[var(--mu)]">
            {stats.totalVolunteersMonitoring ?? 0} field monitors
          </div>
        </div>

        <div className="gt-card gt-card-interactive rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--mu)]">
            <span>Survival Rate</span>
            <span className="gt-icon-box">
              <HeartPulse className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 font-display text-2xl font-extrabold text-[var(--g7)] tabular-nums">
            <AnimatedNumber value={stats.survivalRate} decimals={1} suffix="%" />
          </div>
          <div className="mt-0.5 text-[11px] text-[var(--mu)]">
            {stats.treesNeedsAttention} attention · {stats.treesNotSurviving} dead
          </div>
        </div>

        <div className="gt-card gt-card-interactive rounded-2xl p-4 sm:p-5 bg-gradient-to-br from-[var(--g1)]/70 to-[var(--card)]">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--mu)]">
            <span>Est. Carbon Offset</span>
            <span className="gt-icon-box">
              <Leaf className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 font-display text-2xl font-extrabold text-[var(--g7)] tabular-nums">
            <AnimatedNumber value={stats.estimatedCo2Kg / 1000} decimals={2} suffix=" t" />
          </div>
          <div className="mt-0.5 text-[11px] text-[var(--mu)] tabular-nums">
            {stats.estimatedCo2Kg.toLocaleString('en-IN')} kg CO₂/yr
          </div>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="gt-card rounded-2xl p-5">
          <div className="mb-3 flex items-baseline justify-between">
            <h3 className="font-display text-base font-bold text-[var(--tx)]">Drive Monitored Trees Comparison</h3>
            <span className="text-xs text-[var(--mu)] font-mono">Tracked saplings</span>
          </div>
          <BarChart
            labels={filteredDriveProgress.slice(0, 6).map((d) => d.drive_code)}
            values={filteredDriveProgress.slice(0, 6).map((d) => d.trees_registered)}
            unit="trees"
          />
        </div>

        <div className="gt-card rounded-2xl p-5">
          <div className="mb-3 flex items-baseline justify-between">
            <h3 className="font-display text-base font-bold text-[var(--tx)]">Estimated Carbon Offset Trend</h3>
            <span className="text-xs text-[var(--mu)] font-mono tabular-nums">
              Total {(stats.estimatedCo2Kg / 1000).toFixed(2)} t CO₂
            </span>
          </div>
          <LineTrendChart
            labels={yearlyCarbon.map((y) => y.year)}
            values={yearlyCarbon.map((y) => y.co2Kg)}
            unit="kg CO2"
          />
        </div>

        <div className="gt-card rounded-2xl p-5">
          <div className="mb-3 flex items-baseline justify-between">
            <h3 className="font-display text-base font-bold text-[var(--tx)]">Monthly Plantation Volume</h3>
            <span className="text-xs text-[var(--mu)] font-mono">Trees planted</span>
          </div>
          <BarChart
            labels={monthlyPlantations.map((m) => m.month.slice(2))}
            values={monthlyPlantations.map((m) => m.trees)}
            unit="trees"
          />
        </div>

        <div className="gt-card rounded-2xl p-5 space-y-4">
          <h3 className="font-display text-base font-bold text-[var(--tx)]">Tree Survival Breakdown</h3>
          <DonutBreakdownChart
            segments={[
              { label: 'Healthy / Alive', value: healthBreakdown.healthy, color: '#059669' },
              { label: 'Needs Attention / At Risk', value: healthBreakdown.unhealthy, color: '#f59e0b' },
              { label: 'Not Surviving / Dead', value: healthBreakdown.dead, color: '#dc2626' },
            ]}
          />
          <HealthDistributionBar
            healthy={healthBreakdown.healthy}
            unhealthy={healthBreakdown.unhealthy}
            dead={healthBreakdown.dead}
          />
        </div>
      </div>

      {/* Upcoming Drives + Recent Activity Timeline */}
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="gt-card rounded-2xl p-5 lg:col-span-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-bold text-[var(--tx)]">Upcoming &amp; Published Drives</h3>
            <button
              type="button"
              onClick={() => onNavigate('drives')}
              className="text-xs font-semibold text-[var(--g7)] hover:underline cursor-pointer"
            >
              Manage Drives
            </button>
          </div>
          {upcomingDrives.length === 0 ? (
            <p className="text-sm text-[var(--mu)]">No published drives scheduled.</p>
          ) : (
            <div className="space-y-2.5">
              {upcomingDrives.map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[var(--bd)] bg-[var(--bg)]/70 p-3.5 transition hover:border-[var(--g7)]/40"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-xs sm:text-sm text-[var(--tx)] truncate">{d.title}</div>
                    <div className="text-[11px] text-[var(--mu)] flex items-center gap-2 mt-0.5">
                      <span className="font-mono">{d.drive_date}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{d.location_name}</span>
                    </div>
                  </div>
                  <div className="text-right font-mono text-xs shrink-0 tabular-nums">
                    <div className="font-bold text-[var(--g7)]">{d.trees_registered}/{d.target_trees}</div>
                    <div className="text-[10px] text-[var(--mu)]">{d.volunteer_count} vols</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="gt-card rounded-2xl p-5 lg:col-span-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-bold text-[var(--tx)] flex items-center gap-2">
              <Activity className="h-4 w-4 text-[var(--g7)]" />
              Recent Activity Timeline
            </h3>
            {user && (
              <button
                type="button"
                onClick={() => onNavigate('notifications')}
                className="text-xs font-semibold text-[var(--g7)] hover:underline cursor-pointer"
              >
                All Alerts
              </button>
            )}
          </div>
          {recentActivity.length === 0 ? (
            <div className="space-y-2">
              {survivalBySite.slice(0, 4).map((site) => (
                <div key={site.location} className="rounded-xl border border-[var(--bd)] bg-[var(--bg)]/70 p-3">
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-semibold text-[var(--tx)]">{site.location}</span>
                    <span className="font-mono text-[var(--g7)] tabular-nums">{site.rate}% survival</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--g1)]">
                    <div style={{ width: `${site.rate}%` }} className="h-2 rounded-full bg-[#059669]" />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
              {recentActivity.slice(0, 6).map((act) => {
                const SevIcon =
                  act.severity === 'warning'
                    ? AlertTriangle
                    : act.severity === 'success'
                    ? CheckCircle2
                    : Activity;
                const sevClass =
                  act.severity === 'warning'
                    ? 'text-amber-600 dark:text-amber-400'
                    : act.severity === 'success'
                    ? 'text-[#059669]'
                    : 'text-[var(--g9)]';
                return (
                  <div key={act.id} className="flex items-start gap-3 rounded-xl border border-[var(--bd)] bg-[var(--bg)]/70 p-3 text-xs">
                    <SevIcon className={`mt-0.5 h-4 w-4 shrink-0 ${sevClass}`} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[var(--tx)] truncate">{act.title}</span>
                        <span className="font-mono text-[10px] text-[var(--mu)] shrink-0 tabular-nums">
                          {String(act.timestamp).slice(0, 10)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-[var(--mu)]">{act.message}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Drive-wise Progress Table */}
      <div className="gt-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-base font-bold text-[var(--tx)]">
            Drive-wise Plantation &amp; Tree Monitoring Summary
          </h3>
          <span className="text-xs text-[var(--mu)] font-mono tabular-nums">
            {filteredDriveProgress.length} drive(s) shown
          </span>
        </div>
        <div className="overflow-x-auto rounded-xl border border-[var(--bd)]">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--bg-alt)]/70">
              <tr className="border-b border-[var(--bd)] text-[var(--mu)]">
                <th className="py-2.5 px-3">Drive</th>
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Location</th>
                <th className="py-2.5 px-3 text-right">Volunteers</th>
                <th className="py-2.5 px-3 text-right">Target Trees</th>
                <th className="py-2.5 px-3 text-right">Monitored</th>
                <th className="py-2.5 px-3 text-right">Healthy / Attention / Dead</th>
              </tr>
            </thead>
            <tbody>
              {filteredDriveProgress.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-6 text-center text-[var(--mu)]">
                    No drives match the selected date filter.
                  </td>
                </tr>
              ) : (
                filteredDriveProgress.map((dp) => (
                  <tr key={dp.id} className="border-b border-[var(--bd)] last:border-b-0">
                    <td className="py-2.5 px-3 font-semibold text-[var(--tx)]">
                      {dp.title} <span className="font-mono text-[var(--mu)]">({dp.drive_code})</span>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[var(--mu)] whitespace-nowrap">{dp.drive_date}</td>
                    <td className="py-2.5 px-3 font-mono text-[var(--g7)] font-semibold">{dp.status}</td>
                    <td className="py-2.5 px-3 text-[var(--mu)]">{dp.location_name}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {dp.volunteer_count}/{dp.volunteer_capacity}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{dp.target_trees.toLocaleString()}</td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold text-[var(--g7)] tabular-nums">
                      {dp.trees_monitored}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {dp.healthy_trees} / {dp.attention_trees} / {dp.not_surviving_trees}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Live Plantation Map */}
      <section className="gt-card gt-topo-bg rounded-2xl p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-bold text-[var(--g9)] flex items-center gap-2">
              <MapPin className="h-5 w-5 text-[var(--g7)]" />
              Live Plantation Map
            </h2>
            <p className="text-xs text-[var(--mu)]">
              Click any marker to inspect saved GPS coordinates, complete address, Google Maps link, and directions.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('map')}
            className="rounded-xl border border-[var(--g7)] px-3.5 py-2 text-xs font-semibold text-[var(--g7)] transition hover:bg-[var(--g1)] whitespace-nowrap cursor-pointer"
          >
            Open Full Map View
          </button>
        </div>
        <LiveMap locations={locations} drives={drives} heightClass="h-[380px]" />
      </section>

      {/* Persisted Trees & Uploaded Photographs */}
      {(filteredTrees.length > 0 || photos.length > 0) && (
        <section className="gt-card gt-leaf-pattern rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold text-[var(--g9)]">
                Saved Trees &amp; Uploaded Field Photographs
              </h2>
              <p className="text-xs text-[var(--mu)]">
                All registered saplings and uploaded field photographs stored in the database.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('monitoring')}
              className="rounded-xl border border-[var(--g7)] px-3 py-1.5 text-xs font-semibold text-[var(--g7)] hover:bg-[var(--g1)] transition whitespace-nowrap cursor-pointer"
            >
              Open Tree Monitoring
            </button>
          </div>

          {filteredTrees.length > 0 && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {filteredTrees.slice(0, 6).map((t) => (
                <div key={t.id} className="gt-card gt-card-interactive overflow-hidden rounded-xl flex flex-col">
                  {(t.latest_photo_url || t.photo_url) && (
                    <img
                      src={t.latest_photo_url || t.photo_url || ''}
                      alt={t.tree_name}
                      referrerPolicy="no-referrer"
                      className="aspect-[16/9] w-full object-cover border-b border-[var(--bd)]"
                    />
                  )}
                  <div className="p-3.5 text-xs space-y-1">
                    <div className="font-mono text-[11px] text-[var(--mu)]">
                      {t.tree_uid} · <strong className="text-[var(--g7)]">{t.current_condition}</strong>
                    </div>
                    <div className="font-bold text-sm text-[var(--tx)]">{t.tree_name}</div>
                    <div className="text-[var(--mu)]">
                      {t.species} · {t.drive_title}
                    </div>
                    <div className="font-mono text-[11px] text-[var(--mu)]">
                      {t.plantation_spot || t.location_name} · {t.planting_date}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
