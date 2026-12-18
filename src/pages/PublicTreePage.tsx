import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { ArrowLeft, Calendar, ExternalLink, MapPin, Trees } from 'lucide-react';
import { api } from '../api';
import { TreeMonitoringRecord, TreePhoto, TreeRecord } from '../types';
import { getTreePublicUrl } from '../components/TreeQrModal';

interface PublicTreePageProps {
  treeUid: string;
  onBack: () => void;
}

export function PublicTreePage({ treeUid, onBack }: PublicTreePageProps) {
  const [tree, setTree] = useState<(TreeRecord & { drive_date?: string }) | null>(null);
  const [history, setHistory] = useState<TreeMonitoringRecord[]>([]);
  const [photos, setPhotos] = useState<TreePhoto[]>([]);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [qrServerFailed, setQrServerFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    setQrServerFailed(false);
    api
      .get<{ tree: TreeRecord & { drive_date?: string }; history: TreeMonitoringRecord[]; photos: TreePhoto[] }>(
        `/api/trees/public/${encodeURIComponent(treeUid)}`
      )
      .then((res) => {
        setTree(res.tree);
        setHistory(res.history);
        setPhotos(res.photos);
      })
      .catch((err) => setError((err as Error).message))
      .finally(() => setLoading(false));

    QRCode.toDataURL(getTreePublicUrl(treeUid), { width: 180, margin: 1 })
      .then(setQrDataUrl)
      .catch(() => {});
  }, [treeUid]);

  if (loading) {
    return <div className="h-64 animate-pulse rounded-xl border border-[var(--bd)] bg-[var(--card)]" />;
  }

  if (error || !tree) {
    return (
      <div className="mx-auto max-w-xl rounded-xl border border-[var(--bd)] bg-[var(--card)] p-6 space-y-4 text-center">
        <h1 className="text-xl font-bold text-[var(--tx)]">Tree Record Not Found</h1>
        <p className="text-sm text-[var(--mu)]">{error || 'The requested Tree ID does not exist.'}</p>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--g7)] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to GreenTrack 360
        </button>
      </div>
    );
  }

  const conditionColor =
    tree.current_condition === 'Healthy'
      ? 'text-[#15803d]'
      : tree.current_condition === 'Needs Attention'
      ? 'text-[#d97706]'
      : 'text-[#dc2626]';

  const qrDisplaySrc = !qrServerFailed && tree.qr_code_url ? tree.qr_code_url : qrDataUrl;
  const fallbackPhotos =
    photos.length > 0
      ? photos
      : tree.photo_url
      ? [
          {
            id: 0,
            tree_id: tree.id,
            monitoring_record_id: null,
            uploaded_by: tree.volunteer_id,
            uploader_name: tree.added_by_name,
            photo_url: tree.photo_url,
            caption: `${tree.tree_name} baseline photograph`,
            created_at: tree.planting_date,
          },
        ]
      : [];

  return (
    <div className="mx-auto max-w-4xl space-y-6 animate-fade-up">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--bd)] bg-[var(--card)] px-3.5 py-2 text-xs font-semibold text-[var(--tx)] hover:bg-[var(--g1)] cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to App
        </button>
        <span className="font-mono text-xs text-[var(--mu)]">Live Public Tree Passport · {tree.tree_uid}</span>
      </div>

      {/* Header Card */}
      <div className="gt-card gt-section-canopy rounded-3xl p-6 sm:p-7 grid gap-6 md:grid-cols-12 items-center">
        <div className="md:col-span-8 space-y-3">
          <div className="text-xs font-mono text-[var(--g7)]">
            Tree ID: {tree.tree_uid} · Condition:{' '}
            <strong className={conditionColor}>{tree.current_condition}</strong>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[var(--tx)]">{tree.tree_name}</h1>
          <p className="text-sm text-[var(--mu)]">
            Species: <strong className="text-[var(--tx)]">{tree.species}</strong>
            {tree.scientific_name ? (
              <span className="italic"> ({tree.scientific_name})</span>
            ) : null}
          </p>

          <div className="grid gap-2 sm:grid-cols-2 text-xs text-[var(--mu)] pt-2">
            <div className="flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5 text-[var(--g7)]" />
              <span>Planted: {tree.planting_date}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Trees className="h-3.5 w-3.5 text-[var(--g7)]" />
              <span>Drive: {tree.drive_title}</span>
            </div>
            <div className="flex items-center gap-1.5 sm:col-span-2">
              <MapPin className="h-3.5 w-3.5 text-[var(--g7)]" />
              <span>
                {tree.plantation_spot || tree.location_name} · GPS:{' '}
                <span className="font-mono">
                  {Number(tree.latitude).toFixed(6)}, {Number(tree.longitude).toFixed(6)}
                </span>
              </span>
            </div>
          </div>

          <div className="pt-2">
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${tree.latitude},${tree.longitude}`}
              target="_blank"
              rel="noopener noreferrer"
              className="gt-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              View on Google Maps
            </a>
          </div>
        </div>

        <div className="md:col-span-4 flex flex-col items-center justify-center rounded-2xl border border-[var(--bd)] bg-[var(--card)]/90 p-4">
          {qrDisplaySrc && (
            <img
              src={qrDisplaySrc}
              alt="Tree QR Code"
              onError={() => setQrServerFailed(true)}
              className="h-36 w-36 rounded-lg bg-white p-1.5"
            />
          )}
          <span className="mt-2 text-[11px] font-mono text-[var(--mu)] text-center">
            Scan to open live status
          </span>
        </div>
      </div>

      {/* Latest Photo & Gallery */}
      {fallbackPhotos.length > 0 && (
        <div className="gt-card rounded-2xl p-5 sm:p-6 space-y-3">
          <h2 className="font-display text-base font-bold text-[var(--tx)]">Latest Photographs</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {fallbackPhotos.map((p, idx) => (
              <div key={p.id} className="gt-card-interactive group overflow-hidden rounded-xl border border-[var(--bd)] bg-[var(--bg)]">
                <div className="aspect-[4/3] overflow-hidden">
                  <img
                    src={p.photo_url}
                    alt={p.caption || tree.tree_name}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                </div>
                <div className="p-2.5 text-xs">
                  <div className="font-medium text-[var(--tx)]">
                    {idx === 0 ? 'Latest Photo · ' : ''}
                    {p.caption || 'Field monitoring update'}
                  </div>
                  <div className="text-[var(--mu)] mt-0.5 font-mono">
                    {p.uploader_name ? `By ${p.uploader_name} · ` : ''}
                    {String(p.created_at).slice(0, 10)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Monitoring History Timeline */}
      <div className="gt-card rounded-2xl p-5 sm:p-6 space-y-3">
        <h2 className="font-display text-base font-bold text-[var(--tx)]">
          Monitoring History ({history.length} update{history.length === 1 ? '' : 's'})
        </h2>
        {history.length === 0 ? (
          <p className="text-sm text-[var(--mu)]">No monitoring updates recorded yet.</p>
        ) : (
          <div className="space-y-3">
            {history.map((h) => (
              <div key={h.id} className="rounded-xl border border-[var(--bd)] bg-[var(--bg)]/60 p-3.5 text-xs space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-[var(--tx)]">
                    {h.monitoring_date} · Condition: {h.tree_condition}
                  </span>
                  <span className="text-[var(--mu)]">
                    Recorded by: {h.volunteer_name || 'Field Steward'}
                  </span>
                </div>
                <p className="text-sm text-[var(--tx)]">{h.notes || 'Routine condition inspection.'}</p>
                {h.latitude && h.longitude && (
                  <div className="font-mono text-[var(--mu)]">
                    GPS: {Number(h.latitude).toFixed(6)}, {Number(h.longitude).toFixed(6)}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
