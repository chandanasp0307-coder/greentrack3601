import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { ExternalLink, QrCode } from 'lucide-react';
import { TreeRecord } from '../types';

interface TreeQrModalProps {
  tree: TreeRecord;
  onClose: () => void;
  onOpenPublicPage: (treeUid: string) => void;
}

export function getTreePublicUrl(treeUid: string): string {
  return `${window.location.origin}/?tree=${encodeURIComponent(treeUid)}`;
}

export function TreeQrModal({ tree, onClose, onOpenPublicPage }: TreeQrModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [serverQrFailed, setServerQrFailed] = useState(false);
  const publicUrl = getTreePublicUrl(tree.tree_uid);

  useEffect(() => {
    setServerQrFailed(false);
    QRCode.toDataURL(publicUrl, {
      width: 240,
      margin: 2,
      color: { dark: '#14532d', light: '#ffffff' },
    })
      .then(setQrDataUrl)
      .catch(() => {});
  }, [publicUrl]);

  const qrDisplaySrc = !serverQrFailed && tree.qr_code_url ? tree.qr_code_url : qrDataUrl;
  const qrDownloadHref = qrDataUrl || tree.qr_code_url || '';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-md rounded-2xl border border-[var(--bd)] bg-[var(--card)] p-6 space-y-4 shadow-2xl animate-fade-up">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-lg font-bold text-[var(--tx)] flex items-center gap-2">
            <QrCode className="h-4 w-4 text-[var(--g7)]" />
            Permanent Tree QR Tag
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[var(--bd)] px-3 py-1 text-xs font-semibold cursor-pointer"
          >
            Close
          </button>
        </div>

        <div className="flex flex-col items-center rounded-xl border border-[var(--bd)] bg-[var(--bg)] p-5 text-center">
          {qrDisplaySrc ? (
            <img
              src={qrDisplaySrc}
              alt={`QR Code for ${tree.tree_uid}`}
              onError={() => setServerQrFailed(true)}
              className="h-48 w-48 rounded-lg bg-white p-2"
            />
          ) : (
            <div className="h-48 w-48 animate-pulse rounded-lg bg-[var(--g1)]" />
          )}
          <div className="mt-3 font-mono text-sm font-bold text-[var(--g7)]">{tree.tree_uid}</div>
          <div className="text-base font-bold text-[var(--tx)]">{tree.tree_name}</div>
          <div className="text-xs text-[var(--mu)]">
            {tree.species} {tree.scientific_name ? `(${tree.scientific_name})` : ''} ·{' '}
            {tree.plantation_spot || tree.location_name}
          </div>
          <div className="mt-2 break-all rounded border border-[var(--bd)] bg-[var(--card)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--mu)]">
            {publicUrl}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          {qrDownloadHref && (
            <a
              href={qrDownloadHref}
              download={`${tree.tree_uid}_QR.png`}
              className="rounded-lg border border-[var(--g7)] px-3.5 py-2 text-xs font-semibold text-[var(--g7)] hover:bg-[var(--g1)]"
            >
              Download QR PNG
            </a>
          )}
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenPublicPage(tree.tree_uid);
            }}
            className="gt-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Open Public Tree Page
          </button>
        </div>
      </div>
    </div>
  );
}
