import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, ClipboardCheck, HeartPulse, Trees, Users, XCircle } from 'lucide-react';
import { MonitoringSummary, PlantationDrive } from '../types';

interface TreeMonitoringStatsBarProps {
  isAdmin: boolean;
  summary: MonitoringSummary | null;
  joinedDrives: PlantationDrive[];
  onOpenSurvivalUpdate?: (drive?: PlantationDrive) => void;
  onOpenAddTree?: (drive?: PlantationDrive) => void;
}

export function TreeMonitoringStatsBar({
  isAdmin,
  summary,
  joinedDrives,
  onOpenSurvivalUpdate,
  onOpenAddTree,
}: TreeMonitoringStatsBarProps) {
  const [scopeMode, setScopeMode] = useState<'mine' | 'joined'>('joined');

  if (!summary) {
    return (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="h-24 animate-pulse rounded-xl border border-[var(--bd)] bg-[var(--card)]" />
        ))}
      </div>
    );
  }

  const activeStats = isAdmin
    ? summary.overall
    : scopeMode === 'mine'
    ? summary.mine
    : summary.joinedDrives;

  const cards = [
    {
      label: 'Total Trees Monitoring',
      value: activeStats.totalTreesMonitoring,
      color: 'text-[var(--g7)]',
      icon: HeartPulse,
    },
    {
      label: 'Total Trees Planted',
      value: activeStats.totalTreesPlanted,
      color: 'text-[var(--g7)]',
      icon: Trees,
    },
    {
      label: 'Total Trees Alive',
      value: activeStats.totalTreesAlive,
      color: 'text-[#15803d]',
      icon: CheckCircle2,
    },
    {
      label: 'Total Trees Dead',
      value: activeStats.totalTreesDead,
      color: 'text-[#dc2626]',
      icon: XCircle,
    },
    {
      label: 'Trees Needing Attention',
      value: activeStats.treesNeedingAttention,
      color: 'text-[#d97706]',
      icon: AlertTriangle,
    },
  ];

  return (
    <div className="space-y-4 gt-card gt-leaf-pattern rounded-2xl p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base sm:text-lg font-bold text-[var(--tx)]">
            {isAdmin ? 'Tree Monitoring & Survival Overview' : 'Tree Monitoring Statistics'}
          </h2>
          <p className="text-xs text-[var(--mu)]">
            Live database totals from registered trees and chronological survival monitoring updates
            {activeStats.unclassifiedTrees > 0
              ? ` · ${activeStats.unclassifiedTrees.toLocaleString()} unclassified`
              : ''}
            {isAdmin ? ` · ${summary.totalVolunteersMonitoring} volunteer(s) monitoring` : ''}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isAdmin && (
            <div className="flex items-center rounded-lg bg-[var(--g1)] p-1">
              <button
                type="button"
                onClick={() => setScopeMode('joined')}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                  scopeMode === 'joined' ? 'bg-[var(--card)] text-[var(--g7)] shadow-sm' : 'text-[var(--mu)]'
                }`}
              >
                Joined Drives Stats
              </button>
              <button
                type="button"
                onClick={() => setScopeMode('mine')}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                  scopeMode === 'mine' ? 'bg-[var(--card)] text-[var(--g7)] shadow-sm' : 'text-[var(--mu)]'
                }`}
              >
                My Own Tree Stats
              </button>
            </div>
          )}

          {onOpenSurvivalUpdate && (isAdmin || joinedDrives.length > 0) && (
            <button
              type="button"
              onClick={() => onOpenSurvivalUpdate()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--g7)] px-3 py-1.5 text-xs font-semibold text-[var(--g7)] hover:bg-[var(--g1)] cursor-pointer"
            >
              <ClipboardCheck className="h-3.5 w-3.5" />
              Update Tree Survival Status
            </button>
          )}

          {onOpenAddTree && (isAdmin || joinedDrives.length > 0) && (
            <button
              type="button"
              onClick={() => onOpenAddTree()}
              className="gt-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              <Trees className="h-3.5 w-3.5" />
              Register Newly Planted Tree
            </button>
          )}
        </div>
      </div>

      {/* 5 Live Database KPI Cards */}
      <div className={`grid grid-cols-2 gap-3 sm:grid-cols-3 ${isAdmin ? 'lg:grid-cols-6' : 'lg:grid-cols-5'}`}>
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.label} className="gt-card-interactive rounded-xl border border-[var(--bd)] bg-[var(--card)]/90 p-4">
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-medium text-[var(--mu)]">{c.label}</span>
                <span className="gt-icon-box">
                  <Icon className={`h-4 w-4 shrink-0 ${c.color}`} />
                </span>
              </div>
              <div className={`mt-2 font-display text-2xl font-extrabold tabular-nums ${c.color}`}>
                {c.value.toLocaleString('en-IN')}
              </div>
            </div>
          );
        })}

        {isAdmin && (
          <div className="gt-card-interactive rounded-xl border border-[var(--bd)] bg-[var(--card)]/90 p-4">
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-medium text-[var(--mu)]">Volunteers Monitoring</span>
              <span className="gt-icon-box">
                <Users className="h-4 w-4 shrink-0 text-[var(--g7)]" />
              </span>
            </div>
            <div className="mt-2 font-display text-2xl font-extrabold tabular-nums text-[var(--g7)]">
              {summary.totalVolunteersMonitoring.toLocaleString('en-IN')}
            </div>
          </div>
        )}
      </div>

      {/* Drive-wise Tree Survival Breakdown */}
      {activeStats.driveBreakdown.length > 0 && (
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--mu)]">
              Drive-wise Tree Statistics
            </h3>
            <span className="font-mono text-xs text-[var(--mu)]">
              {activeStats.taggedTreesCount} individual tree tag(s) · {activeStats.survivalReportsCount} survival update(s)
            </span>
          </div>
          <div className="overflow-x-auto rounded-xl border border-[var(--bd)] bg-[var(--card)]/90">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--bg-alt)]/70">
                <tr className="border-b border-[var(--bd)] text-[var(--mu)]">
                  <th className="px-3 py-2">Plantation Drive</th>
                  <th className="px-3 py-2 text-right">Monitoring</th>
                  <th className="px-3 py-2 text-right">Planted</th>
                  <th className="px-3 py-2 text-right">Alive</th>
                  <th className="px-3 py-2 text-right">Dead</th>
                  <th className="px-3 py-2 text-right">Needs Attention</th>
                  <th className="px-3 py-2 text-right">Unclassified</th>
                  <th className="px-3 py-2">Last Update</th>
                </tr>
              </thead>
              <tbody>
                {activeStats.driveBreakdown.map((row) => (
                  <tr key={row.drive_id} className="border-b border-[var(--bd)] last:border-b-0">
                    <td className="px-3 py-2 font-semibold text-[var(--tx)]">
                      {row.drive_title}{' '}
                      <span className="font-mono text-[var(--mu)]">({row.drive_code})</span>
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">
                      {row.total_trees_monitoring.toLocaleString()}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">
                      {row.total_trees_planted.toLocaleString()}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-semibold text-[#15803d] tabular-nums">
                      {row.total_trees_alive.toLocaleString()}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-semibold text-[#dc2626] tabular-nums">
                      {row.total_trees_dead.toLocaleString()}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-semibold text-[#d97706] tabular-nums">
                      {row.trees_needing_attention.toLocaleString()}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-[var(--mu)] tabular-nums">
                      {row.unclassified_trees.toLocaleString()}
                    </td>
                    <td className="px-3 py-2 font-mono text-[var(--mu)]">
                      {row.last_survival_date ? `${row.last_survival_date} (${row.last_survival_by || 'Volunteer'})` : 'Tagged trees only'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
