import React, { useEffect, useState } from 'react';
import { ClipboardCheck, X } from 'lucide-react';
import { api } from '../api';
import { PlantationDrive, SurvivalReport } from '../types';

interface SurvivalUpdateModalProps {
  drives: PlantationDrive[];
  initialDriveId?: number;
  onClose: () => void;
  onSuccess: (report: SurvivalReport) => Promise<void>;
}

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export function SurvivalUpdateModal({
  drives,
  initialDriveId,
  onClose,
  onSuccess,
}: SurvivalUpdateModalProps) {
  const [driveId, setDriveId] = useState(
    initialDriveId ? String(initialDriveId) : drives[0] ? String(drives[0].id) : ''
  );
  const [totalPlanted, setTotalPlanted] = useState('50');
  const [aliveCount, setAliveCount] = useState('42');
  const [deadCount, setDeadCount] = useState('5');
  const [attentionCount, setAttentionCount] = useState('3');
  const [monitoringDate, setMonitoringDate] = useState(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    return () => {
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    };
  }, [photoPreviewUrl]);

  const plantedNum = Number(totalPlanted) || 0;
  const aliveNum = Number(aliveCount) || 0;
  const deadNum = Number(deadCount) || 0;
  const attentionNum = Number(attentionCount) || 0;
  const classifiedTotal = aliveNum + deadNum + attentionNum;
  const remainingUnclassified = plantedNum - classifiedTotal;
  const exceedsPlanted = classifiedTotal > plantedNum;

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = e.target.files?.[0] || null;
    if (!file) {
      setPhotoFile(null);
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
      setPhotoPreviewUrl(null);
      return;
    }
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setError('Invalid image format. Please choose a JPEG, PNG, or WebP photograph.');
      e.target.value = '';
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setError('Image exceeds the 5 MB file size limit.');
      e.target.value = '';
      return;
    }
    if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    setPhotoFile(file);
    setPhotoPreviewUrl(URL.createObjectURL(file));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!driveId) {
      setError('Please select a joined plantation drive.');
      return;
    }
    if (!Number.isInteger(plantedNum) || plantedNum <= 0) {
      setError('Total trees planted must be a positive whole number.');
      return;
    }
    if (
      !Number.isInteger(aliveNum) || aliveNum < 0 ||
      !Number.isInteger(deadNum) || deadNum < 0 ||
      !Number.isInteger(attentionNum) || attentionNum < 0
    ) {
      setError('Alive, dead, and needing attention counts cannot be negative or fractional.');
      return;
    }
    if (exceedsPlanted) {
      setError(
        `Trees Alive (${aliveNum}) + Dead (${deadNum}) + Needs Attention (${attentionNum}) = ${classifiedTotal} exceeds Total Trees Planted (${plantedNum}).`
      );
      return;
    }
    if (!monitoringDate) {
      setError('Monitoring date is required.');
      return;
    }

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('drive_id', driveId);
      fd.append('total_trees_planted', String(plantedNum));
      fd.append('total_trees_alive', String(aliveNum));
      fd.append('total_trees_dead', String(deadNum));
      fd.append('total_trees_needing_attention', String(attentionNum));
      fd.append('monitoring_date', monitoringDate);
      fd.append('notes', notes.trim());
      if (photoFile) fd.append('photo', photoFile);

      const res = await api.post<{ report: SurvivalReport }>('/api/survival-reports', fd);
      if (!res?.report?.id) {
        throw new Error('Server did not return a valid survival report record.');
      }
      await onSuccess(res.report);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-xl rounded-2xl border border-[var(--bd)] bg-[var(--card)] p-6 space-y-4 max-h-[90vh] overflow-y-auto shadow-2xl animate-fade-up"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-bold text-[var(--tx)] flex items-center gap-2">
              <ClipboardCheck className="h-5 w-5 text-[var(--g7)]" />
              Update Tree Survival Status
            </h3>
            <p className="text-xs text-[var(--mu)] mt-0.5">
              Every update is recorded as a new historical snapshot in SQL without overwriting previous monitoring records.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[var(--bd)] p-1.5 text-[var(--mu)] hover:text-[var(--tx)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div className="rounded-lg border border-red-300 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="block text-xs text-[var(--mu)] mb-1">Joined Plantation Drive</label>
            <select
              required
              value={driveId}
              onChange={(e) => setDriveId(e.target.value)}
              className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
            >
              {drives.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title} ({d.drive_code})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs text-[var(--mu)] mb-1">Total Trees Planted</label>
            <input
              type="number"
              min={1}
              step={1}
              required
              value={totalPlanted}
              onChange={(e) => setTotalPlanted(e.target.value)}
              className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm font-mono"
            />
          </div>

          <div>
            <label className="block text-xs text-[var(--mu)] mb-1">Monitoring Date</label>
            <input
              type="date"
              required
              value={monitoringDate}
              onChange={(e) => setMonitoringDate(e.target.value)}
              className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs text-[var(--mu)] mb-1">Number of Trees Alive</label>
            <input
              type="number"
              min={0}
              step={1}
              required
              value={aliveCount}
              onChange={(e) => setAliveCount(e.target.value)}
              className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm font-mono text-[#15803d] font-semibold"
            />
          </div>

          <div>
            <label className="block text-xs text-[var(--mu)] mb-1">Number of Trees Dead</label>
            <input
              type="number"
              min={0}
              step={1}
              required
              value={deadCount}
              onChange={(e) => setDeadCount(e.target.value)}
              className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm font-mono text-[#dc2626] font-semibold"
            />
          </div>

          <div>
            <label className="block text-xs text-[var(--mu)] mb-1">Trees Needing Attention</label>
            <input
              type="number"
              min={0}
              step={1}
              required
              value={attentionCount}
              onChange={(e) => setAttentionCount(e.target.value)}
              className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm font-mono text-[#d97706] font-semibold"
            />
          </div>

          <div className="flex flex-col justify-end">
            <div
              className={`rounded-lg border px-3 py-2 text-xs font-mono ${
                exceedsPlanted
                  ? 'border-red-400 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300'
                  : 'border-[var(--bd)] bg-[var(--bg)] text-[var(--tx)]'
              }`}
            >
              {exceedsPlanted
                ? `Exceeds planted by ${Math.abs(remainingUnclassified)}`
                : `Remaining Unclassified Trees: ${remainingUnclassified}`}
            </div>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs text-[var(--mu)] mb-1">Supporting Photograph (Optional, JPG/PNG/WebP max 5MB)</label>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handlePhotoChange}
              className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-1.5 text-xs"
            />
            {photoPreviewUrl && (
              <div className="mt-2 flex items-center gap-3">
                <img
                  src={photoPreviewUrl}
                  alt="Survival update preview"
                  className="h-20 w-28 rounded-lg object-cover border border-[var(--bd)]"
                />
                <span className="text-xs text-[var(--mu)]">{photoFile?.name}</span>
              </div>
            )}
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs text-[var(--mu)] mb-1">Progress Notes</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Field observations, survival causes, mulching, watering status..."
              className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[var(--bd)] px-4 py-2 text-xs font-semibold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting || exceedsPlanted}
            className="gt-btn-primary rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50 cursor-pointer"
          >
            {submitting ? 'Saving Record...' : 'Save Survival Update'}
          </button>
        </div>
      </form>
    </div>
  );
}
