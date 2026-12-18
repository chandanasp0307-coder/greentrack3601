import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  CheckCircle2,
  Crosshair,
  Download,
  Edit3,
  ExternalLink,
  MapPin,
  QrCode,
  Trees,
  X,
} from 'lucide-react';
import { api } from '../api';
import {
  AgeCategory,
  PlantationDrive,
  RegisterTreeResponse,
  SPECIES_RATES,
  TreeCondition,
  TreeRecord,
} from '../types';
import { getTreePublicUrl } from './TreeQrModal';

interface RegisterTreeModalProps {
  drives: PlantationDrive[];
  initialDrive?: PlantationDrive;
  onClose: () => void;
  onSuccess: (tree: TreeRecord) => Promise<void>;
  onOpenPublicTree?: (treeUid: string) => void;
}

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export function RegisterTreeModal({
  drives,
  initialDrive,
  onClose,
  onSuccess,
  onOpenPublicTree,
}: RegisterTreeModalProps) {
  const defaultDrive = initialDrive || drives[0];
  const defaultSpecies = defaultDrive?.species.split(',')[0].trim() || 'Neem';

  const [driveId, setDriveId] = useState(defaultDrive ? String(defaultDrive.id) : '');
  const [treeName, setTreeName] = useState('');
  const [species, setSpecies] = useState(defaultSpecies);
  const [scientificName, setScientificName] = useState(
    SPECIES_RATES[defaultSpecies]?.scientific || 'Azadirachta indica'
  );
  const [plantingDate, setPlantingDate] = useState(new Date().toISOString().slice(0, 10));
  const [locationName, setLocationName] = useState(defaultDrive?.location_name || '');
  const [latitude, setLatitude] = useState(defaultDrive ? String(defaultDrive.latitude) : '');
  const [longitude, setLongitude] = useState(defaultDrive ? String(defaultDrive.longitude) : '');
  const [gpsMode, setGpsMode] = useState<'gps' | 'manual'>('manual');
  const [gpsNotice, setGpsNotice] = useState<string | null>(null);
  const [condition, setCondition] = useState<TreeCondition>('Healthy');
  const [ageCategory, setAgeCategory] = useState<AgeCategory>('Sapling');
  const [notes, setNotes] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Post-registration success card state
  const [registeredTree, setRegisteredTree] = useState<TreeRecord | null>(null);
  const [qrFallbackDataUrl, setQrFallbackDataUrl] = useState<string>('');
  const [qrServerImgFailed, setQrServerImgFailed] = useState(false);

  useEffect(() => {
    return () => {
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    };
  }, [photoPreviewUrl]);

  useEffect(() => {
    if (!registeredTree?.tree_uid) {
      setQrFallbackDataUrl('');
      setQrServerImgFailed(false);
      return;
    }
    const targetUrl = getTreePublicUrl(registeredTree.tree_uid);
    QRCode.toDataURL(targetUrl, {
      width: 320,
      margin: 2,
      color: { dark: '#14532d', light: '#ffffff' },
    })
      .then(setQrFallbackDataUrl)
      .catch(() => {});
  }, [registeredTree?.tree_uid]);

  const handleDriveChange = (nextId: string) => {
    setDriveId(nextId);
    const drv = drives.find((d) => String(d.id) === nextId);
    if (drv) {
      setLocationName(drv.location_name);
      setLatitude(String(drv.latitude));
      setLongitude(String(drv.longitude));
      const firstSpecies = drv.species.split(',')[0].trim();
      if (firstSpecies) {
        setSpecies(firstSpecies);
        if (SPECIES_RATES[firstSpecies]) {
          setScientificName(SPECIES_RATES[firstSpecies].scientific);
        }
      }
    }
  };

  const handleCaptureGps = () => {
    setError(null);
    setGpsNotice(null);
    setGpsMode('gps');
    if (!navigator.geolocation) {
      setError('Geolocation is not supported in this browser. Please enter GPS coordinates manually.');
      setGpsMode('manual');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude.toFixed(6);
        const lng = pos.coords.longitude.toFixed(6);
        setLatitude(lat);
        setLongitude(lng);
        setGpsNotice(`Location captured successfully: ${lat}, ${lng}`);
      },
      (err) => {
        setError(`GPS permission denied or unavailable (${err.message}). You can enter GPS coordinates manually below.`);
        setGpsMode('manual');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = e.target.files?.[0] || null;
    if (!file) {
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
      setPhotoFile(null);
      setPhotoPreviewUrl(null);
      return;
    }
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setError('Invalid file type. Only JPEG, PNG, and WebP tree photographs are allowed.');
      e.target.value = '';
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setError('Photograph size exceeds the 5 MB limit.');
      e.target.value = '';
      return;
    }
    if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    setPhotoFile(file);
    setPhotoPreviewUrl(URL.createObjectURL(file));
  };

  const handleRegisterAnother = () => {
    setRegisteredTree(null);
    setQrFallbackDataUrl('');
    setQrServerImgFailed(false);
    setError(null);
    setGpsNotice(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    if (!driveId) {
      setError('Please select a joined plantation drive.');
      return;
    }
    if (!treeName.trim()) {
      setError('Tree Name / Tag Label is required.');
      return;
    }
    if (!species.trim()) {
      setError('Tree Species is required.');
      return;
    }
    if (!locationName.trim()) {
      setError('Plantation Spot / Zone is required.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(plantingDate)) {
      setError('Please select a valid planting date.');
      return;
    }
    const latNum = Number(latitude);
    const lngNum = Number(longitude);
    if (
      latitude.trim() === '' ||
      longitude.trim() === '' ||
      Number.isNaN(latNum) ||
      Number.isNaN(lngNum) ||
      latNum < -90 ||
      latNum > 90 ||
      lngNum < -180 ||
      lngNum > 180
    ) {
      setError('Please provide valid GPS Latitude (-90 to 90) and Longitude (-180 to 180).');
      return;
    }

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('drive_id', driveId);
      fd.append('tree_name', treeName.trim());
      fd.append('species', species.trim());
      fd.append('scientific_name', scientificName.trim());
      fd.append('planting_date', plantingDate);
      fd.append('location_name', locationName.trim());
      fd.append('plantation_spot', locationName.trim());
      fd.append('latitude', String(latNum));
      fd.append('longitude', String(lngNum));
      fd.append('initial_condition', condition);
      fd.append('current_condition', condition);
      fd.append('age_category', ageCategory);
      fd.append('maintenance_notes', notes.trim());
      fd.append('notes', notes.trim());
      if (photoFile) fd.append('photo', photoFile);

      const selectedDrive = drives.find((d) => String(d.id) === driveId);
      const res = await api.post<RegisterTreeResponse>('/api/trees', fd);

      const createdTree: TreeRecord | null = res?.tree?.tree_uid
        ? res.tree
        : res?.tree_uid && (res?.tree_id || res?.success)
        ? {
            id: Number(res.tree_id || 0),
            tree_id: Number(res.tree_id || 0),
            tree_uid: res.tree_uid,
            drive_id: Number(res.drive_id || driveId),
            drive_title: selectedDrive?.title || '',
            drive_code: selectedDrive?.drive_code || '',
            drive_status: selectedDrive?.status || 'published',
            volunteer_id: res.volunteer_id ?? null,
            added_by_name: null,
            added_by_email: null,
            tree_name: res.tree_name || treeName.trim(),
            species: res.species || species.trim(),
            scientific_name: res.scientific_name ?? scientificName.trim(),
            planting_date: res.planting_date || plantingDate,
            location_name: res.plantation_spot || locationName.trim(),
            plantation_spot: res.plantation_spot || locationName.trim(),
            latitude: Number(res.latitude ?? latNum),
            longitude: Number(res.longitude ?? lngNum),
            initial_condition: res.initial_condition || condition,
            current_condition: res.initial_condition || condition,
            photo_url: res.photo_url ?? null,
            qr_code_url: res.qr_code_url ?? null,
            public_passport_url: res.public_passport_url ?? null,
            monitoring_count: 1,
            last_monitored_date: res.planting_date || plantingDate,
            latest_notes: notes.trim() || null,
            last_updated_by_name: null,
            latest_photo_url: res.photo_url ?? null,
            created_at: res.created_at,
          }
        : null;

      if (!createdTree || !createdTree.tree_uid || !(createdTree.tree_id || createdTree.id)) {
        throw new Error('Tree registration failed: server returned an incomplete database response.');
      }

      // Reset form fields cleanly
      setTreeName('');
      setNotes('');
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
      setPhotoFile(null);
      setPhotoPreviewUrl(null);

      // Show post-registration success + QR card and refresh parent dashboard/lists immediately
      setRegisteredTree(createdTree);
      await onSuccess(createdTree);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  if (registeredTree) {
    const publicPassportFullUrl = getTreePublicUrl(registeredTree.tree_uid);
    const qrDisplaySrc =
      !qrServerImgFailed && registeredTree.qr_code_url
        ? registeredTree.qr_code_url
        : qrFallbackDataUrl;
    const qrDownloadHref = qrFallbackDataUrl || registeredTree.qr_code_url || '';
    const treePhotoSrc = registeredTree.latest_photo_url || registeredTree.photo_url;

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
        <div className="w-full max-w-xl rounded-2xl border border-[var(--bd)] bg-[var(--card)] p-6 space-y-4 max-h-[90vh] overflow-y-auto shadow-2xl animate-fade-up">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="h-6 w-6 text-[var(--g7)] shrink-0 mt-0.5" />
              <div>
                <h3 className="font-display text-lg font-bold text-[var(--tx)]">Tree Registration Successful</h3>
                <p className="text-xs text-[var(--mu)] mt-0.5">
                  Saved to database with permanent Tree Passport &amp; QR code.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[var(--bd)] p-1.5 text-[var(--mu)] hover:text-[var(--tx)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-12 rounded-xl border border-[var(--bd)] bg-[var(--bg)] p-4">
            <div className="sm:col-span-7 space-y-2 text-xs">
              <div>
                <span className="text-[var(--mu)]">Tree ID:</span>{' '}
                <strong className="font-mono text-[var(--g7)]">{registeredTree.tree_uid}</strong>{' '}
                <span className="font-mono text-[var(--mu)]">
                  (#{registeredTree.tree_id || registeredTree.id})
                </span>
              </div>
              <div>
                <span className="text-[var(--mu)]">Tree Name:</span>{' '}
                <strong className="text-[var(--tx)] text-sm">{registeredTree.tree_name}</strong>
              </div>
              <div>
                <span className="text-[var(--mu)]">Species:</span>{' '}
                <strong className="text-[var(--tx)]">{registeredTree.species}</strong>
                {registeredTree.scientific_name ? (
                  <span className="italic text-[var(--mu)]"> ({registeredTree.scientific_name})</span>
                ) : null}
              </div>
              <div>
                <span className="text-[var(--mu)]">Plantation Drive:</span>{' '}
                <strong className="text-[var(--tx)]">
                  {registeredTree.drive_title}
                  {registeredTree.drive_code ? ` (${registeredTree.drive_code})` : ''}
                </strong>
              </div>
              <div className="flex items-start gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-[var(--g7)] shrink-0 mt-0.5" />
                <div>
                  <div>
                    <strong className="text-[var(--tx)]">
                      {registeredTree.plantation_spot || registeredTree.location_name}
                    </strong>
                  </div>
                  <div className="font-mono text-[var(--mu)]">
                    GPS: {Number(registeredTree.latitude).toFixed(6)},{' '}
                    {Number(registeredTree.longitude).toFixed(6)}
                  </div>
                </div>
              </div>
              <div>
                <span className="text-[var(--mu)]">Planting Date:</span>{' '}
                <span className="font-mono text-[var(--tx)]">{registeredTree.planting_date}</span> ·{' '}
                <span className="text-[var(--mu)]">Condition:</span>{' '}
                <strong className="text-[var(--g7)]">{registeredTree.current_condition}</strong>
              </div>

              {treePhotoSrc && (
                <div className="pt-2">
                  <div className="text-[11px] text-[var(--mu)] mb-1">Uploaded Tree Photograph</div>
                  <img
                    src={treePhotoSrc}
                    alt={registeredTree.tree_name}
                    referrerPolicy="no-referrer"
                    className="h-28 w-full max-w-[220px] rounded-lg object-cover border border-[var(--bd)]"
                  />
                </div>
              )}
            </div>

            <div className="sm:col-span-5 flex flex-col items-center justify-center rounded-lg border border-[var(--bd)] bg-[var(--card)] p-3 text-center">
              {qrDisplaySrc ? (
                <img
                  src={qrDisplaySrc}
                  alt={`QR Code for ${registeredTree.tree_uid}`}
                  onError={() => setQrServerImgFailed(true)}
                  className="h-40 w-40 rounded-lg bg-white p-1.5 border border-[var(--bd)]"
                />
              ) : (
                <div className="flex h-40 w-40 items-center justify-center rounded-lg bg-[var(--g1)] text-xs text-[var(--mu)]">
                  <QrCode className="h-8 w-8 text-[var(--g7)]" />
                </div>
              )}
              <div className="mt-2 font-mono text-[11px] font-bold text-[var(--g7)]">
                {registeredTree.tree_uid}
              </div>
              <div className="mt-1 break-all text-[10px] font-mono text-[var(--mu)]">
                {publicPassportFullUrl}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              {qrDownloadHref && (
                <a
                  href={qrDownloadHref}
                  download={`${registeredTree.tree_uid}_QR.png`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--g7)] px-3.5 py-2 text-xs font-semibold text-[var(--g7)] hover:bg-[var(--g1)]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download QR Code
                </a>
              )}
              {onOpenPublicTree ? (
                <button
                  type="button"
                  onClick={() => onOpenPublicTree(registeredTree.tree_uid)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--g7)] px-3.5 py-2 text-xs font-semibold text-white hover:brightness-110 cursor-pointer"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  View Tree Passport
                </button>
              ) : (
                <a
                  href={publicPassportFullUrl}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--g7)] px-3.5 py-2 text-xs font-semibold text-white hover:brightness-110"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  View Tree Passport
                </a>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleRegisterAnother}
                className="rounded-lg border border-[var(--bd)] px-3 py-2 text-xs font-semibold text-[var(--tx)] hover:bg-[var(--g1)] cursor-pointer"
              >
                Register Another
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-[var(--bd)] px-3.5 py-2 text-xs font-semibold text-[var(--tx)] hover:bg-[var(--g1)] cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-2xl rounded-2xl border border-[var(--bd)] bg-[var(--card)] p-6 space-y-4 max-h-[90vh] overflow-y-auto shadow-2xl animate-fade-up"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-bold text-[var(--tx)] flex items-center gap-2">
              <Trees className="h-5 w-5 text-[var(--g7)]" />
              Register Newly Planted Tree
            </h3>
            <p className="text-xs text-[var(--mu)] mt-0.5">
              Every registered sapling receives a unique Tree ID, GPS record, and permanent public QR passport.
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
        {gpsNotice && (
          <div className="rounded-lg border border-emerald-300 bg-[var(--g1)] px-3 py-2 text-xs font-medium text-[var(--g9)]">
            {gpsNotice}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="block text-xs text-[var(--mu)] mb-1">Joined Plantation Drive</label>
            <select
              required
              value={driveId}
              onChange={(e) => handleDriveChange(e.target.value)}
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
            <label className="block text-xs text-[var(--mu)] mb-1">Tree Name / Tag Label</label>
            <input
              required
              value={treeName}
              onChange={(e) => setTreeName(e.target.value)}
              placeholder="Neem sapling #14"
              className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs text-[var(--mu)] mb-1">Species</label>
            <input
              list="tree-species-opts"
              required
              value={species}
              onChange={(e) => {
                const sp = e.target.value;
                setSpecies(sp);
                if (SPECIES_RATES[sp]) setScientificName(SPECIES_RATES[sp].scientific);
              }}
              placeholder="Neem"
              className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
            />
            <datalist id="tree-species-opts">
              {Object.keys(SPECIES_RATES).map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </div>

          <div>
            <label className="block text-xs text-[var(--mu)] mb-1">Scientific Name</label>
            <input
              value={scientificName}
              onChange={(e) => setScientificName(e.target.value)}
              placeholder="Azadirachta indica"
              className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm italic"
            />
          </div>

          <div>
            <label className="block text-xs text-[var(--mu)] mb-1">Planting Date</label>
            <input
              type="date"
              required
              value={plantingDate}
              onChange={(e) => setPlantingDate(e.target.value)}
              className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
            />
          </div>

          {/* GPS Capture vs Manual Entry */}
          <div className="sm:col-span-2 rounded-lg border border-[var(--bd)] bg-[var(--bg)] p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--tx)]">GPS Coordinates</span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCaptureGps}
                  className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                    gpsMode === 'gps'
                      ? 'bg-[var(--g7)] text-white'
                      : 'border border-[var(--g7)] text-[var(--g7)] hover:bg-[var(--g1)]'
                  }`}
                >
                  <Crosshair className="h-3.5 w-3.5" />
                  Capture GPS Location
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGpsMode('manual');
                    setGpsNotice(null);
                  }}
                  className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                    gpsMode === 'manual'
                      ? 'bg-[var(--g7)] text-white'
                      : 'border border-[var(--bd)] text-[var(--tx)] hover:bg-[var(--g1)]'
                  }`}
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Enter Location Manually
                </button>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">GPS Latitude</label>
                <input
                  type="number"
                  step="any"
                  required
                  value={latitude}
                  onChange={(e) => setLatitude(e.target.value)}
                  placeholder="13.167914"
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--card)] px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">GPS Longitude</label>
                <input
                  type="number"
                  step="any"
                  required
                  value={longitude}
                  onChange={(e) => setLongitude(e.target.value)}
                  placeholder="77.558348"
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--card)] px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">Plantation Spot / Zone</label>
                <input
                  required
                  value={locationName}
                  onChange={(e) => setLocationName(e.target.value)}
                  placeholder="Doddaballapur Farms"
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--card)] px-3 py-2 text-sm"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs text-[var(--mu)] mb-1">Initial Condition</label>
            <select
              value={condition}
              onChange={(e) => setCondition(e.target.value as TreeCondition)}
              className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
            >
              <option value="Healthy">Healthy</option>
              <option value="Needs Attention">Needs Attention</option>
              <option value="Not Surviving">Not Surviving</option>
            </select>
          </div>

          <div>
            <label className="block text-xs text-[var(--mu)] mb-1">Tree Age Category</label>
            <select
              value={ageCategory}
              onChange={(e) => setAgeCategory(e.target.value as AgeCategory)}
              className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
            >
              <option value="Sapling">Sapling (0–2 yrs)</option>
              <option value="Young">Young (2–5 yrs)</option>
              <option value="Mature">Mature (5+ yrs)</option>
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs text-[var(--mu)] mb-1">Tree Photo (Optional, JPG/PNG/WebP max 5MB)</label>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handlePhotoChange}
              className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-1.5 text-xs"
            />
          </div>

          {photoPreviewUrl && (
            <div className="sm:col-span-2 flex items-center gap-3 rounded-lg border border-[var(--bd)] bg-[var(--bg)] p-2.5">
              <img
                src={photoPreviewUrl}
                alt="Selected tree preview"
                className="h-20 w-28 rounded-lg object-cover border border-[var(--bd)]"
              />
              <div className="flex-1 text-xs">
                <div className="font-semibold text-[var(--tx)]">{photoFile?.name}</div>
                <div className="text-[var(--mu)]">
                  {photoFile ? `${(photoFile.size / 1024).toFixed(1)} KB · Ready to upload` : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
                  setPhotoFile(null);
                  setPhotoPreviewUrl(null);
                }}
                className="rounded border border-[var(--bd)] px-2.5 py-1 text-xs text-[var(--mu)] hover:text-red-600 cursor-pointer"
              >
                Remove
              </button>
            </div>
          )}

          <div className="sm:col-span-2">
            <label className="block text-xs text-[var(--mu)] mb-1">Growth &amp; Maintenance Notes</label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Soil moisture, sapling guard, watering log, growth observations, maintenance activities..."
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
            disabled={submitting}
            className="gt-btn-primary rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50 cursor-pointer"
          >
            {submitting ? 'Registering Tree...' : 'Register Tree & Generate QR'}
          </button>
        </div>
      </form>
    </div>
  );
}
