import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Leaf,
  Plus,
  Search,
  Settings2,
  Trash2,
} from 'lucide-react';
import { api, getAuthToken } from '../api';
import {
  AgeCategory,
  CarbonAbsorptionRate,
  CarbonSummaryData,
  LocationSite,
  PlantationDrive,
  PlantationRecord,
  SPECIES_RATES,
  User,
} from '../types';
import { BarChart, HealthDistributionBar, LineTrendChart } from '../components/Charts';
import { CarbonOffsetCalculator } from '../components/CarbonOffsetCalculator';
import { AnimatedNumber } from '../components/AnimatedNumber';
import { useToast } from '../components/ToastContext';
import carbonLeavesImg from '../assets/images/carbon_leaves_macro_1797574512303.jpg';
import urbanForestImg from '../assets/images/urban_forest_growth_1797397338884.jpg';

interface PlantationsHealthCarbonPageProps {
  mode: 'plantations' | 'carbon';
  user: User | null;
  records: PlantationRecord[];
  locations: LocationSite[];
  drives: PlantationDrive[];
  carbonSummary: CarbonSummaryData | null;
  onRefresh: () => Promise<void>;
}

export function PlantationsHealthCarbonPage({
  mode,
  user,
  records,
  locations,
  drives,
  carbonSummary,
  onRefresh,
}: PlantationsHealthCarbonPageProps) {
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [speciesFilter, setSpeciesFilter] = useState('');
  const [viewMode, setViewMode] = useState<'records' | 'health'>('records');
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [viewingRecord, setViewingRecord] = useState<PlantationRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    drive_id: '',
    location_id: '',
    species: 'Neem',
    planted_date: new Date().toISOString().slice(0, 10),
    trees_planted: '100',
    healthy_count: '90',
    unhealthy_count: '8',
    dead_count: '2',
    growth_stage: 'Sapling' as 'Sapling' | 'Young' | 'Mature',
    organization: '',
    notes: '',
  });

  // Admin CO2 Absorption Rate Configuration state
  const [rateSpecies, setRateSpecies] = useState('Neem');
  const [rateAge, setRateAge] = useState<AgeCategory>('Sapling');
  const [rateKg, setRateKg] = useState('10');
  const [rateSource, setRateSource] = useState('IPCC Tier-1 / National Agroforestry Research Estimate');
  const [rateDate, setRateDate] = useState(new Date().toISOString().slice(0, 10));
  const [rateNotes, setRateNotes] = useState('');
  const [rateSaving, setRateSaving] = useState(false);
  const [rateNotice, setRateNotice] = useState<string | null>(null);
  const [rateError, setRateError] = useState<string | null>(null);

  const canEdit = user?.role === 'admin';

  const filtered = useMemo(() => {
    return records.filter((r) => {
      const matchesQ =
        !search ||
        `${r.record_code} ${r.species} ${r.location_name} ${r.organization}`
          .toLowerCase()
          .includes(search.toLowerCase());
      const matchesS = !speciesFilter || r.species === speciesFilter;
      return matchesQ && matchesS;
    });
  }, [records, search, speciesFilter]);

  const totals = useMemo(() => {
    return records.reduce(
      (acc, r) => {
        acc.healthy += Number(r.healthy_count);
        acc.unhealthy += Number(r.unhealthy_count);
        acc.dead += Number(r.dead_count);
        acc.co2 += Number(r.co2_kg);
        return acc;
      },
      { healthy: 0, unhealthy: 0, dead: 0, co2: 0 }
    );
  }, [records]);

  const openAdd = () => {
    setEditingId(null);
    setError(null);
    setForm({
      drive_id: '',
      location_id: locations[0] ? String(locations[0].id) : '',
      species: 'Neem',
      planted_date: new Date().toISOString().slice(0, 10),
      trees_planted: '100',
      healthy_count: '90',
      unhealthy_count: '8',
      dead_count: '2',
      growth_stage: 'Sapling',
      organization: user?.organization || 'GreenTrack Community',
      notes: '',
    });
    setShowModal(true);
  };

  const openEdit = (r: PlantationRecord) => {
    setEditingId(r.id);
    setError(null);
    setForm({
      drive_id: r.drive_id ? String(r.drive_id) : '',
      location_id: String(r.location_id),
      species: r.species,
      planted_date: r.planted_date,
      trees_planted: String(r.trees_planted),
      healthy_count: String(r.healthy_count),
      unhealthy_count: String(r.unhealthy_count),
      dead_count: String(r.dead_count),
      growth_stage: r.growth_stage,
      organization: r.organization,
      notes: r.notes || '',
    });
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const payload = {
        ...form,
        drive_id: form.drive_id ? Number(form.drive_id) : null,
        location_id: Number(form.location_id),
        trees_planted: Number(form.trees_planted),
        healthy_count: Number(form.healthy_count),
        unhealthy_count: Number(form.unhealthy_count),
        dead_count: Number(form.dead_count),
      };
      if (editingId) {
        await api.put(`/api/plantations/${editingId}`, payload);
      } else {
        await api.post('/api/plantations', payload);
      }
      setShowModal(false);
      await onRefresh();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await api.del(`/api/plantations/${id}`);
      await onRefresh();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleSaveCarbonRate = async (e: React.FormEvent) => {
    e.preventDefault();
    setRateError(null);
    setRateNotice(null);
    setRateSaving(true);
    try {
      await api.post('/api/carbon/rates', {
        species: rateSpecies.trim(),
        age_category: rateAge,
        annual_co2_kg: Number(rateKg),
        source: rateSource.trim(),
        effective_date: rateDate,
        notes: rateNotes.trim(),
      });
      setRateNotice(
        `Saved ${rateSpecies.trim()} (${rateAge}) = ${rateKg} kg CO₂/year and recalculated all verified living trees.`
      );
      await onRefresh();
    } catch (err) {
      setRateError((err as Error).message);
    } finally {
      setRateSaving(false);
    }
  };

  const handleEditRateClick = (r: CarbonAbsorptionRate) => {
    setRateSpecies(r.species);
    setRateAge(r.age_category);
    setRateKg(String(r.annual_co2_kg));
    setRateSource(r.source);
    setRateDate(r.effective_date || new Date().toISOString().slice(0, 10));
    setRateNotes(r.notes || '');
    setRateNotice(null);
    setRateError(null);
  };

  const handleDownloadCarbonReport = async (format: 'pdf' | 'excel' | 'csv') => {
    setRateError(null);
    try {
      const token = getAuthToken();
      const endpoint =
        format === 'pdf'
          ? '/api/carbon/reports/export/pdf'
          : format === 'csv'
          ? '/api/carbon/reports/export/csv'
          : '/api/carbon/reports/export/excel';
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
          : format === 'csv'
          ? 'GreenTrack360_Carbon_Offset_Report.csv'
          : 'GreenTrack360_Carbon_Offset_Report.xlsx';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success(`Downloaded Carbon ${format.toUpperCase()} report.`);
    } catch (err) {
      setRateError((err as Error).message);
      toast.error((err as Error).message);
    }
  };

  if (mode === 'carbon') {
    const cs = carbonSummary?.summary || {
      totalTreesPlanted: 0,
      aliveTrees: 0,
      needsAttentionTrees: 0,
      notSurvivingTrees: 0,
      unverifiedTrees: 0,
      estimatedAnnualCo2Kg: 0,
      estimatedAnnualCo2Tonnes: 0,
    };
    const byDrive = carbonSummary?.byDrive || [];
    const bySpecies = carbonSummary?.bySpecies || [];
    const byVolunteer = carbonSummary?.byVolunteer || [];
    const rates = carbonSummary?.rates || [];
    const history = carbonSummary?.history || [];
    const myOrg = carbonSummary?.organisationSummary?.myOrganisation || null;
    const allOrgs = carbonSummary?.organisationSummary?.organisations || [];

    const chronologicalHistory = [...history].reverse();
    const trendLabels = chronologicalHistory.map((h) =>
      String(h.calculation_date || '').slice(0, 10)
    );
    const trendValues = chronologicalHistory.map((h) => Number(h.estimated_annual_co2_kg || 0));

    return (
      <div className="space-y-6 animate-fade-up">
        {/* Emerald Foliage Banner */}
        <section className="relative overflow-hidden rounded-3xl border border-[var(--bd)] text-white shadow-lg">
          <img
            src={carbonLeavesImg}
            alt="Vibrant sunlit forest foliage absorbing atmospheric CO2"
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#072614]/92 via-[#14532d]/82 to-[#059669]/72" />
          <div className="relative p-6 sm:p-8 flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-2xl">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-emerald-200 mb-1">
                <Leaf className="h-4 w-4" />
                Living-Tree Sequestration Engine
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">
                Carbon Offset Tracking &amp; Calculation Dashboard
              </h1>
              <p className="mt-1.5 text-xs sm:text-sm text-emerald-50/90">
                Calculated exclusively from unique trees verified as Healthy / Alive in their latest monitoring record.
              </p>
            </div>
            {canEdit && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDownloadCarbonReport('pdf')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-semibold text-[#14532d] hover:bg-emerald-50 cursor-pointer"
                >
                  <FileText className="h-3.5 w-3.5" />
                  Carbon PDF
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadCarbonReport('csv')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0d3d20]/85 border border-white/25 px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#092c17] cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  Carbon CSV
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadCarbonReport('excel')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0d3d20]/85 border border-white/25 px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#092c17] cursor-pointer"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  Carbon Excel
                </button>
              </div>
            )}
          </div>
        </section>

        <div className="rounded-2xl border border-amber-300/70 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800/60 px-4 py-3 text-xs sm:text-sm text-amber-900 dark:text-amber-200">
          <strong>Estimate Notice:</strong>{' '}
          {carbonSummary?.disclaimer ||
            'Estimated annual CO2 offset based on configurable species/age assumptions for verified living (Healthy) trees only. Trees marked Needs Attention, Not Surviving, or unverified contribute 0 kg. This is an ecological estimate, not a certified carbon credit or verified carbon offset.'}
        </div>

        {/* Summary Metrics (Strict Unique Living Tree Calculation) */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="gt-card gt-card-interactive rounded-2xl p-4">
            <div className="text-[11px] uppercase tracking-wide text-[var(--mu)]">Trees Planted</div>
            <div className="mt-1 font-display text-2xl font-extrabold text-[var(--tx)] tabular-nums">
              <AnimatedNumber value={cs.totalTreesPlanted} />
            </div>
          </div>
          <div className="gt-card gt-card-interactive rounded-2xl border-emerald-400/50 p-4">
            <div className="text-[11px] uppercase tracking-wide text-[var(--mu)]">Verified Alive</div>
            <div className="mt-1 font-display text-2xl font-extrabold text-[#059669] tabular-nums">
              <AnimatedNumber value={cs.aliveTrees} />
            </div>
          </div>
          <div className="gt-card gt-card-interactive rounded-2xl p-4">
            <div className="text-[11px] uppercase tracking-wide text-[var(--mu)]">Needs Attention</div>
            <div className="mt-1 font-display text-2xl font-extrabold text-[#d97706] tabular-nums">
              <AnimatedNumber value={cs.needsAttentionTrees} />
            </div>
            <div className="text-[10px] text-[var(--mu)]">0 kg CO₂ counted</div>
          </div>
          <div className="gt-card gt-card-interactive rounded-2xl p-4">
            <div className="text-[11px] uppercase tracking-wide text-[var(--mu)]">Not Surviving</div>
            <div className="mt-1 font-display text-2xl font-extrabold text-[#dc2626] tabular-nums">
              <AnimatedNumber value={cs.notSurvivingTrees} />
            </div>
            <div className="text-[10px] text-[var(--mu)]">0 kg CO₂ counted</div>
          </div>
          <div className="gt-card gt-card-interactive gt-leaf-pattern rounded-2xl border-[var(--g7)]/40 bg-[var(--g1)]/65 p-4">
            <div className="text-[11px] uppercase tracking-wide text-[var(--g9)]">Est. Annual CO₂ (kg)</div>
            <div className="mt-1 font-display text-2xl font-extrabold text-[var(--g7)] tabular-nums">
              <AnimatedNumber value={cs.estimatedAnnualCo2Kg} suffix=" kg" />
            </div>
          </div>
          <div className="gt-card gt-card-interactive gt-leaf-pattern rounded-2xl border-[var(--g7)]/40 bg-[var(--g1)]/65 p-4">
            <div className="text-[11px] uppercase tracking-wide text-[var(--g9)]">Est. Annual CO₂ (t)</div>
            <div className="mt-1 font-display text-2xl font-extrabold text-[var(--g7)] tabular-nums">
              <AnimatedNumber value={cs.estimatedAnnualCo2Tonnes} decimals={3} suffix=" t" />
            </div>
          </div>
        </div>

        {/* Volunteer Organisation Carbon Offset */}
        {myOrg && (
          <div className="gt-card gt-topo-bg rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-[var(--tx)]">
                  Organisation Carbon Offset · {myOrg.organization}
                </h2>
                <p className="text-xs text-[var(--mu)]">
                  Aggregated strictly from unique Tree IDs across all volunteers in your organisation (no duplicate counting).
                </p>
              </div>
              <div className="text-right font-mono tabular-nums">
                <div className="text-lg font-extrabold text-[var(--g7)]">
                  {myOrg.estimatedAnnualCo2Kg.toLocaleString()} kg CO₂/yr
                </div>
                <div className="text-[11px] text-[var(--mu)]">
                  ≈ {myOrg.estimatedAnnualCo2Tonnes.toFixed(4)} tonnes/yr (Estimate)
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-[var(--bd)] bg-[var(--card)]/90 p-3">
                <div className="text-[11px] text-[var(--mu)]">Org Trees Planted</div>
                <div className="text-lg font-bold font-mono tabular-nums">{myOrg.totalTreesPlanted}</div>
              </div>
              <div className="rounded-xl border border-[var(--bd)] bg-[var(--card)]/90 p-3">
                <div className="text-[11px] text-[var(--mu)]">Unique Trees Monitored</div>
                <div className="text-lg font-bold font-mono tabular-nums">{myOrg.totalUniqueTreesMonitored}</div>
              </div>
              <div className="rounded-xl border border-[var(--bd)] bg-[var(--card)]/90 p-3">
                <div className="text-[11px] text-[var(--mu)]">Currently Alive</div>
                <div className="text-lg font-bold font-mono text-[#15803d] tabular-nums">{myOrg.aliveTrees}</div>
              </div>
              <div className="rounded-xl border border-[var(--bd)] bg-[var(--card)]/90 p-3">
                <div className="text-[11px] text-[var(--mu)]">Est. Annual Offset</div>
                <div className="text-lg font-bold font-mono text-[var(--g7)] tabular-nums">
                  {myOrg.estimatedAnnualCo2Kg.toLocaleString()} kg
                </div>
              </div>
            </div>

            {myOrg.byDrive.length > 0 && (
              <div className="overflow-x-auto rounded-xl border border-[var(--bd)] bg-[var(--card)]/90 p-3">
                <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--mu)] mb-2">
                  Organisation Offset by Plantation Drive
                </h3>
                <table className="w-full text-left text-xs">
                  <thead className="bg-[var(--bg-alt)]/70">
                    <tr className="border-b border-[var(--bd)] text-[var(--mu)]">
                      <th className="px-2 py-2">Drive</th>
                      <th className="px-2 py-2 text-right">Unique Trees</th>
                      <th className="px-2 py-2 text-right">Alive</th>
                      <th className="px-2 py-2 text-right">Est. Annual CO₂ (kg)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {myOrg.byDrive.map((od) => (
                      <tr key={od.drive_id} className="border-b border-[var(--bd)] last:border-b-0">
                        <td className="px-2 py-2 font-semibold">{od.drive_title}</td>
                        <td className="px-2 py-2 text-right font-mono">{od.total_planted}</td>
                        <td className="px-2 py-2 text-right font-mono text-[#15803d]">{od.alive_trees}</td>
                        <td className="px-2 py-2 text-right font-mono font-semibold text-[var(--g7)]">
                          {od.estimated_annual_co2_kg.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {myOrg.progressReport.length > 0 && (
              <div className="overflow-x-auto">
                <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--mu)] mb-2">
                  Organisation Unique-Tree Progress Report ({myOrg.progressReport.length})
                </h3>
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--bd)] text-[var(--mu)]">
                      <th className="py-2 pr-3">Tree ID</th>
                      <th className="py-2 pr-3">Tree Name</th>
                      <th className="py-2 pr-3">Species / Age</th>
                      <th className="py-2 pr-3">Verified Status</th>
                      <th className="py-2 text-right">Est. CO₂ (kg/yr)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {myOrg.progressReport.map((pr) => (
                      <tr key={pr.tree_id} className="border-b border-[var(--bd)] last:border-b-0">
                        <td className="py-2 pr-3 font-mono font-semibold">{pr.tree_uid}</td>
                        <td className="py-2 pr-3">{pr.tree_name}</td>
                        <td className="py-2 pr-3 text-[var(--mu)]">
                          {pr.species} · {pr.age_category}
                        </td>
                        <td className="py-2 pr-3 font-semibold">{pr.latest_verified_condition}</td>
                        <td className="py-2 text-right font-mono font-semibold text-[var(--g7)]">
                          {pr.estimated_annual_co2_kg.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Drive Breakdown & Species Breakdown */}
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="gt-card rounded-2xl p-5 sm:p-6 space-y-3">
            <h3 className="font-display text-base font-bold text-[var(--tx)]">Carbon Offset by Plantation Drive</h3>
            <BarChart
              labels={byDrive.map((d) => d.drive_code || d.drive_title.slice(0, 12))}
              values={byDrive.map((d) => d.estimated_annual_co2_kg)}
              unit="kg/yr"
            />
            <div className="overflow-x-auto rounded-xl border border-[var(--bd)]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--bg-alt)]/70">
                  <tr className="border-b border-[var(--bd)] text-[var(--mu)]">
                    <th className="px-2.5 py-2">Drive</th>
                    <th className="px-2.5 py-2 text-right">Planted</th>
                    <th className="px-2.5 py-2 text-right">Alive</th>
                    <th className="px-2.5 py-2 text-right">Est. kg/yr</th>
                    <th className="px-2.5 py-2 text-right">Est. t/yr</th>
                  </tr>
                </thead>
                <tbody>
                  {byDrive.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-4 text-center text-[var(--mu)]">
                        No monitored trees recorded yet.
                      </td>
                    </tr>
                  ) : (
                    byDrive.map((d) => (
                      <tr key={d.drive_id} className="border-b border-[var(--bd)] last:border-b-0">
                        <td className="px-2.5 py-2.5 font-medium text-[var(--tx)]">
                          {d.drive_title}{' '}
                          <span className="font-mono text-[10px] text-[var(--mu)]">({d.drive_code})</span>
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-mono">{d.total_planted}</td>
                        <td className="px-2.5 py-2.5 text-right font-mono text-[#15803d] font-semibold">
                          {d.alive_trees}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-mono font-semibold text-[var(--g7)]">
                          {d.estimated_annual_co2_kg.toLocaleString()}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-mono text-[var(--mu)]">
                          {d.estimated_annual_co2_tonnes.toFixed(4)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="gt-card rounded-2xl p-5 sm:p-6 space-y-3">
            <h3 className="font-display text-base font-bold text-[var(--tx)]">Carbon Offset by Tree Species &amp; Age</h3>
            <div className="overflow-x-auto rounded-xl border border-[var(--bd)]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--bg-alt)]/70">
                  <tr className="border-b border-[var(--bd)] text-[var(--mu)]">
                    <th className="px-2.5 py-2">Species</th>
                    <th className="px-2.5 py-2">Age Stage</th>
                    <th className="px-2.5 py-2 text-right">Alive</th>
                    <th className="px-2.5 py-2 text-right">Rate kg/yr</th>
                    <th className="px-2.5 py-2 text-right">Est. CO₂ kg/yr</th>
                  </tr>
                </thead>
                <tbody>
                  {bySpecies.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-4 text-center text-[var(--mu)]">
                        No species carbon records yet.
                      </td>
                    </tr>
                  ) : (
                    bySpecies.map((s) => (
                      <tr
                        key={`${s.species}-${s.age_category}`}
                        className="border-b border-[var(--bd)] last:border-b-0"
                      >
                        <td className="px-2.5 py-2.5 font-semibold text-[var(--tx)]">{s.species}</td>
                        <td className="px-2.5 py-2.5 text-[var(--mu)]">{s.age_category}</td>
                        <td className="px-2.5 py-2.5 text-right font-mono text-[#15803d]">{s.alive_trees}</td>
                        <td className="px-2.5 py-2.5 text-right font-mono">{s.annual_co2_kg_rate}</td>
                        <td className="px-2.5 py-2.5 text-right font-mono font-semibold text-[var(--g7)]">
                          {s.estimated_annual_co2_kg.toLocaleString()}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {allOrgs.length > 0 && (
              <div className="pt-3 border-t border-[var(--bd)]">
                <h4 className="text-xs font-bold uppercase tracking-wide text-[var(--mu)] mb-2">
                  Organisation Breakdown (Unique Tree Attribution)
                </h4>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--bd)] text-[var(--mu)]">
                        <th className="py-1.5 pr-2">Organisation</th>
                        <th className="py-1.5 pr-2 text-right">Planted</th>
                        <th className="py-1.5 pr-2 text-right">Alive</th>
                        <th className="py-1.5 text-right">Est. kg/yr</th>
                      </tr>
                    </thead>
                    <tbody>
                      {allOrgs.map((org) => (
                        <tr key={org.organization} className="border-b border-[var(--bd)] last:border-b-0">
                          <td className="py-1.5 pr-2 font-medium">{org.organization}</td>
                          <td className="py-1.5 pr-2 text-right font-mono">{org.totalTreesPlanted}</td>
                          <td className="py-1.5 pr-2 text-right font-mono text-[#15803d]">{org.aliveTrees}</td>
                          <td className="py-1.5 text-right font-mono font-semibold text-[var(--g7)]">
                            {org.estimatedAnnualCo2Kg.toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Volunteer Carbon Contribution Breakdown */}
        {byVolunteer.length > 0 && (
          <div className="gt-card rounded-2xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-bold text-[var(--tx)]">
                  Volunteer Carbon Contribution (Unique Living Trees)
                </h3>
                <p className="text-xs text-[var(--mu)]">
                  Unique-tree sequestration attribution across registered volunteers.
                </p>
              </div>
              <span className="text-xs font-mono text-[var(--mu)]">{byVolunteer.length} contributor(s)</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--bd)] text-[var(--mu)]">
                    <th className="py-2 pr-3">Volunteer</th>
                    <th className="py-2 pr-3">Organization</th>
                    <th className="py-2 pr-3 text-right">Trees Planted</th>
                    <th className="py-2 pr-3 text-right">Verified Alive</th>
                    <th className="py-2 pr-3 text-right">Est. CO₂ (kg/yr)</th>
                    <th className="py-2 text-right">Est. CO₂ (t/yr)</th>
                  </tr>
                </thead>
                <tbody>
                  {byVolunteer.map((v) => (
                    <tr key={v.volunteer_id} className="border-b border-[var(--bd)] last:border-b-0">
                      <td className="py-2 pr-3 font-semibold text-[var(--tx)]">{v.volunteer_name}</td>
                      <td className="py-2 pr-3 text-[var(--mu)]">{v.organization || 'Community'}</td>
                      <td className="py-2 pr-3 text-right font-mono">{v.trees_planted}</td>
                      <td className="py-2 pr-3 text-right font-mono text-[#059669] font-semibold">{v.alive_trees}</td>
                      <td className="py-2 pr-3 text-right font-mono font-semibold text-[var(--g7)]">
                        {v.estimated_annual_co2_kg.toLocaleString()}
                      </td>
                      <td className="py-2 text-right font-mono text-[var(--mu)]">
                        {v.estimated_annual_co2_tonnes.toFixed(4)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Carbon Offset History & Trends */}
        <div className="gt-card rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-bold text-[var(--tx)]">Carbon Offset History &amp; Recalculation Audit</h3>
              <p className="text-xs text-[var(--mu)]">
                Automatically recorded whenever trees are planted, monitored, photographed, or absorption assumptions change.
              </p>
            </div>
          </div>
          <LineTrendChart labels={trendLabels} values={trendValues} unit="kg/yr" />
          <div className="overflow-x-auto rounded-xl border border-[var(--bd)]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--bg-alt)]/70">
                <tr className="border-b border-[var(--bd)] text-[var(--mu)]">
                  <th className="px-3 py-2.5">Timestamp</th>
                  <th className="px-3 py-2.5">Trigger</th>
                  <th className="px-3 py-2.5 text-right">Planted</th>
                  <th className="px-3 py-2.5 text-right">Alive</th>
                  <th className="px-3 py-2.5 text-right">Est. kg/yr</th>
                  <th className="px-3 py-2.5">Notes</th>
                </tr>
              </thead>
              <tbody>
                {history.slice(0, 12).map((h) => (
                  <tr key={h.id} className="border-b border-[var(--bd)] last:border-b-0">
                    <td className="px-3 py-2.5 font-mono text-[var(--mu)] whitespace-nowrap">
                      {String(h.calculation_date).slice(0, 19).replace('T', ' ')}
                    </td>
                    <td className="px-3 py-2.5 font-mono font-semibold">{h.trigger_event}</td>
                    <td className="px-3 py-2.5 text-right font-mono">{h.total_trees_planted}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-[#15803d]">{h.alive_trees_count}</td>
                    <td className="px-3 py-2.5 text-right font-mono font-semibold text-[var(--g7)]">
                      {h.estimated_annual_co2_kg.toLocaleString()}
                    </td>
                    <td className="px-3 py-2.5 text-[var(--mu)]">{h.notes || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Configurable Annual CO2 Absorption Assumptions (Admin Editable + Public Transparent Reference) */}
        <div className="gt-card rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-bold text-[var(--tx)] flex items-center gap-2">
                <Settings2 className="h-4 w-4 text-[var(--g7)]" />
                Configurable Annual CO₂ Absorption Assumptions (Species &amp; Age)
              </h3>
              <p className="text-xs text-[var(--mu)]">
                Scientifically sourced annual CO₂ estimates per living tree. Updating a rate automatically recalculates all tree offsets.
              </p>
            </div>
          </div>

          {canEdit && (
            <form
              onSubmit={handleSaveCarbonRate}
              className="grid gap-3 rounded-lg border border-[var(--bd)] bg-[var(--bg)] p-4 sm:grid-cols-6 items-end"
            >
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">Species</label>
                <input
                  required
                  value={rateSpecies}
                  onChange={(e) => setRateSpecies(e.target.value)}
                  placeholder="Neem"
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--card)] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">Age Category</label>
                <select
                  value={rateAge}
                  onChange={(e) => setRateAge(e.target.value as AgeCategory)}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--card)] px-3 py-2 text-xs"
                >
                  <option value="Sapling">Sapling</option>
                  <option value="Young">Young</option>
                  <option value="Mature">Mature</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">Annual CO₂ (kg/yr)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  max="1000"
                  required
                  value={rateKg}
                  onChange={(e) => setRateKg(e.target.value)}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--card)] px-3 py-2 text-xs font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-[var(--mu)] mb-1">Scientific Source / Citation</label>
                <input
                  required
                  value={rateSource}
                  onChange={(e) => setRateSource(e.target.value)}
                  placeholder="IPCC / Forestry Research"
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--card)] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">Effective Date</label>
                <input
                  type="date"
                  required
                  value={rateDate}
                  onChange={(e) => setRateDate(e.target.value)}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--card)] px-3 py-2 text-xs"
                />
              </div>
              <div className="sm:col-span-5">
                <label className="block text-xs text-[var(--mu)] mb-1">Assumption Notes (Optional)</label>
                <input
                  value={rateNotes}
                  onChange={(e) => setRateNotes(e.target.value)}
                  placeholder="Regional climate or plantation density rationale..."
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--card)] px-3 py-2 text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={rateSaving}
                className="gt-btn-primary rounded-xl px-3 py-2 text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                {rateSaving ? 'Saving...' : 'Save & Recalculate'}
              </button>
            </form>
          )}

          {rateNotice && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-300 bg-[var(--g1)] px-3 py-2 text-xs font-medium text-[var(--g9)]">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {rateNotice}
            </div>
          )}
          {rateError && (
            <div className="rounded-xl border border-red-300 bg-red-50 dark:bg-red-950/30 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300">
              {rateError}
            </div>
          )}

          <div className="overflow-x-auto rounded-xl border border-[var(--bd)]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--bg-alt)]/70">
                <tr className="border-b border-[var(--bd)] text-[var(--mu)]">
                  <th className="px-3 py-2.5">Species</th>
                  <th className="px-3 py-2.5">Age Category</th>
                  <th className="px-3 py-2.5 text-right">Annual CO₂ (kg/tree/yr)</th>
                  <th className="px-3 py-2.5">Scientific Source</th>
                  <th className="px-3 py-2.5">Effective Date</th>
                  {canEdit && <th className="px-3 py-2.5 text-right">Action</th>}
                </tr>
              </thead>
              <tbody>
                {rates.map((r) => (
                  <tr key={r.id} className="border-b border-[var(--bd)] last:border-b-0">
                    <td className="px-3 py-2.5 font-semibold text-[var(--tx)]">{r.species}</td>
                    <td className="px-3 py-2.5 text-[var(--mu)]">{r.age_category}</td>
                    <td className="px-3 py-2.5 text-right font-mono font-semibold text-[var(--g7)]">
                      {r.annual_co2_kg}
                    </td>
                    <td className="px-3 py-2.5 text-[var(--mu)]">{r.source}</td>
                    <td className="px-3 py-2.5 font-mono text-[var(--mu)]">{r.effective_date}</td>
                    {canEdit && (
                      <td className="px-3 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => handleEditRateClick(r)}
                          className="rounded-lg border border-[var(--bd)] px-2.5 py-1 text-[11px] font-semibold hover:bg-[var(--g1)] hover:border-[var(--g7)]/40 transition cursor-pointer"
                        >
                          Edit
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Interactive Carbon Offset Calculator (Species, Survival Rate & Planting Age) */}
        <CarbonOffsetCalculator
          rates={rates}
          drives={drives}
          defaultSurvivalRate={
            cs.totalTreesPlanted > 0 ? Math.round((cs.aliveTrees / cs.totalTreesPlanted) * 100) : 85
          }
        />
      </div>
    );
  }

  return (
    <>
    <div className="space-y-6 animate-fade-up">
      <section className="relative overflow-hidden rounded-3xl border border-[var(--bd)] shadow-lg">
        <img
          src={urbanForestImg}
          alt="Thriving urban forest canopy"
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#072614]/92 via-[#14532d]/82 to-[#059669]/72" />
        <div className="relative z-10 p-6 sm:p-7 flex flex-wrap items-center justify-between gap-4">
          <div className="text-white">
            <span className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#a7f3d0] font-semibold">
              Ecological Inventory &amp; Vitality
            </span>
            <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Tree Plantation &amp; Health Monitoring
            </h1>
            <p className="mt-1 text-sm text-emerald-100/90">
              Manage plantation logs, inspect survival metrics, and monitor tree health across sites.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-xl bg-black/30 backdrop-blur-md border border-white/15 p-1">
              <button
                type="button"
                onClick={() => setViewMode('records')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap ${
                  viewMode === 'records' ? 'bg-white text-[#14532d] shadow-sm' : 'text-emerald-100 hover:text-white'
                }`}
              >
                Plantation Records
              </button>
              <button
                type="button"
                onClick={() => setViewMode('health')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap ${
                  viewMode === 'health' ? 'bg-white text-[#14532d] shadow-sm' : 'text-emerald-100 hover:text-white'
                }`}
              >
                Health Monitoring
              </button>
            </div>
            {canEdit && (
              <button
                type="button"
                onClick={openAdd}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-[#14532d] hover:bg-emerald-50 shadow-sm whitespace-nowrap cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Plantation Record
              </button>
            )}
          </div>
        </div>
      </section>

      {viewMode === 'health' ? (
        <div className="space-y-5">
          <div className="gt-card rounded-2xl p-5 sm:p-6">
            <h3 className="font-display text-base font-bold text-[var(--tx)] mb-3">Overall Plantation Health Distribution</h3>
            <HealthDistributionBar healthy={totals.healthy} unhealthy={totals.unhealthy} dead={totals.dead} />
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {records.map((r) => (
              <div key={r.id} className="gt-card gt-card-interactive rounded-2xl p-5 space-y-3">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="text-xs text-[var(--mu)] font-mono">
                      {r.record_code} · {r.growth_stage} · {r.planted_date}
                    </div>
                    <h3 className="font-display text-base font-bold text-[var(--tx)]">
                      {r.species} at {r.location_name}
                    </h3>
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => openEdit(r)}
                      className="rounded-xl border border-[var(--g7)] px-3 py-1 text-xs font-semibold text-[var(--g7)] hover:bg-[var(--g1)] cursor-pointer"
                    >
                      Update Health
                    </button>
                  )}
                </div>
                <HealthDistributionBar
                  healthy={r.healthy_count}
                  unhealthy={r.unhealthy_count}
                  dead={r.dead_count}
                />
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="gt-card rounded-2xl p-4 grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2 relative group">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--mu)] transition-colors group-focus-within:text-[var(--g7)]" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by code, species, location, or organization..."
                className="w-full rounded-xl border border-[var(--bd)] bg-[var(--bg)] pl-9 pr-3 py-2 text-sm"
              />
            </div>
            <select
              value={speciesFilter}
              onChange={(e) => setSpeciesFilter(e.target.value)}
              className="w-full rounded-xl border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
            >
              <option value="">All Species</option>
              {Object.keys(SPECIES_RATES).map((sp) => (
                <option key={sp} value={sp}>
                  {sp}
                </option>
              ))}
            </select>
          </div>

          <div className="gt-card overflow-x-auto rounded-2xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--bg-alt)]/70">
                <tr className="border-b border-[var(--bd)] text-[var(--mu)]">
                  <th className="p-3">Code</th>
                  <th className="p-3">Species</th>
                  <th className="p-3">Location</th>
                  <th className="p-3">GPS</th>
                  <th className="p-3">Date</th>
                  <th className="p-3 text-right">Planted</th>
                  <th className="p-3 text-right">Survival</th>
                  <th className="p-3">Stage</th>
                  <th className="p-3">Organization</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="p-6 text-center text-[var(--mu)]">
                      No plantation records match your filter.
                    </td>
                  </tr>
                ) : (
                  filtered.map((r) => (
                    <tr key={r.id} className="border-b border-[var(--bd)] hover:bg-[var(--g1)]/30">
                      <td className="p-3 font-mono font-semibold text-[var(--tx)]">{r.record_code}</td>
                      <td className="p-3 font-medium text-[var(--tx)]">{r.species}</td>
                      <td className="p-3 text-[var(--tx)]">{r.location_name}</td>
                      <td className="p-3 font-mono text-[var(--mu)] tabular-nums">
                        {Number(r.latitude).toFixed(3)}, {Number(r.longitude).toFixed(3)}
                      </td>
                      <td className="p-3 font-mono text-[var(--mu)]">{r.planted_date}</td>
                      <td className="p-3 text-right font-mono font-semibold tabular-nums">
                        {Number(r.trees_planted).toLocaleString('en-IN')}
                      </td>
                      <td className="p-3 text-right font-mono text-[var(--g7)] tabular-nums">{r.survival_pct}%</td>
                      <td className="p-3 text-[var(--mu)]">{r.growth_stage}</td>
                      <td className="p-3 text-[var(--mu)]">{r.organization}</td>
                      <td className="p-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setViewingRecord(r)}
                          className="inline-flex items-center gap-1 rounded border border-[var(--bd)] px-2 py-1 text-xs font-medium hover:bg-[var(--g1)] mr-1 cursor-pointer"
                        >
                          <Eye className="h-3 w-3" />
                          View
                        </button>
                        {canEdit && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEdit(r)}
                              className="rounded bg-[var(--g7)] px-2 py-1 text-xs font-semibold text-white mr-1 cursor-pointer"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(r.id)}
                              className="rounded border border-red-300 px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3 inline" />
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>

      {/* VIEW MODAL */}
      {viewingRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl border border-[var(--bd)] bg-[var(--card)] p-6 space-y-3 shadow-2xl animate-fade-up">
            <h3 className="font-display text-lg font-bold text-[var(--tx)]">
              {viewingRecord.record_code} · {viewingRecord.species}{' '}
              <span className="text-xs italic font-normal text-[var(--mu)]">
                ({SPECIES_RATES[viewingRecord.species]?.scientific || 'Native tree'})
              </span>
            </h3>
            <p className="text-sm text-[var(--mu)]">
              {viewingRecord.location_name} — {viewingRecord.location_address}
            </p>
            <div className="grid grid-cols-2 gap-2 rounded-xl border border-[var(--bd)] bg-[var(--bg)] p-3 text-xs font-mono tabular-nums">
              <div>Planted: {viewingRecord.trees_planted.toLocaleString()}</div>
              <div>Healthy: {viewingRecord.healthy_count.toLocaleString()}</div>
              <div>Unhealthy: {viewingRecord.unhealthy_count.toLocaleString()}</div>
              <div>Dead: {viewingRecord.dead_count.toLocaleString()}</div>
              <div>Date: {viewingRecord.planted_date}</div>
              <div>Est. CO2: {viewingRecord.co2_kg.toLocaleString()} kg</div>
            </div>
            {viewingRecord.notes && <p className="text-xs text-[var(--mu)]">Notes: {viewingRecord.notes}</p>}
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setViewingRecord(null)}
                className="gt-btn-primary rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ADD/EDIT MODAL */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <form
            onSubmit={handleSave}
            className="w-full max-w-xl rounded-2xl border border-[var(--bd)] bg-[var(--card)] p-6 space-y-4 max-h-[90vh] overflow-y-auto shadow-2xl animate-fade-up"
          >
            <h3 className="font-display text-lg font-bold text-[var(--tx)]">
              {editingId ? 'Edit Plantation Record' : 'Add Plantation Record'}
            </h3>
            {error && <div className="text-xs text-red-600">{error}</div>}
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">Species</label>
                <input
                  list="species-list"
                  required
                  value={form.species}
                  onChange={(e) => setForm({ ...form, species: e.target.value })}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
                />
                <datalist id="species-list">
                  {Object.keys(SPECIES_RATES).map((sp) => (
                    <option key={sp} value={sp} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">Plantation Date</label>
                <input
                  type="date"
                  required
                  value={form.planted_date}
                  onChange={(e) => setForm({ ...form, planted_date: e.target.value })}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">Location</label>
                <select
                  required
                  value={form.location_id}
                  onChange={(e) => setForm({ ...form, location_id: e.target.value })}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
                >
                  {locations.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">Linked Plantation Drive (Optional)</label>
                <select
                  value={form.drive_id}
                  onChange={(e) => setForm({ ...form, drive_id: e.target.value })}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
                >
                  <option value="">None</option>
                  {drives.map((drv) => (
                    <option key={drv.id} value={drv.id}>
                      {drv.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">Trees Planted</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={form.trees_planted}
                  onChange={(e) => setForm({ ...form, trees_planted: e.target.value })}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">Healthy</label>
                <input
                  type="number"
                  min={0}
                  value={form.healthy_count}
                  onChange={(e) => setForm({ ...form, healthy_count: e.target.value })}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">Unhealthy</label>
                <input
                  type="number"
                  min={0}
                  value={form.unhealthy_count}
                  onChange={(e) => setForm({ ...form, unhealthy_count: e.target.value })}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">Dead</label>
                <input
                  type="number"
                  min={0}
                  value={form.dead_count}
                  onChange={(e) => setForm({ ...form, dead_count: e.target.value })}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">Growth Stage</label>
                <select
                  value={form.growth_stage}
                  onChange={(e) => setForm({ ...form, growth_stage: e.target.value as any })}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
                >
                  <option value="Sapling">Sapling</option>
                  <option value="Young">Young</option>
                  <option value="Mature">Mature</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">Organization</label>
                <input
                  required
                  value={form.organization}
                  onChange={(e) => setForm({ ...form, organization: e.target.value })}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-lg border border-[var(--bd)] px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="gt-btn-primary rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Save Record
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
