import React from 'react';

export function BarChart({
  labels,
  values,
  unit = '',
  barColor = '#059669',
}: {
  labels: string[];
  values: number[];
  unit?: string;
  barColor?: string;
}) {
  if (!labels.length) {
    return <p className="text-sm text-[var(--mu)] py-8 text-center">No data available for this period.</p>;
  }
  const max = Math.max(...values, 1);
  const width = Math.max(360, labels.length * 64);

  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 ${width} 200`} className="w-full min-w-[340px]" role="img" aria-label="Bar chart">
        <defs>
          <linearGradient id="gtBarGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#10b981" stopOpacity="1" />
            <stop offset="55%" stopColor={barColor} stopOpacity="0.96" />
            <stop offset="100%" stopColor="#14532d" stopOpacity="0.9" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75, 1].map((frac) => (
          <line
            key={frac}
            x1={12}
            x2={width - 12}
            y1={150 - frac * 116}
            y2={150 - frac * 116}
            stroke="currentColor"
            className="text-[var(--bd)]"
            strokeDasharray="3 3"
            strokeOpacity="0.7"
            strokeWidth="1"
          />
        ))}
        <line
          x1={12}
          x2={width - 12}
          y1={150}
          y2={150}
          stroke="currentColor"
          className="text-[var(--bd)]"
          strokeWidth="1.25"
        />
        {values.map((val, i) => {
          const barH = (val / max) * 116;
          const slotW = width / labels.length;
          const barW = Math.min(38, slotW - 18);
          const x = i * slotW + (slotW - barW) / 2;
          const y = 150 - barH;
          return (
            <g key={`${labels[i]}-${i}`} className="group cursor-default">
              <rect
                x={x}
                y={y}
                width={barW}
                height={Math.max(3, barH)}
                rx={6}
                fill="url(#gtBarGrad)"
                className="transition-all duration-200 group-hover:brightness-110"
              >
                <title>
                  {labels[i]}: {val.toLocaleString()} {unit}
                </title>
              </rect>
              <text
                x={x + barW / 2}
                y={Math.max(14, y - 6)}
                textAnchor="middle"
                className="fill-[var(--tx)] text-[10px] font-mono font-semibold opacity-80 group-hover:opacity-100 transition-opacity"
              >
                {val >= 1000 ? `${(val / 1000).toFixed(1)}k` : val.toLocaleString()}
              </text>
              <text x={x + barW / 2} y={174} textAnchor="middle" className="fill-[var(--mu)] text-[10px] font-medium">
                {labels[i].length > 10 ? `${labels[i].slice(0, 9)}…` : labels[i]}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function LineTrendChart({
  labels,
  values,
  unit = 'kg',
}: {
  labels: string[];
  values: number[];
  unit?: string;
}) {
  if (!labels.length) {
    return <p className="text-sm text-[var(--mu)] py-8 text-center">No trend data available.</p>;
  }
  const max = Math.max(...values, 1);
  const width = 460;
  const baseline = 148;
  const stepX = labels.length > 1 ? (width - 70) / (labels.length - 1) : 0;
  const points = values.map((v, i) => {
    const x = labels.length > 1 ? 35 + i * stepX : width / 2;
    const y = baseline - (v / max) * 108;
    return { x, y, v, label: labels[i] };
  });
  const polyline = points.map((p) => `${p.x},${p.y}`).join(' ');
  const areaPoints =
    points.length > 1
      ? `${points[0].x},${baseline} ${polyline} ${points[points.length - 1].x},${baseline}`
      : '';

  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 ${width} 188`} className="w-full min-w-[320px]" role="img" aria-label="Trend line chart">
        <defs>
          <linearGradient id="gtLineArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#10b981" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#10b981" stopOpacity="0.02" />
          </linearGradient>
          <filter id="gtLineGlow" x="-10%" y="-20%" width="120%" height="140%">
            <feDropShadow dx="0" dy="3" stdDeviation="2.5" floodColor="#059669" floodOpacity="0.24" />
          </filter>
        </defs>
        {[0.25, 0.5, 0.75, 1].map((frac) => (
          <line
            key={frac}
            x1={24}
            x2={width - 24}
            y1={baseline - frac * 108}
            y2={baseline - frac * 108}
            stroke="currentColor"
            className="text-[var(--bd)]"
            strokeDasharray="3 3"
            strokeOpacity="0.7"
            strokeWidth="1"
          />
        ))}
        <line
          x1={24}
          x2={width - 24}
          y1={baseline}
          y2={baseline}
          stroke="currentColor"
          className="text-[var(--bd)]"
          strokeWidth="1.25"
        />
        {areaPoints && <polygon points={areaPoints} fill="url(#gtLineArea)" />}
        {points.length > 1 && (
          <polyline
            points={polyline}
            fill="none"
            stroke="#059669"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            filter="url(#gtLineGlow)"
          />
        )}
        {points.map((p, idx) => (
          <g key={`${p.label}-${idx}`} className="group cursor-default">
            <circle
              cx={p.x}
              cy={p.y}
              r="5"
              fill="#10b981"
              stroke="#ffffff"
              strokeWidth="2"
              className="transition-all duration-150 group-hover:fill-[#14532d]"
            >
              <title>
                {p.label}: {p.v.toLocaleString()} {unit}
              </title>
            </circle>
            <text
              x={p.x}
              y={Math.max(14, p.y - 10)}
              textAnchor="middle"
              className="fill-[var(--tx)] text-[10px] font-mono font-semibold opacity-80 group-hover:opacity-100"
            >
              {p.v >= 1000 ? `${(p.v / 1000).toFixed(1)}t` : `${p.v}`}
            </text>
            {(points.length <= 8 || idx === 0 || idx === points.length - 1 || idx % Math.ceil(points.length / 6) === 0) && (
              <text x={p.x} y={172} textAnchor="middle" className="fill-[var(--mu)] text-[10px] font-medium">
                {p.label}
              </text>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}

export function HealthDistributionBar({
  healthy,
  unhealthy,
  dead,
}: {
  healthy: number;
  unhealthy: number;
  dead: number;
}) {
  const total = healthy + unhealthy + dead || 1;
  return (
    <div>
      <div className="flex h-3.5 w-full overflow-hidden rounded-full bg-[var(--g1)] p-0.5 gap-0.5 border border-[var(--bd)]/60">
        {healthy > 0 && (
          <div
            style={{ width: `${(healthy / total) * 100}%` }}
            className="rounded-l-full bg-gradient-to-r from-[#14532d] to-[#059669] transition-all duration-300"
          />
        )}
        {unhealthy > 0 && (
          <div
            style={{ width: `${(unhealthy / total) * 100}%` }}
            className="bg-[#f59e0b] transition-all duration-300"
          />
        )}
        {dead > 0 && (
          <div
            style={{ width: `${(dead / total) * 100}%` }}
            className="rounded-r-full bg-[#dc2626] transition-all duration-300"
          />
        )}
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-4 text-xs text-[var(--mu)] tabular-nums">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#059669]" />
          Healthy: <strong className="text-[var(--tx)]">{healthy.toLocaleString()}</strong>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#f59e0b]" />
          Needs Attention / At Risk: <strong className="text-[var(--tx)]">{unhealthy.toLocaleString()}</strong>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#dc2626]" />
          Not Surviving / Dead: <strong className="text-[var(--tx)]">{dead.toLocaleString()}</strong>
        </span>
      </div>
    </div>
  );
}

export function DonutBreakdownChart({
  segments,
}: {
  segments: Array<{ label: string; value: number; color: string }>;
}) {
  const total = segments.reduce((sum, s) => sum + s.value, 0);
  if (total === 0) {
    return <p className="text-sm text-[var(--mu)] py-6 text-center">No survival classification data yet.</p>;
  }
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="flex flex-wrap items-center gap-6">
      <div className="relative h-36 w-36 shrink-0">
        <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90" role="img" aria-label="Distribution donut chart">
          <circle cx="70" cy="70" r={radius} fill="none" stroke="var(--g1)" strokeWidth="16" />
          {segments.map((seg) => {
            const pct = seg.value / total;
            const dash = pct * circumference;
            const currOffset = offset;
            offset += dash;
            return (
              <circle
                key={seg.label}
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth="16"
                strokeDasharray={`${dash} ${circumference}`}
                strokeDashoffset={-currOffset}
                strokeLinecap="butt"
                className="transition-opacity duration-150 hover:opacity-85"
              >
                <title>
                  {seg.label}: {seg.value.toLocaleString()} ({(pct * 100).toFixed(1)}%)
                </title>
              </circle>
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-display text-lg font-extrabold text-[var(--tx)] tabular-nums">
            {total.toLocaleString()}
          </span>
          <span className="text-[10px] font-medium uppercase tracking-wider text-[var(--mu)]">Total</span>
        </div>
      </div>

      <div className="flex-1 min-w-[160px] space-y-2.5 text-xs">
        {segments.map((seg) => {
          const pct = ((seg.value / total) * 100).toFixed(1);
          return (
            <div key={seg.label} className="flex items-center justify-between gap-2 rounded-lg px-2 py-1 hover:bg-[var(--bg)]/80 transition-colors">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: seg.color }} />
                <span className="text-[var(--tx)] font-medium">{seg.label}</span>
              </div>
              <span className="font-mono text-[var(--mu)] tabular-nums">
                <strong className="text-[var(--tx)]">{seg.value.toLocaleString()}</strong> ({pct}%)
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
