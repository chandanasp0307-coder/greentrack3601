import React from 'react';
import {
  ArrowRight,
  BarChart3,
  Calculator,
  ClipboardList,
  Leaf,
  MapPin,
  ShieldCheck,
  Stethoscope,
} from 'lucide-react';
import { CarbonSummaryData, DashboardData, PlantationDrive, User } from '../types';
import { CarbonOffsetCalculator } from '../components/CarbonOffsetCalculator';
import { AnimatedNumber } from '../components/AnimatedNumber';
import heroCanopyImg from '../assets/images/hero_plantation_canopy_1797397338166.jpg';
import saplingPlantingImg from '../assets/images/sapling_planting_drive_1797397339404.jpg';

interface HomePageProps {
  dashboard: DashboardData | null;
  carbonSummary?: CarbonSummaryData | null;
  drives?: PlantationDrive[];
  user: User | null;
  onNavigate: (tab: string) => void;
}

export function HomePage({ dashboard, carbonSummary, drives = [], user, onNavigate }: HomePageProps) {
  const stats = dashboard?.stats;

  const features = [
    {
      icon: ClipboardList,
      title: 'Plantation drives & tree tracking',
      desc: 'Admins publish drives with species and volunteer capacity; volunteers join drives and register tagged trees with QR codes.',
    },
    {
      icon: MapPin,
      title: 'Interactive live GPS map',
      desc: 'Capture live GPS coordinates, view exact site addresses, open Google Maps, and launch turn-by-turn directions.',
    },
    {
      icon: Stethoscope,
      title: 'Tree monitoring & QR codes',
      desc: 'Track Healthy, Needs Attention, At Risk, and Dead trees with chronological notes, photos, and public QR tree passports.',
    },
    {
      icon: Calculator,
      title: 'Carbon offset calculator',
      desc: 'Transparent per-species CO2 sequestration estimates based on survival rate and planting age.',
      action: () => {
        document.getElementById('carbon-offset-calculator')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      },
      actionLabel: 'Calculate Carbon Offset ↓',
    },
    {
      icon: BarChart3,
      title: 'PDF, CSV, Excel & Google Drive',
      desc: 'Generate filtered reports, export formatted PDF, CSV, and Excel workbooks, and organize uploads into drive folders.',
    },
    {
      icon: ShieldCheck,
      title: 'Admin & Volunteer access control',
      desc: 'Dedicated workflows for Administrators and Community Volunteers with server-verified drive authorization.',
    },
  ];

  const steps = [
    'Sign in as an Administrator or register as a Community Volunteer',
    'Publish plantation drives, map GPS locations, and open volunteer slots',
    'Join drives, plant trees with unique Tree IDs, upload photos, and log updates',
    'Scan Tree QR codes, monitor live survival, and export PDF/CSV/Excel reports',
  ];

  return (
    <div className="space-y-10 animate-fade-up">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#14532d] via-[#166534] to-[#059669] text-white shadow-xl">
        <div className="gt-leaf-pattern absolute inset-0 opacity-20 pointer-events-none" />
        <div className="relative grid items-stretch lg:grid-cols-12">
          <div className="p-7 sm:p-11 lg:col-span-7 flex flex-col justify-center">
            <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-wide text-emerald-200 mb-3">
              <Leaf className="h-4 w-4" />
              <span>Environmental Impact &amp; Forestry Intelligence</span>
            </div>
            <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight leading-tight text-balance">
              Smart Tree Plantation &amp; Carbon Offset Monitoring
            </h1>
            <p className="mt-4 max-w-xl text-sm sm:text-base text-emerald-50/90 leading-relaxed">
              Coordinate plantation drives, map every site with live GPS, monitor individual sapling survival with QR passports, and measure species-verified carbon offsets in one unified platform.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate(user ? 'dashboard' : 'auth')}
                className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-[#14532d] shadow-md transition hover:bg-emerald-50 hover:-translate-y-0.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {user ? 'Open Dashboard' : 'Get Started'}
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('map')}
                className="inline-flex items-center gap-2 rounded-xl bg-[#0d3d20]/90 border border-white/25 px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#092c17] whitespace-nowrap shrink-0 cursor-pointer"
              >
                View Live Map
              </button>
            </div>
          </div>

          <div className="relative min-h-[260px] lg:col-span-5 bg-[#0e3a20]">
            <img
              src={heroCanopyImg}
              alt="Volunteers planting saplings along a sunlit riverbank"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover lg:absolute lg:inset-0"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#14532d]/85 via-transparent to-transparent lg:bg-gradient-to-r lg:from-[#166534]/80 lg:via-transparent" />
          </div>
        </div>
      </section>

      {/* Primary KPI Strip */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="gt-card gt-card-interactive gt-leaf-pattern rounded-2xl p-5">
          <div className="text-xs font-medium text-[var(--mu)]">Trees Planted</div>
          <div className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold text-[var(--g7)] tabular-nums">
            {stats ? <AnimatedNumber value={stats.totalTreesPlanted} /> : '—'}
          </div>
        </div>
        <div className="gt-card gt-card-interactive gt-leaf-pattern rounded-2xl p-5">
          <div className="text-xs font-medium text-[var(--mu)]">Survival Rate</div>
          <div className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold text-[var(--g7)] tabular-nums">
            {stats ? <AnimatedNumber value={stats.survivalRate} decimals={1} suffix="%" /> : '—'}
          </div>
        </div>
        <div className="gt-card gt-card-interactive gt-leaf-pattern rounded-2xl p-5">
          <div className="text-xs font-medium text-[var(--mu)]">Estimated CO₂ Absorbed</div>
          <div className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold text-[var(--g7)] tabular-nums">
            {stats ? <AnimatedNumber value={stats.estimatedCo2Kg / 1000} decimals={2} suffix=" t" /> : '—'}
          </div>
        </div>
        <div className="gt-card gt-card-interactive gt-leaf-pattern rounded-2xl p-5">
          <div className="text-xs font-medium text-[var(--mu)]">Mapped Plantation Sites</div>
          <div className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold text-[var(--g7)] tabular-nums">
            {stats ? <AnimatedNumber value={stats.totalLocations} /> : '—'}
          </div>
        </div>
      </section>

      {/* Features Section with Topographic Contour Texture */}
      <section className="gt-topo-bg rounded-3xl border border-[var(--bd)] bg-[var(--card)]/85 p-6 sm:p-8 shadow-xs">
        <div className="mb-6 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="font-display text-2xl font-bold text-[var(--g9)]">Platform Capabilities</h2>
            <p className="mt-1 text-xs sm:text-sm text-[var(--mu)]">
              End-to-end environmental workflow built for coordinators and field volunteers.
            </p>
          </div>
          <span className="text-xs font-mono text-[var(--mu)]">Persistent Database · Live GPS · Reports</span>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => {
            const Icon = f.icon;
            return (
              <div
                key={f.title}
                onClick={f.action}
                className={`group gt-card gt-card-interactive rounded-2xl p-5 ${
                  f.action ? 'cursor-pointer' : ''
                }`}
              >
                <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#14532d]/14 to-[#059669]/24 text-[var(--g7)] transition-transform duration-200 group-hover:scale-105">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="text-base font-bold text-[var(--tx)]">{f.title}</h3>
                <p className="mt-1.5 text-sm text-[var(--mu)] leading-relaxed">{f.desc}</p>
                {f.actionLabel && (
                  <div className="mt-3 text-xs font-semibold text-[var(--g7)]">{f.actionLabel}</div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Carbon Offset Calculator */}
      <CarbonOffsetCalculator
        rates={carbonSummary?.rates || []}
        drives={drives}
        defaultSurvivalRate={stats?.survivalRate}
        onOpenCarbonDashboard={() => onNavigate('carbon')}
      />

      {/* How It Works */}
      <section className="gt-section-canopy rounded-3xl border border-[var(--bd)] p-6 sm:p-8 shadow-xs">
        <div className="grid gap-6 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-4 relative overflow-hidden rounded-2xl min-h-[220px] border border-[var(--bd)] bg-[#14532d]">
            <img
              src={saplingPlantingImg}
              alt="Field volunteers nurturing young native saplings"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover lg:absolute lg:inset-0"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#082414]/85 via-[#082414]/25 to-transparent" />
            <div className="absolute bottom-4 left-4 right-4 text-white">
              <div className="text-xs font-semibold text-emerald-200">Field-to-Dashboard Workflow</div>
              <div className="mt-0.5 font-display text-lg font-bold leading-snug">
                Every sapling tracked from planting to canopy maturity
              </div>
            </div>
          </div>

          <div className="lg:col-span-8 flex flex-col justify-between">
            <div className="mb-4">
              <h2 className="font-display text-2xl font-bold text-[var(--g9)]">How GreenTrack 360 Works</h2>
              <p className="mt-1 text-xs sm:text-sm text-[var(--mu)]">
                Four connected stages keeping administrators, volunteers, and public QR passports synchronized.
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {steps.map((text, idx) => (
                <div key={text} className="gt-card gt-card-interactive rounded-2xl p-5">
                  <div className="text-xs font-semibold text-[var(--g7)] font-mono">0{idx + 1}. Workflow Step</div>
                  <p className="mt-2 text-sm font-medium text-[var(--tx)] leading-relaxed">{text}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Transparent Disclaimer */}
      <div className="rounded-2xl border border-amber-300/70 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800/60 px-5 py-3.5 text-xs sm:text-sm text-amber-900 dark:text-amber-200">
        Initial ecological sites and historical plantation records are pre-loaded for evaluation. Carbon sequestration values are transparent species-rate estimates, not audited carbon credits.
      </div>
    </div>
  );
}
