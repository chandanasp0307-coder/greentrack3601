import React from 'react';

export function KpiGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="gt-card rounded-2xl p-5 space-y-3 animate-pulse">
          <div className="flex items-center justify-between">
            <div className="h-3 w-28 rounded bg-[var(--bd)]" />
            <div className="h-8 w-8 rounded-xl bg-[var(--g1)]" />
          </div>
          <div className="h-7 w-24 rounded bg-[var(--bd)]" />
          <div className="h-2.5 w-36 rounded bg-[var(--bd)]/70" />
        </div>
      ))}
    </div>
  );
}

export function CardListSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="gt-card rounded-2xl p-5 space-y-3 animate-pulse">
          <div className="h-4 w-44 rounded bg-[var(--bd)]" />
          <div className="h-3 w-full rounded bg-[var(--bd)]/70" />
          <div className="h-3 w-2/3 rounded bg-[var(--bd)]/70" />
          <div className="h-20 w-full rounded-xl bg-[var(--g1)]" />
        </div>
      ))}
    </div>
  );
}
