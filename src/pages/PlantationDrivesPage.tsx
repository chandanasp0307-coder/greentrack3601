import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Crosshair,
  Edit3,
  ExternalLink,
  Eye,
  HeartPulse,
  History,
  MapPin,
  MessageSquare,
  Navigation,
  Plus,
  QrCode,
  Search,
  Trash2,
  Trees,
  Users,
  X,
} from 'lucide-react';
import { api } from '../api';
import {
  FeedbackItem,
  LocationSite,
  MonitoringSummary,
  PlantationDrive,
  SPECIES_RATES,
  SurvivalReport,
  TreeCondition,
  TreeMonitoringRecord,
  TreePhoto,
  TreeRecord,
  User,
} from '../types';
import { TreeQrModal } from '../components/TreeQrModal';
import { TreeMonitoringStatsBar } from '../components/TreeMonitoringStatsBar';
import { RegisterTreeModal } from '../components/RegisterTreeModal';
import { SurvivalUpdateModal } from '../components/SurvivalUpdateModal';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useToast } from '../components/ToastContext';
import saplingPlantingImg from '../assets/images/sapling_planting_drive_1797397339404.jpg';

interface PlantationDrivesPageProps {
  user: User | null;
  locations: LocationSite[];
  drives: PlantationDrive[];
  trees: TreeRecord[];
  monitoringSummary: MonitoringSummary | null;
  survivalReports: SurvivalReport[];
  feedback: FeedbackItem[];
  initialSubTab?: 'drives' | 'joined' | 'monitoring' | 'locations';
  onRefresh: () => Promise<void>;
  onViewOnMap: (locationId: number) => void;
  onRequireLogin: () => void;
  onOpenPublicTree: (treeUid: string) => void;
}

export function PlantationDrivesPage({
  user,
  locations,
  drives,
  trees,
  monitoringSummary,
  survivalReports,
  feedback,
  initialSubTab = 'drives',
  onRefresh,
  onViewOnMap,
  onRequireLogin,
  onOpenPublicTree,
}: PlantationDrivesPageProps) {
  const toast = useToast();
  const isAdmin = user?.role === 'admin';
  const [subTab, setSubTab] = useState<'drives' | 'joined' | 'monitoring' | 'locations' | 'feedback'>(initialSubTab);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  // Drive Create / Edit Modal (Admin)
  const [showDriveModal, setShowDriveModal] = useState(false);
  const [editingDriveId, setEditingDriveId] = useState<number | null>(null);
  const [driveImageFile, setDriveImageFile] = useState<File | null>(null);
  const [driveImagePreviewUrl, setDriveImagePreviewUrl] = useState<string | null>(null);
  const [driveSaving, setDriveSaving] = useState(false);
  const [driveModalError, setDriveModalError] = useState<string | null>(null);
  const [driveSavedMessage, setDriveSavedMessage] = useState<string | null>(null);
  const [driveForm, setDriveForm] = useState({
    title: '',
    description: '',
    drive_date: new Date().toISOString().slice(0, 10),
    drive_time: '08:00',
    location_id: '',
    location_name: '',
    latitude: '12.9716',
    longitude: '77.5946',
    target_trees: '500',
    species: 'Neem',
    volunteer_capacity: '50',
    instructions: '',
    status: 'published' as 'draft' | 'published' | 'cancelled' | 'completed',
  });

  // Drive Details, Join/Leave, Delete Confirm Modals
  const [detailDrive, setDetailDrive] = useState<PlantationDrive | null>(null);
  const [confirmJoinDrive, setConfirmJoinDrive] = useState<PlantationDrive | null>(null);
  const [confirmLeaveDrive, setConfirmLeaveDrive] = useState<PlantationDrive | null>(null);
  const [confirmDeleteDrive, setConfirmDeleteDrive] = useState<PlantationDrive | null>(null);
  const [deletingDrive, setDeletingDrive] = useState(false);

  // Tree Monitoring Search, Filters, Sort, Pagination
  const [treeSearch, setTreeSearch] = useState('');
  const [treeDriveFilter, setTreeDriveFilter] = useState('');
  const [treeSpeciesFilter, setTreeSpeciesFilter] = useState('');
  const [treeConditionFilter, setTreeConditionFilter] = useState('');
  const [treeSort, setTreeSort] = useState<'newest' | 'date_desc' | 'name_asc' | 'condition'>('newest');
  const [treePage, setTreePage] = useState(1);

  // Admin Drive Volunteers Modal
  const [volunteersDrive, setVolunteersDrive] = useState<PlantationDrive | null>(null);
  const [driveVolunteers, setDriveVolunteers] = useState<any[]>([]);

  // Tree Registration & Survival Modals
  const [showAddTreeModal, setShowAddTreeModal] = useState(false);
  const [addTreePreselectedDrive, setAddTreePreselectedDrive] = useState<PlantationDrive | undefined>(undefined);
  const [showSurvivalModal, setShowSurvivalModal] = useState(false);
  const [survivalPreselectedDrive, setSurvivalPreselectedDrive] = useState<PlantationDrive | undefined>(undefined);

  // Tree Details Modal
  const [detailTree, setDetailTree] = useState<TreeRecord | null>(null);

  // Tree Monitoring Update Modal
  const [monitorTree, setMonitorTree] = useState<TreeRecord | null>(null);
  const [monitorPhotoFile, setMonitorPhotoFile] = useState<File | null>(null);
  const [monitorPhotoPreviewUrl, setMonitorPhotoPreviewUrl] = useState<string | null>(null);
  const [monitorModalError, setMonitorModalError] = useState<string | null>(null);
  const [monitorModalSubmitting, setMonitorModalSubmitting] = useState(false);
  const [monitorForm, setMonitorForm] = useState({
    monitoring_date: new Date().toISOString().slice(0, 10),
    tree_condition: 'Healthy' as TreeCondition,
    observations: '',
    maintenance_notes: '',
    latitude: '',
    longitude: '',
    caption: '',
  });

  // Admin Edit Tree Modal
  const [editTree, setEditTree] = useState<TreeRecord | null>(null);
  const [editTreeForm, setEditTreeForm] = useState({
    tree_name: '',
    species: '',
    scientific_name: '',
    planting_date: '',
    location_name: '',
    latitude: '',
    longitude: '',
    current_condition: 'Healthy' as TreeCondition,
  });

  // Tree History & Photos Modal
  const [historyTree, setHistoryTree] = useState<TreeRecord | null>(null);
  const [treeHistory, setTreeHistory] = useState<TreeMonitoringRecord[]>([]);
  const [treePhotos, setTreePhotos] = useState<TreePhoto[]>([]);

  // Tree QR Code Modal
  const [qrTree, setQrTree] = useState<TreeRecord | null>(null);

  // Location Modal (Admin)
  const [showLocModal, setShowLocModal] = useState(false);
  const [locForm, setLocForm] = useState({
    name: '',
    address: '',
    city: '',
    state: '',
    latitude: '',
    longitude: '',
    area_hectares: '2.5',
    soil_type: 'Loamy',
  });

  // Feedback form
  const [fbDriveId, setFbDriveId] = useState('');
  const [fbRating, setFbRating] = useState('5');
  const [fbComment, setFbComment] = useState('');

  const joinedDrives = useMemo(() => drives.filter((d) => d.joined), [drives]);

  // Visible trees for Admin or Volunteer
  const visibleTrees = useMemo(() => {
    if (!isAdmin && user) {
      const joinedIds = new Set(joinedDrives.map((d) => d.id));
      return trees.filter((t) => joinedIds.has(t.drive_id));
    }
    return trees;
  }, [trees, isAdmin, user, joinedDrives]);

  const treeSpeciesOptions = useMemo(() => {
    const s = new Set<string>();
    visibleTrees.forEach((t) => {
      if (t.species) s.add(t.species);
    });
    return Array.from(s).sort();
  }, [visibleTrees]);

  const displayConditionLabel = (t: TreeRecord) => {
    if (t.current_condition === 'Not Surviving') return 'Dead / Not Surviving';
    if (t.current_condition === 'Needs Attention' && (t.latest_notes || '').includes('[At Risk]')) {
      return 'At Risk';
    }
    return t.current_condition;
  };

  const filteredSortedTrees = useMemo(() => {
    const q = treeSearch.trim().toLowerCase();
    const list = visibleTrees.filter((t) => {
      if (treeDriveFilter && String(t.drive_id) !== treeDriveFilter) return false;
      if (treeSpeciesFilter && t.species !== treeSpeciesFilter) return false;
      if (treeConditionFilter) {
        if (treeConditionFilter === 'At Risk') {
          if (!(t.current_condition === 'Needs Attention' && (t.latest_notes || '').includes('[At Risk]'))) {
            return false;
          }
        } else if (treeConditionFilter === 'Dead' || treeConditionFilter === 'Not Surviving') {
          if (t.current_condition !== 'Not Surviving') return false;
        } else if (t.current_condition !== treeConditionFilter) {
          return false;
        }
      }
      if (
        q &&
        !`${t.tree_uid} ${t.tree_name} ${t.species} ${t.drive_title} ${t.location_name} ${t.added_by_name || ''}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });

    const sorted = [...list];
    if (treeSort === 'date_desc') {
      sorted.sort((a, b) => String(b.planting_date).localeCompare(String(a.planting_date)));
    } else if (treeSort === 'name_asc') {
      sorted.sort((a, b) => a.tree_name.localeCompare(b.tree_name));
    } else if (treeSort === 'condition') {
      sorted.sort((a, b) => a.current_condition.localeCompare(b.current_condition));
    } else {
      sorted.sort((a, b) => b.id - a.id);
    }
    return sorted;
  }, [visibleTrees, treeSearch, treeDriveFilter, treeSpeciesFilter, treeConditionFilter, treeSort]);

  const TREES_PAGE_SIZE = 6;
  const totalTreePages = Math.max(1, Math.ceil(filteredSortedTrees.length / TREES_PAGE_SIZE));
  const safeTreePage = Math.min(treePage, totalTreePages);
  const pagedTrees = filteredSortedTrees.slice(
    (safeTreePage - 1) * TREES_PAGE_SIZE,
    safeTreePage * TREES_PAGE_SIZE
  );

  const visibleSurvivalReports = useMemo(() => {
    if (!isAdmin && user) {
      const joinedIds = new Set(joinedDrives.map((d) => d.id));
      return survivalReports.filter((r) => joinedIds.has(r.drive_id));
    }
    return survivalReports;
  }, [survivalReports, isAdmin, user, joinedDrives]);

  useEffect(() => {
    return () => {
      if (monitorPhotoPreviewUrl) URL.revokeObjectURL(monitorPhotoPreviewUrl);
      if (driveImagePreviewUrl) URL.revokeObjectURL(driveImagePreviewUrl);
    };
  }, [monitorPhotoPreviewUrl, driveImagePreviewUrl]);

  useEffect(() => {
    if (drives.length > 0 && !fbDriveId) {
      setFbDriveId(String(drives[0].id));
    }
  }, [drives]);

  const captureGps = (onCoords: (lat: string, lng: string) => void) => {
    if (!navigator.geolocation) {
      setError('Geolocation is not supported in this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude.toFixed(6);
        const lng = pos.coords.longitude.toFixed(6);
        onCoords(lat, lng);
        setNotice(`Captured live GPS coordinates: ${lat}, ${lng}`);
      },
      (err) => setError(`GPS error: ${err.message}`),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  // Admin: Open Create / Edit Drive
  const openCreateDrive = () => {
    const firstLoc = locations[0];
    setEditingDriveId(null);
    setDriveImageFile(null);
    if (driveImagePreviewUrl) URL.revokeObjectURL(driveImagePreviewUrl);
    setDriveImagePreviewUrl(null);
    setDriveSaving(false);
    setDriveModalError(null);
    setDriveSavedMessage(null);
    setDriveForm({
      title: '',
      description: '',
      drive_date: new Date().toISOString().slice(0, 10),
      drive_time: '08:00',
      location_id: firstLoc ? String(firstLoc.id) : '',
      location_name: firstLoc ? firstLoc.name : '',
      latitude: firstLoc ? String(firstLoc.latitude) : '12.9716',
      longitude: firstLoc ? String(firstLoc.longitude) : '77.5946',
      target_trees: '500',
      species: 'Neem',
      volunteer_capacity: '50',
      instructions: 'Carry water bottles and gloves. Tag every sapling with GPS coordinates.',
      status: 'published',
    });
    setShowDriveModal(true);
  };

  const openEditDrive = (d: PlantationDrive) => {
    setEditingDriveId(d.id);
    setDriveImageFile(null);
    if (driveImagePreviewUrl) URL.revokeObjectURL(driveImagePreviewUrl);
    setDriveImagePreviewUrl(d.image_url || null);
    setDriveSaving(false);
    setDriveModalError(null);
    setDriveSavedMessage(null);
    setDriveForm({
      title: d.title,
      description: d.description || '',
      drive_date: d.drive_date,
      drive_time: d.drive_time || '08:00',
      location_id: d.location_id ? String(d.location_id) : '',
      location_name: d.location_name,
      latitude: String(d.latitude),
      longitude: String(d.longitude),
      target_trees: String(d.target_trees),
      species: d.species,
      volunteer_capacity: String(d.volunteer_capacity),
      instructions: d.instructions || '',
      status: d.status,
    });
    setShowDriveModal(true);
  };

  const handleSaveDrive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (driveSaving) return;
    setDriveModalError(null);
    setDriveSavedMessage(null);
    setError(null);
    setNotice(null);
    setDriveSaving(true);
    try {
      const fd = new FormData();
      Object.entries(driveForm).forEach(([k, v]) => fd.append(k, String(v)));
      if (driveImageFile) fd.append('image', driveImageFile);

      let savedDrive: PlantationDrive | undefined;
      if (editingDriveId) {
        const res = await api.putForm<{ drive: PlantationDrive }>(`/api/drives/${editingDriveId}`, fd);
        savedDrive = res?.drive;
      } else {
        const res = await api.post<{ drive: PlantationDrive }>('/api/drives', fd);
        savedDrive = res?.drive;
      }

      if (!savedDrive?.id) {
        throw new Error('Server did not return the saved plantation drive record.');
      }

      const successNote = editingDriveId
        ? `Plantation drive "${savedDrive.title}" (${savedDrive.drive_code}) updated and saved successfully.`
        : driveForm.status === 'published'
        ? `Plantation drive "${savedDrive.title}" (${savedDrive.drive_code}) saved successfully and published to the Volunteer Dashboard.`
        : `Plantation drive "${savedDrive.title}" (${savedDrive.drive_code}) saved successfully as draft.`;

      setDriveSavedMessage(successNote);
      setNotice(successNote);
      toast.success(successNote, 'Drive Saved');
      await onRefresh();
    } catch (err) {
      const msg = (err as Error).message || 'Failed to save plantation drive.';
      setDriveModalError(msg);
      setError(msg);
      toast.error(msg);
    } finally {
      setDriveSaving(false);
    }
  };

  const handleDeleteDriveConfirm = async () => {
    if (!confirmDeleteDrive) return;
    setDeletingDrive(true);
    setError(null);
    try {
      await api.del(`/api/drives/${confirmDeleteDrive.id}`);
      toast.success(`Deleted plantation drive "${confirmDeleteDrive.title}".`);
      setConfirmDeleteDrive(null);
      await onRefresh();
    } catch (err) {
      const msg = (err as Error).message;
      setError(msg);
      toast.error(msg);
    } finally {
      setDeletingDrive(false);
    }
  };

  const handleDriveStatus = async (drive: PlantationDrive, status: PlantationDrive['status']) => {
    setError(null);
    try {
      await api.put(`/api/drives/${drive.id}`, { status });
      setNotice(`Drive "${drive.title}" marked as ${status}.`);
      toast.success(`Drive marked as ${status}.`);
      await onRefresh();
    } catch (err) {
      setError((err as Error).message);
      toast.error((err as Error).message);
    }
  };

  const handleViewVolunteers = async (drive: PlantationDrive) => {
    setVolunteersDrive(drive);
    try {
      const res = await api.get<{ volunteers: any[] }>(`/api/drives/${drive.id}/volunteers`);
      setDriveVolunteers(res.volunteers);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleJoinDriveClick = (drive: PlantationDrive) => {
    if (!user) {
      onRequireLogin();
      return;
    }
    setError(null);
    setNotice(null);
    if (drive.joined) {
      setConfirmLeaveDrive(drive);
    } else {
      setConfirmJoinDrive(drive);
    }
  };

  const handleConfirmJoinOrLeave = async (drive: PlantationDrive) => {
    setError(null);
    setNotice(null);
    try {
      if (drive.joined) {
        await api.del(`/api/drives/${drive.id}/join`);
        setConfirmLeaveDrive(null);
        const msg = `Left plantation drive "${drive.title}".`;
        setNotice(msg);
        toast.info(msg);
      } else {
        const res = await api.post<{ ok: boolean; message: string }>(`/api/drives/${drive.id}/join`, {});
        setConfirmJoinDrive(null);
        const msg = res.message || `Successfully joined "${drive.title}"!`;
        setNotice(msg);
        toast.success(msg, 'Drive Joined');
      }
      await onRefresh();
    } catch (err) {
      const msg = (err as Error).message;
      setError(msg);
      toast.error(msg);
    }
  };

  const openAddTree = (preselectedDrive?: PlantationDrive) => {
    if (!user) {
      onRequireLogin();
      return;
    }
    const targetDrive = preselectedDrive || joinedDrives[0] || (isAdmin ? drives[0] : undefined);
    if (!targetDrive) {
      setError('Join a plantation drive first before registering trees.');
      return;
    }
    setError(null);
    setAddTreePreselectedDrive(targetDrive);
    setShowAddTreeModal(true);
  };

  const openSurvivalUpdate = (preselectedDrive?: PlantationDrive) => {
    if (!user) {
      onRequireLogin();
      return;
    }
    const targetDrive = preselectedDrive || joinedDrives[0] || (isAdmin ? drives[0] : undefined);
    if (!targetDrive) {
      setError('Join a plantation drive first before updating tree survival counts.');
      return;
    }
    setError(null);
    setSurvivalPreselectedDrive(targetDrive);
    setShowSurvivalModal(true);
  };

  const openMonitorTree = (t: TreeRecord) => {
    setMonitorTree(t);
    setMonitorModalError(null);
    if (monitorPhotoPreviewUrl) URL.revokeObjectURL(monitorPhotoPreviewUrl);
    setMonitorPhotoPreviewUrl(null);
    setMonitorPhotoFile(null);
    setMonitorForm({
      monitoring_date: new Date().toISOString().slice(0, 10),
      tree_condition: t.current_condition,
      observations: '',
      maintenance_notes: '',
      latitude: String(t.latitude),
      longitude: String(t.longitude),
      caption: '',
    });
  };

  const handleMonitorPhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setMonitorModalError(null);
    const file = e.target.files?.[0] || null;
    if (!file) {
      if (monitorPhotoPreviewUrl) URL.revokeObjectURL(monitorPhotoPreviewUrl);
      setMonitorPhotoFile(null);
      setMonitorPhotoPreviewUrl(null);
      return;
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setMonitorModalError('Invalid image format. Only JPEG, PNG, and WebP photos are allowed.');
      e.target.value = '';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setMonitorModalError('Photograph exceeds the 5 MB file size limit.');
      e.target.value = '';
      return;
    }
    if (monitorPhotoPreviewUrl) URL.revokeObjectURL(monitorPhotoPreviewUrl);
    setMonitorPhotoFile(file);
    setMonitorPhotoPreviewUrl(URL.createObjectURL(file));
  };

  const handleSubmitMonitoring = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!monitorTree) return;
    setMonitorModalError(null);
    setError(null);
    setNotice(null);

    if (!monitorForm.observations.trim() && !monitorForm.maintenance_notes.trim()) {
      setMonitorModalError('Please enter growth observations or maintenance notes.');
      return;
    }

    setMonitorModalSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('monitoring_date', monitorForm.monitoring_date);
      fd.append('tree_condition', monitorForm.tree_condition);
      fd.append('observations', monitorForm.observations.trim());
      fd.append('maintenance_notes', monitorForm.maintenance_notes.trim());
      fd.append(
        'notes',
        [monitorForm.observations.trim(), monitorForm.maintenance_notes.trim()].filter(Boolean).join(' | ')
      );
      fd.append('latitude', monitorForm.latitude);
      fd.append('longitude', monitorForm.longitude);
      fd.append('caption', monitorForm.caption);
      if (monitorPhotoFile) fd.append('photo', monitorPhotoFile);

      await api.post(`/api/trees/${monitorTree.id}/monitor`, fd);
      const uid = monitorTree.tree_uid;
      setMonitorTree(null);
      if (monitorPhotoPreviewUrl) URL.revokeObjectURL(monitorPhotoPreviewUrl);
      setMonitorPhotoPreviewUrl(null);
      setMonitorPhotoFile(null);
      setNotice(`Monitoring update saved for ${uid}.`);
      toast.success(`Monitoring update saved for ${uid}.`);
      await onRefresh();
    } catch (err) {
      setMonitorModalError((err as Error).message);
    } finally {
      setMonitorModalSubmitting(false);
    }
  };

  const openAdminEditTree = (t: TreeRecord) => {
    setEditTree(t);
    setEditTreeForm({
      tree_name: t.tree_name,
      species: t.species,
      scientific_name: t.scientific_name || '',
      planting_date: t.planting_date,
      location_name: t.location_name,
      latitude: String(t.latitude),
      longitude: String(t.longitude),
      current_condition: t.current_condition,
    });
  };

  const handleSaveAdminTree = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTree) return;
    setError(null);
    try {
      await api.put(`/api/trees/${editTree.id}`, {
        ...editTreeForm,
        latitude: Number(editTreeForm.latitude),
        longitude: Number(editTreeForm.longitude),
      });
      setEditTree(null);
      setNotice(`Updated tree record ${editTree.tree_uid}.`);
      await onRefresh();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const openHistoryModal = async (t: TreeRecord) => {
    setHistoryTree(t);
    try {
      const res = await api.get<{ history: TreeMonitoringRecord[]; photos: TreePhoto[] }>(
        `/api/trees/${t.id}/history`
      );
      setTreeHistory(res.history);
      setTreePhotos(res.photos);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleSaveLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api.post('/api/locations', locForm);
      setShowLocModal(false);
      setNotice('Plantation site saved.');
      await onRefresh();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireLogin();
      return;
    }
    setError(null);
    try {
      await api.post('/api/feedback', {
        drive_id: Number(fbDriveId || drives[0]?.id),
        rating: Number(fbRating),
        comment: fbComment,
      });
      setFbComment('');
      setNotice('Feedback submitted.');
      await onRefresh();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const conditionTextClass = (cond: TreeCondition) =>
    cond === 'Healthy'
      ? 'text-[#15803d] font-semibold'
      : cond === 'Needs Attention'
      ? 'text-[#d97706] font-semibold'
      : 'text-[#dc2626] font-semibold';

  return (
    <>
    <div className="space-y-6 animate-fade-up">
      <section className="relative overflow-hidden rounded-3xl border border-[var(--bd)] shadow-lg">
        <img
          src={saplingPlantingImg}
          alt="Volunteers planting saplings"
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#072614]/92 via-[#14532d]/82 to-[#059669]/72" />
        <div className="relative z-10 p-6 sm:p-7 flex flex-wrap items-center justify-between gap-4">
          <div className="max-w-2xl text-white">
            <span className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#a7f3d0] font-semibold">
              {isAdmin ? 'Drive Operations & Oversight' : 'Field Stewardship & Sapling Logs'}
            </span>
            <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
              {isAdmin ? 'Admin Plantation Drives & Tree Monitoring' : 'Plantation Drives & Tree Monitoring'}
            </h1>
            <p className="mt-1.5 text-sm text-emerald-100/90">
              {isAdmin
                ? 'Create and publish plantation drives, inspect volunteer rosters, and review live tree monitoring updates.'
                : 'Browse published drives, join upcoming events, register planted trees, and submit health monitoring updates.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-xl bg-black/30 backdrop-blur-md border border-white/15 p-1">
            <button
              type="button"
              onClick={() => setSubTab('drives')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap cursor-pointer ${
                subTab === 'drives' ? 'bg-white text-[#14532d] shadow-sm' : 'text-emerald-100 hover:text-white'
              }`}
            >
              {isAdmin ? 'Manage Plantation Drives' : 'Available Plantation Drives'}
            </button>
            {!isAdmin && (
              <button
                type="button"
                onClick={() => setSubTab('joined')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap cursor-pointer ${
                  subTab === 'joined' ? 'bg-white text-[#14532d] shadow-sm' : 'text-emerald-100 hover:text-white'
                }`}
              >
                My Joined Drives ({joinedDrives.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => setSubTab('monitoring')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap cursor-pointer ${
                subTab === 'monitoring' ? 'bg-white text-[#14532d] shadow-sm' : 'text-emerald-100 hover:text-white'
              }`}
            >
              {isAdmin ? 'Tree Monitoring Management' : 'Tree Monitoring'}
            </button>
            <button
              type="button"
              onClick={() => setSubTab('locations')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap cursor-pointer ${
                subTab === 'locations' ? 'bg-white text-[#14532d] shadow-sm' : 'text-emerald-100 hover:text-white'
              }`}
            >
              GPS Locations
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setSubTab('feedback')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap cursor-pointer ${
                  subTab === 'feedback' ? 'bg-white text-[#14532d] shadow-sm' : 'text-emerald-100 hover:text-white'
                }`}
              >
                Feedback
              </button>
            )}
          </div>
        </div>
      </section>

      {notice && (
        <div className="rounded-xl border border-emerald-300 bg-[var(--g1)] px-4 py-2.5 text-xs font-medium text-[var(--g9)]">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-red-300 bg-red-50 dark:bg-red-950/30 px-4 py-2.5 text-xs font-medium text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* DRIVES & MY JOINED DRIVES */}
      {(subTab === 'drives' || subTab === 'joined') && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-lg font-bold text-[var(--tx)]">
              {subTab === 'joined'
                ? 'My Joined Plantation Drives'
                : isAdmin
                ? 'Manage Plantation Drives'
                : 'Available Plantation Drives'}
            </h2>
            {isAdmin && (
              <button
                type="button"
                onClick={openCreateDrive}
                className="gt-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Create Plantation Drive
              </button>
            )}
          </div>

          {(subTab === 'joined' ? joinedDrives : drives).length === 0 ? (
            <div className="gt-card rounded-2xl p-8 text-center text-sm text-[var(--mu)]">
              {subTab === 'joined'
                ? 'You have not joined any plantation drives yet. Browse Available Drives to register!'
                : 'No plantation drives found.'}
            </div>
          ) : (
            <div className="grid gap-5 lg:grid-cols-2">
              {(subTab === 'joined' ? joinedDrives : drives).map((drv) => {
                const treePct =
                  drv.target_trees > 0 ? Math.min(100, Math.round((drv.trees_registered / drv.target_trees) * 100)) : 0;
                const volPct =
                  drv.volunteer_capacity > 0
                    ? Math.min(100, Math.round((drv.volunteer_count / drv.volunteer_capacity) * 100))
                    : 0;
                return (
                  <div
                    key={drv.id}
                    className="gt-card gt-card-interactive group overflow-hidden rounded-2xl flex flex-col justify-between"
                  >
                    {drv.image_url ? (
                      <div className="aspect-[16/7] overflow-hidden bg-[var(--g1)]">
                        <img
                          src={drv.image_url}
                          alt={drv.title}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                        />
                      </div>
                    ) : (
                      <div className="h-24 bg-gradient-to-r from-[#14532d]/12 via-[#059669]/10 to-[#a7f3d0]/20 border-b border-[var(--bd)] px-5 flex items-center justify-between">
                        <span className="font-mono text-xs font-semibold text-[var(--g7)]">
                          {drv.location_name}
                        </span>
                        <Trees className="h-6 w-6 text-[var(--g7)]/70" />
                      </div>
                    )}
                    <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--mu)] font-mono">
                          <span>
                            {drv.drive_code} · {drv.drive_date} at {drv.drive_time}
                          </span>
                          <span className="uppercase font-semibold text-[var(--g7)]">{drv.status}</span>
                        </div>
                        <h3 className="mt-1.5 font-display text-lg font-bold text-[var(--tx)]">{drv.title}</h3>
                        <p className="mt-1 text-sm text-[var(--mu)]">{drv.description}</p>

                        <div className="mt-3 grid grid-cols-2 gap-2.5 rounded-xl border border-[var(--bd)] bg-[var(--bg)] p-3 text-xs">
                          <div>
                            <span className="text-[var(--mu)]">Location:</span>{' '}
                            <strong className="text-[var(--tx)]">{drv.location_name}</strong>
                          </div>
                          <div>
                            <span className="text-[var(--mu)]">Species:</span>{' '}
                            <strong className="text-[var(--tx)]">{drv.species}</strong>
                          </div>
                          <div className="col-span-2 space-y-1">
                            <div className="flex items-center justify-between font-mono text-[11px]">
                              <span className="text-[var(--mu)]">Plantation Progress</span>
                              <span className="font-semibold text-[var(--g7)]">
                                {drv.trees_registered} / {drv.target_trees.toLocaleString()} ({treePct}%)
                              </span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--g1)]">
                              <div
                                style={{ width: `${treePct}%` }}
                                className="h-2 rounded-full bg-gradient-to-r from-[#14532d] to-[#059669]"
                              />
                            </div>
                          </div>
                          <div className="col-span-2 space-y-1">
                            <div className="flex items-center justify-between font-mono text-[11px]">
                              <span className="text-[var(--mu)]">Volunteer Capacity</span>
                              <span className="font-semibold text-[var(--tx)]">
                                {drv.volunteer_count}/{drv.volunteer_capacity} ({drv.available_slots} slots open)
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--g1)]">
                              <div style={{ width: `${volPct}%` }} className="h-1.5 rounded-full bg-[#10b981]" />
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 border-t border-[var(--bd)] pt-3">
                        <button
                          type="button"
                          onClick={() => setDetailDrive(drv)}
                          className="rounded-lg border border-[var(--bd)] px-3 py-1.5 text-xs font-semibold text-[var(--tx)] hover:bg-[var(--g1)] cursor-pointer"
                        >
                          View Details
                        </button>

                        <a
                          href={`https://www.google.com/maps/search/?api=1&query=${drv.latitude},${drv.longitude}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--g7)] px-3 py-1.5 text-xs font-semibold text-[var(--g7)] hover:bg-[var(--g1)]"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          Google Maps
                        </a>

                        {!isAdmin && drv.status === 'published' && (
                          <button
                            type="button"
                            onClick={() => handleJoinDriveClick(drv)}
                            className={`inline-flex items-center gap-1 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                              drv.joined
                                ? 'border border-amber-500 text-amber-700 dark:text-amber-300'
                                : 'bg-[var(--g7)] text-white hover:brightness-110'
                            }`}
                          >
                            <Check className="h-3.5 w-3.5" />
                            {drv.joined ? 'Joined (Leave)' : 'Join Drive'}
                          </button>
                        )}

                        {!isAdmin && drv.joined && (
                          <button
                            type="button"
                            onClick={() => setSubTab('monitoring')}
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--g7)] px-3 py-1.5 text-xs font-semibold text-[var(--g7)] hover:bg-[var(--g1)] cursor-pointer"
                          >
                            <Trees className="h-3.5 w-3.5" />
                            Tree Monitoring
                          </button>
                        )}

                        {isAdmin && (
                          <>
                            {drv.status === 'draft' && (
                              <button
                                type="button"
                                onClick={() => handleDriveStatus(drv, 'published')}
                                className="rounded-lg bg-[var(--g7)] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                              >
                                Publish
                              </button>
                            )}
                            {drv.status === 'published' && (
                              <button
                                type="button"
                                onClick={() => handleDriveStatus(drv, 'completed')}
                                className="rounded-lg bg-[#14532d] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                              >
                                Mark Completed
                              </button>
                            )}
                            {drv.status !== 'cancelled' && drv.status !== 'completed' && (
                              <button
                                type="button"
                                onClick={() => handleDriveStatus(drv, 'cancelled')}
                                className="rounded-lg border border-red-300 px-3 py-1.5 text-xs font-semibold text-red-600 cursor-pointer"
                              >
                                Cancel Drive
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleViewVolunteers(drv)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[var(--g7)] px-3 py-1.5 text-xs font-semibold text-[var(--g7)] hover:bg-[var(--g1)] cursor-pointer"
                            >
                              <Users className="h-3.5 w-3.5" />
                              Volunteers ({drv.volunteer_count})
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditDrive(drv)}
                              className="rounded-lg border border-[var(--bd)] px-3 py-1.5 text-xs font-semibold text-[var(--tx)] hover:bg-[var(--g1)] cursor-pointer"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteDrive(drv)}
                              title="Delete Plantation Drive"
                              className="rounded-lg border border-red-300 px-2.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TREE MONITORING (VOLUNTEER & ADMIN MANAGEMENT) */}
      {subTab === 'monitoring' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-[var(--tx)]">
                {isAdmin ? 'Tree Monitoring & Survival Management' : 'Volunteer Tree Monitoring & Field Updates'}
              </h2>
              <p className="text-xs text-[var(--mu)]">
                {isAdmin
                  ? 'Monitor overall survival statistics, inspect volunteer tree records, view monitoring history & photos, and generate QR passports.'
                  : 'Track drive survival statistics, register newly planted trees under joined drives, and log chronological growth & health updates.'}
              </p>
            </div>
            {(isAdmin || joinedDrives.length > 0) && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => openSurvivalUpdate()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--g7)] px-3.5 py-2 text-xs font-semibold text-[var(--g7)] hover:bg-[var(--g1)] whitespace-nowrap cursor-pointer"
                >
                  <ClipboardCheck className="h-3.5 w-3.5" />
                  Update Tree Survival Status
                </button>
                <button
                  type="button"
                  onClick={() => openAddTree()}
                  className="gt-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Register Newly Planted Tree
                </button>
              </div>
            )}
          </div>

          {!user && (
            <div className="rounded-xl border border-[var(--bd)] bg-[var(--card)] p-6 text-center space-y-3">
              <p className="text-sm text-[var(--mu)]">
                Sign in as a Volunteer and join a plantation drive to register trees, update survival counts, and monitor tree health.
              </p>
              <button
                type="button"
                onClick={onRequireLogin}
                className="rounded-lg bg-[var(--g7)] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                Sign In / Register
              </button>
            </div>
          )}

          {user && !isAdmin && joinedDrives.length === 0 && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/30 p-5 text-sm text-amber-900 dark:text-amber-200">
              You must join at least one published plantation drive before adding or updating tree monitoring records. Go to{' '}
              <button
                type="button"
                onClick={() => setSubTab('drives')}
                className="underline font-semibold cursor-pointer"
              >
                Available Drives
              </button>{' '}
              to join a drive.
            </div>
          )}

          {/* Live Tree Monitoring & Survival Statistics */}
          {user && (isAdmin || joinedDrives.length > 0) && (
            <TreeMonitoringStatsBar
              isAdmin={isAdmin}
              summary={monitoringSummary}
              joinedDrives={joinedDrives}
              onOpenSurvivalUpdate={openSurvivalUpdate}
              onOpenAddTree={openAddTree}
            />
          )}

          {/* Trees Search, Filters, Sorting & Pagination */}
          {user && (isAdmin || joinedDrives.length > 0) && (
            <div className="space-y-4">
              <div className="gt-card rounded-2xl p-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <div className="relative group lg:col-span-2">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--mu)] transition-colors group-focus-within:text-[var(--g7)]" />
                  <input
                    value={treeSearch}
                    onChange={(e) => {
                      setTreeSearch(e.target.value);
                      setTreePage(1);
                    }}
                    placeholder="Search Tree ID, name, species, site, or steward..."
                    className="w-full rounded-xl border border-[var(--bd)] bg-[var(--bg)] pl-9 pr-3 py-2 text-xs"
                  />
                </div>
                <select
                  value={treeDriveFilter}
                  onChange={(e) => {
                    setTreeDriveFilter(e.target.value);
                    setTreePage(1);
                  }}
                  className="rounded-xl border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-xs"
                >
                  <option value="">All Plantation Drives</option>
                  {(isAdmin ? drives : joinedDrives).map((d) => (
                    <option key={d.id} value={String(d.id)}>
                      {d.title}
                    </option>
                  ))}
                </select>
                <div className="flex gap-2">
                  <select
                    value={treeSpeciesFilter}
                    onChange={(e) => {
                      setTreeSpeciesFilter(e.target.value);
                      setTreePage(1);
                    }}
                    className="flex-1 rounded-xl border border-[var(--bd)] bg-[var(--bg)] px-2.5 py-2 text-xs"
                  >
                    <option value="">All Species</option>
                    {treeSpeciesOptions.map((sp) => (
                      <option key={sp} value={sp}>
                        {sp}
                      </option>
                    ))}
                  </select>
                  <select
                    value={treeConditionFilter}
                    onChange={(e) => {
                      setTreeConditionFilter(e.target.value);
                      setTreePage(1);
                    }}
                    className="flex-1 rounded-xl border border-[var(--bd)] bg-[var(--bg)] px-2.5 py-2 text-xs"
                  >
                    <option value="">All Statuses</option>
                    <option value="Healthy">Healthy</option>
                    <option value="Needs Attention">Needs Attention</option>
                    <option value="At Risk">At Risk</option>
                    <option value="Dead">Dead / Not Surviving</option>
                  </select>
                </div>
                <select
                  value={treeSort}
                  onChange={(e) => setTreeSort(e.target.value as any)}
                  className="rounded-xl border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-xs font-semibold"
                >
                  <option value="newest">Sort: Recently Added</option>
                  <option value="date_desc">Sort: Planting Date</option>
                  <option value="name_asc">Sort: Tree Name (A–Z)</option>
                  <option value="condition">Sort: Health Status</option>
                </select>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                {pagedTrees.length === 0 ? (
                  <div className="md:col-span-2 gt-card rounded-2xl p-8 text-center text-sm text-[var(--mu)]">
                    No registered trees match the current search or filter criteria.
                  </div>
                ) : (
                  pagedTrees.map((t) => (
                    <div
                      key={t.id}
                      className="gt-card gt-card-interactive group rounded-2xl overflow-hidden flex flex-col justify-between"
                    >
                      <div className="p-5 space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="space-y-1">
                            <div className="font-mono text-xs text-[var(--mu)]">
                              {t.tree_uid} · <span className={conditionTextClass(t.current_condition)}>{displayConditionLabel(t)}</span>
                            </div>
                            <h3 className="font-display text-base font-bold text-[var(--tx)]">{t.tree_name}</h3>
                            <div className="text-xs text-[var(--mu)]">
                              {t.species} {t.scientific_name ? <span className="italic">({t.scientific_name})</span> : null} ·{' '}
                              {t.drive_title}
                            </div>
                          </div>
                          {(t.latest_photo_url || t.photo_url) && (
                            <div className="h-16 w-20 overflow-hidden rounded-xl border border-[var(--bd)] shrink-0">
                              <img
                                src={t.latest_photo_url || t.photo_url || ''}
                                alt={t.tree_name}
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                              />
                            </div>
                          )}
                        </div>

                        <div className="rounded-xl border border-[var(--bd)] bg-[var(--bg)] p-3 text-xs space-y-1">
                          <div>
                            <strong className="text-[var(--tx)]">Plantation Drive:</strong> {t.drive_title} ({t.drive_code}) ·{' '}
                            <strong className="text-[var(--tx)]">Location:</strong> {t.location_name}
                          </div>
                          <div className="font-mono text-[var(--mu)]">
                            GPS: {Number(t.latitude).toFixed(5)}, {Number(t.longitude).toFixed(5)} · Date: {t.planting_date}
                          </div>
                          <div>
                            <strong className="text-[var(--tx)]">Added By:</strong> {t.added_by_name || 'Field Steward'} ·{' '}
                            <strong className="text-[var(--tx)]">Last Monitored:</strong>{' '}
                            {t.last_monitored_date || t.planting_date} ({t.monitoring_count} update{t.monitoring_count === 1 ? '' : 's'})
                          </div>
                          {t.latest_notes && <div className="text-[var(--mu)]">Notes: {t.latest_notes}</div>}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 border-t border-[var(--bd)] px-5 py-3">
                        <button
                          type="button"
                          onClick={() => setDetailTree(t)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--bd)] px-2.5 py-1.5 text-xs font-semibold text-[var(--tx)] hover:bg-[var(--g1)] cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          View Details
                        </button>
                        <button
                          type="button"
                          onClick={() => openMonitorTree(t)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[var(--g7)] px-3 py-1.5 text-xs font-semibold text-white hover:brightness-110 cursor-pointer"
                        >
                          <HeartPulse className="h-3.5 w-3.5" />
                          Update Tree Status
                        </button>
                        <button
                          type="button"
                          onClick={() => openMonitorTree(t)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--g7)] px-2.5 py-1.5 text-xs font-semibold text-[var(--g7)] hover:bg-[var(--g1)] cursor-pointer"
                        >
                          <Camera className="h-3.5 w-3.5" />
                          Upload Progress
                        </button>
                        <button
                          type="button"
                          onClick={() => openHistoryModal(t)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--bd)] px-2.5 py-1.5 text-xs font-semibold text-[var(--tx)] hover:bg-[var(--g1)] cursor-pointer"
                        >
                          <History className="h-3.5 w-3.5" />
                          History
                        </button>
                        <button
                          type="button"
                          onClick={() => setQrTree(t)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--g7)] px-2.5 py-1.5 text-xs font-semibold text-[var(--g7)] hover:bg-[var(--g1)] cursor-pointer"
                        >
                          <QrCode className="h-3.5 w-3.5" />
                          QR Code
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => openAdminEditTree(t)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--bd)] px-2.5 py-1.5 text-xs font-semibold text-[var(--tx)] hover:bg-[var(--g1)] cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            Edit
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>

              {totalTreePages > 1 && (
                <div className="gt-card rounded-2xl px-4 py-3 flex items-center justify-between text-xs text-[var(--mu)]">
                  <span>
                    Showing {(safeTreePage - 1) * TREES_PAGE_SIZE + 1}–
                    {Math.min(safeTreePage * TREES_PAGE_SIZE, filteredSortedTrees.length)} of{' '}
                    {filteredSortedTrees.length} tree(s)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={safeTreePage <= 1}
                      onClick={() => setTreePage((p) => Math.max(1, p - 1))}
                      className="rounded-lg border border-[var(--bd)] p-1.5 disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </button>
                    <span className="font-mono px-2">
                      {safeTreePage} / {totalTreePages}
                    </span>
                    <button
                      type="button"
                      disabled={safeTreePage >= totalTreePages}
                      onClick={() => setTreePage((p) => Math.min(totalTreePages, p + 1))}
                      className="rounded-lg border border-[var(--bd)] p-1.5 disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Chronological Drive Survival Monitoring History */}
          {user && (isAdmin || joinedDrives.length > 0) && (
            <div className="gt-card rounded-2xl p-5 sm:p-6 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-base font-bold text-[var(--tx)]">
                    Historical Tree Survival Monitoring Records
                  </h3>
                  <p className="text-xs text-[var(--mu)]">
                    Complete audit log of every survival count submission across drives (previous records are always preserved).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openSurvivalUpdate()}
                  className="inline-flex items-center gap-1 rounded-xl border border-[var(--g7)] px-3 py-1.5 text-xs font-semibold text-[var(--g7)] hover:bg-[var(--g1)] cursor-pointer"
                >
                  <ClipboardCheck className="h-3.5 w-3.5" />
                  Add Survival Update
                </button>
              </div>

              {visibleSurvivalReports.length === 0 ? (
                <p className="text-xs text-[var(--mu)] py-3">
                  No drive survival count updates recorded yet for the current filters.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-[var(--bd)]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[var(--bg-alt)]/70">
                      <tr className="border-b border-[var(--bd)] text-[var(--mu)]">
                        <th className="px-3 py-2.5">Date</th>
                        <th className="px-3 py-2.5">Plantation Drive</th>
                        <th className="px-3 py-2.5">Volunteer</th>
                        <th className="px-3 py-2.5 text-right">Planted</th>
                        <th className="px-3 py-2.5 text-right">Alive</th>
                        <th className="px-3 py-2.5 text-right">Dead</th>
                        <th className="px-3 py-2.5 text-right">Needs Attention</th>
                        <th className="px-3 py-2.5 text-right">Unclassified</th>
                        <th className="px-3 py-2.5">Notes</th>
                        <th className="px-3 py-2.5">Photo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleSurvivalReports.map((rep) => (
                        <tr key={rep.id} className="border-b border-[var(--bd)] last:border-b-0">
                          <td className="px-3 py-2.5 font-mono whitespace-nowrap">{rep.monitoring_date}</td>
                          <td className="px-3 py-2.5 font-semibold text-[var(--tx)]">
                            {rep.drive_title} <span className="font-mono text-[var(--mu)]">({rep.drive_code})</span>
                          </td>
                          <td className="px-3 py-2.5 text-[var(--mu)]">{rep.volunteer_name}</td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">{rep.total_trees_planted}</td>
                          <td className="px-3 py-2.5 text-right font-mono font-semibold text-[#15803d] tabular-nums">
                            {rep.total_trees_alive}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono font-semibold text-[#dc2626] tabular-nums">
                            {rep.total_trees_dead}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono font-semibold text-[#d97706] tabular-nums">
                            {rep.total_trees_needing_attention}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-[var(--mu)] tabular-nums">
                            {rep.unclassified_trees}
                          </td>
                          <td className="px-3 py-2.5 text-[var(--mu)] max-w-[220px]">{rep.notes || '—'}</td>
                          <td className="px-3 py-2.5">
                            {rep.photo_url ? (
                              <a href={rep.photo_url} target="_blank" rel="noopener noreferrer">
                                <img
                                  src={rep.photo_url}
                                  alt="Survival evidence"
                                  referrerPolicy="no-referrer"
                                  className="h-9 w-12 rounded object-cover border border-[var(--bd)]"
                                />
                              </a>
                            ) : (
                              '—'
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* LOCATIONS SUBTAB */}
      {subTab === 'locations' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-lg font-bold text-[var(--tx)]">Plantation Locations &amp; GPS Coordinates</h2>
            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  setLocForm({
                    name: '',
                    address: '',
                    city: '',
                    state: '',
                    latitude: '',
                    longitude: '',
                    area_hectares: '2.5',
                    soil_type: 'Loamy',
                  });
                  setShowLocModal(true);
                }}
                className="gt-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Plantation Location
              </button>
            )}
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {locations.map((loc) => (
              <div key={loc.id} className="gt-card gt-card-interactive rounded-2xl p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs text-[var(--mu)]">
                      {loc.city}, {loc.state} · {loc.area_hectares} ha · {loc.soil_type}
                    </div>
                    <h3 className="font-display text-base font-bold text-[var(--tx)]">{loc.name}</h3>
                    <p className="text-xs text-[var(--mu)] mt-0.5">{loc.address}</p>
                  </div>
                  <span className="font-mono text-xs font-semibold text-[var(--g7)] tabular-nums shrink-0">
                    {Number(loc.total_trees || 0).toLocaleString()} trees
                  </span>
                </div>
                <div className="text-xs font-mono text-[var(--mu)] tabular-nums">
                  GPS: {Number(loc.latitude).toFixed(6)}, {Number(loc.longitude).toFixed(6)} · {loc.drive_count || 0} drive(s)
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onViewOnMap(loc.id)}
                    className="gt-btn-primary inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer"
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    View Live Map
                  </button>
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${loc.latitude},${loc.longitude}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-xl border border-[var(--g7)] px-3 py-1.5 text-xs font-semibold text-[var(--g7)] hover:bg-[var(--g1)]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    View on Google Maps
                  </a>
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${loc.latitude},${loc.longitude}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-xl border border-[var(--bd)] px-3 py-1.5 text-xs font-medium text-[var(--tx)] hover:bg-[var(--g1)]"
                  >
                    <Navigation className="h-3.5 w-3.5" />
                    Get Directions
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* FEEDBACK SUBTAB (Admin only) */}
      {isAdmin && subTab === 'feedback' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form onSubmit={handleSubmitFeedback} className="lg:col-span-4 rounded-xl border border-[var(--bd)] bg-[var(--card)] p-5 space-y-3 self-start">
            <h3 className="text-base font-bold text-[var(--tx)] flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-[var(--g7)]" />
              Submit Volunteer Feedback
            </h3>
            <div>
              <label className="block text-xs text-[var(--mu)] mb-1">Plantation Drive</label>
              <select
                value={fbDriveId}
                onChange={(e) => setFbDriveId(e.target.value)}
                className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
              >
                {drives.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[var(--mu)] mb-1">Rating</label>
              <select
                value={fbRating}
                onChange={(e) => setFbRating(e.target.value)}
                className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
              >
                <option value="5">5 - Excellent</option>
                <option value="4">4 - Good</option>
                <option value="3">3 - Fair</option>
                <option value="2">2 - Needs improvement</option>
                <option value="1">1 - Poor</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-[var(--mu)] mb-1">Comments</label>
              <textarea
                rows={4}
                required
                value={fbComment}
                onChange={(e) => setFbComment(e.target.value)}
                className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-lg bg-[var(--g7)] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              Post Feedback
            </button>
          </form>

          <div className="lg:col-span-8 space-y-3">
            {feedback.length === 0 ? (
              <div className="rounded-xl border border-[var(--bd)] bg-[var(--card)] p-8 text-center text-sm text-[var(--mu)]">
                No volunteer feedback submitted yet.
              </div>
            ) : (
              feedback.map((item) => (
                <div key={item.id} className="rounded-xl border border-[var(--bd)] bg-[var(--card)] p-4">
                  <div className="flex items-center justify-between text-xs text-[var(--mu)]">
                    <span>
                      <strong className="text-[var(--tx)]">{item.user_name}</strong> · {item.drive_title}
                    </span>
                    <span className="font-mono font-semibold text-[var(--g7)]">Rating: {item.rating}/5</span>
                  </div>
                  <p className="mt-2 text-sm text-[var(--tx)]">{item.comment}</p>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>

      {/* ADMIN CREATE/EDIT DRIVE MODAL */}
      {showDriveModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveDrive}
            className="w-full max-w-2xl rounded-2xl border border-[var(--bd)] bg-[var(--card)] p-6 space-y-4 max-h-[90vh] overflow-y-auto shadow-2xl animate-fade-up"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[var(--tx)]">
                {editingDriveId ? 'Edit Plantation Drive' : 'Create Plantation Drive'}
              </h3>
              <button
                type="button"
                onClick={() => captureGps((lat, lng) => setDriveForm((p) => ({ ...p, latitude: lat, longitude: lng })))}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--g7)] px-3 py-1.5 text-xs font-semibold text-[var(--g7)] cursor-pointer"
              >
                <Crosshair className="h-3.5 w-3.5" />
                Capture GPS
              </button>
            </div>

            {driveSavedMessage && (
              <div className="flex items-start gap-2 rounded-lg border border-emerald-400 bg-[var(--g1)] px-3.5 py-2.5 text-xs font-semibold text-[var(--g9)]">
                <Check className="h-4 w-4 text-[var(--g7)] shrink-0 mt-0.5" />
                <span>{driveSavedMessage}</span>
              </div>
            )}
            {driveModalError && (
              <div className="rounded-lg border border-red-300 bg-red-50 dark:bg-red-950/30 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:text-red-300">
                {driveModalError}
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs text-[var(--mu)] mb-1">Drive Name</label>
                <input
                  required
                  value={driveForm.title}
                  onChange={(e) => setDriveForm({ ...driveForm, title: e.target.value })}
                  placeholder="Monsoon Greening Drive 2027"
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-[var(--mu)] mb-1">Description</label>
                <textarea
                  rows={2}
                  value={driveForm.description}
                  onChange={(e) => setDriveForm({ ...driveForm, description: e.target.value })}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">Date</label>
                <input
                  type="date"
                  required
                  value={driveForm.drive_date}
                  onChange={(e) => setDriveForm({ ...driveForm, drive_date: e.target.value })}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">Time</label>
                <input
                  type="time"
                  required
                  value={driveForm.drive_time}
                  onChange={(e) => setDriveForm({ ...driveForm, drive_time: e.target.value })}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">Saved Location Preset (Optional)</label>
                <select
                  value={driveForm.location_id}
                  onChange={(e) => {
                    const loc = locations.find((l) => String(l.id) === e.target.value);
                    setDriveForm({
                      ...driveForm,
                      location_id: e.target.value,
                      location_name: loc ? loc.name : driveForm.location_name,
                      latitude: loc ? String(loc.latitude) : driveForm.latitude,
                      longitude: loc ? String(loc.longitude) : driveForm.longitude,
                    });
                  }}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
                >
                  <option value="">Custom Location</option>
                  {locations.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">Location Name</label>
                <input
                  required
                  value={driveForm.location_name}
                  onChange={(e) => setDriveForm({ ...driveForm, location_name: e.target.value })}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">GPS Latitude</label>
                <input
                  type="number"
                  step="any"
                  required
                  value={driveForm.latitude}
                  onChange={(e) => setDriveForm({ ...driveForm, latitude: e.target.value })}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">GPS Longitude</label>
                <input
                  type="number"
                  step="any"
                  required
                  value={driveForm.longitude}
                  onChange={(e) => setDriveForm({ ...driveForm, longitude: e.target.value })}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">Target Trees</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={driveForm.target_trees}
                  onChange={(e) => setDriveForm({ ...driveForm, target_trees: e.target.value })}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">Tree Species</label>
                <input
                  required
                  value={driveForm.species}
                  onChange={(e) => setDriveForm({ ...driveForm, species: e.target.value })}
                  placeholder="Neem, Banyan, Bamboo"
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">Volunteer Capacity</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={driveForm.volunteer_capacity}
                  onChange={(e) => setDriveForm({ ...driveForm, volunteer_capacity: e.target.value })}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">Status</label>
                <select
                  value={driveForm.status}
                  onChange={(e) => setDriveForm({ ...driveForm, status: e.target.value as any })}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
                >
                  <option value="published">Published (Visible to Volunteers)</option>
                  <option value="draft">Draft (Hidden from Volunteers)</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-[var(--mu)] mb-1">Plantation Instructions</label>
                <textarea
                  rows={2}
                  value={driveForm.instructions}
                  onChange={(e) => setDriveForm({ ...driveForm, instructions: e.target.value })}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-[var(--mu)] mb-1">Drive Banner Image (Optional JPG/PNG/WebP)</label>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => {
                    setDriveModalError(null);
                    const file = e.target.files?.[0] || null;
                    if (file && !['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(file.type)) {
                      setDriveModalError('Only JPG, PNG, or WebP images are allowed.');
                      e.target.value = '';
                      setDriveImageFile(null);
                      return;
                    }
                    if (file && file.size > 5 * 1024 * 1024) {
                      setDriveModalError('Drive banner image exceeds the 5 MB size limit.');
                      e.target.value = '';
                      setDriveImageFile(null);
                      return;
                    }
                    setDriveImageFile(file);
                    if (file) {
                      if (driveImagePreviewUrl && driveImagePreviewUrl.startsWith('blob:')) {
                        URL.revokeObjectURL(driveImagePreviewUrl);
                      }
                      setDriveImagePreviewUrl(URL.createObjectURL(file));
                    }
                  }}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-xs"
                />
                {driveImagePreviewUrl && (
                  <img
                    src={driveImagePreviewUrl}
                    alt="Drive banner preview"
                    className="mt-2 h-28 w-full rounded-xl object-cover border border-[var(--bd)]"
                  />
                )}
              </div>
            </div>

            {driveSavedMessage && (
              <div className="flex items-start gap-2 rounded-lg border border-emerald-400 bg-[var(--g1)] px-3.5 py-2.5 text-xs font-semibold text-[var(--g9)]">
                <Check className="h-4 w-4 text-[var(--g7)] shrink-0 mt-0.5" />
                <span>{driveSavedMessage}</span>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowDriveModal(false)}
                className="rounded-lg border border-[var(--bd)] px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                {driveSavedMessage ? 'Done' : 'Cancel'}
              </button>
              {!driveSavedMessage && (
                <button
                  type="submit"
                  disabled={driveSaving}
                  className="rounded-lg bg-[var(--g7)] px-4 py-2 text-xs font-semibold text-white hover:brightness-110 disabled:opacity-50 cursor-pointer"
                >
                  {driveSaving ? 'Saving...' : 'Save Drive'}
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {/* DRIVE DETAILS MODAL */}
      {detailDrive && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl border border-[var(--bd)] bg-[var(--card)] p-6 space-y-4 max-h-[90vh] overflow-y-auto shadow-2xl animate-fade-up">
            {detailDrive.image_url && (
              <img
                src={detailDrive.image_url}
                alt={detailDrive.title}
                referrerPolicy="no-referrer"
                className="aspect-[16/8] w-full rounded-lg object-cover"
              />
            )}
            <div>
              <div className="text-xs font-mono text-[var(--g7)]">
                {detailDrive.drive_code} · {detailDrive.status.toUpperCase()}
              </div>
              <h3 className="text-xl font-bold text-[var(--tx)] mt-1">{detailDrive.title}</h3>
              <p className="text-sm text-[var(--mu)] mt-1">{detailDrive.description}</p>
            </div>
            <div className="rounded-lg border border-[var(--bd)] bg-[var(--bg)] p-3.5 text-xs space-y-1.5">
              <div className="flex items-center gap-2">
                <Calendar className="h-3.5 w-3.5 text-[var(--g7)]" />
                <span>
                  {detailDrive.drive_date} at {detailDrive.drive_time}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <MapPin className="h-3.5 w-3.5 text-[var(--g7)]" />
                <span>
                  {detailDrive.location_name} ({Number(detailDrive.latitude).toFixed(5)},{' '}
                  {Number(detailDrive.longitude).toFixed(5)})
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Trees className="h-3.5 w-3.5 text-[var(--g7)]" />
                <span>
                  Species: {detailDrive.species} · Target: {detailDrive.target_trees} trees
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Clock className="h-3.5 w-3.5 text-[var(--g7)]" />
                <span>
                  Slots: {detailDrive.available_slots} available of {detailDrive.volunteer_capacity}
                </span>
              </div>
            </div>
            {detailDrive.instructions && (
              <div>
                <div className="text-xs font-bold text-[var(--tx)] mb-1">Plantation Instructions</div>
                <p className="text-xs text-[var(--mu)] leading-relaxed">{detailDrive.instructions}</p>
              </div>
            )}
            <div className="flex flex-wrap justify-between gap-2 pt-2">
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${detailDrive.latitude},${detailDrive.longitude}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--g7)] px-3 py-2 text-xs font-semibold text-[var(--g7)]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                View on Google Maps
              </a>
              <div className="flex items-center gap-2">
                {!isAdmin && detailDrive.status === 'published' && !detailDrive.joined && (
                  <button
                    type="button"
                    onClick={() => {
                      const d = detailDrive;
                      setDetailDrive(null);
                      handleJoinDriveClick(d);
                    }}
                    className="rounded-lg bg-[var(--g7)] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                  >
                    Join Drive
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDetailDrive(null)}
                  className="rounded-lg border border-[var(--bd)] px-4 py-2 text-xs font-semibold text-[var(--tx)] cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* VOLUNTEER JOIN DRIVE CONFIRMATION MODAL */}
      {confirmJoinDrive && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl border border-[var(--bd)] bg-[var(--card)] p-6 space-y-4 max-h-[90vh] overflow-y-auto shadow-2xl animate-fade-up">
            <div>
              <div className="text-xs font-mono text-[var(--g7)]">Confirm Participation · {confirmJoinDrive.drive_code}</div>
              <h3 className="text-xl font-bold text-[var(--tx)] mt-1">{confirmJoinDrive.title}</h3>
              <p className="text-sm text-[var(--mu)] mt-1">{confirmJoinDrive.description}</p>
            </div>
            <div className="rounded-lg border border-[var(--bd)] bg-[var(--bg)] p-3.5 text-xs space-y-1.5">
              <div>
                <strong>Date &amp; Time:</strong> {confirmJoinDrive.drive_date} at {confirmJoinDrive.drive_time}
              </div>
              <div>
                <strong>Plantation Location:</strong> {confirmJoinDrive.location_name} ({Number(confirmJoinDrive.latitude).toFixed(5)},{' '}
                {Number(confirmJoinDrive.longitude).toFixed(5)})
              </div>
              <div>
                <strong>Planned Species:</strong> {confirmJoinDrive.species} · <strong>Target:</strong> {confirmJoinDrive.target_trees} trees
              </div>
              <div>
                <strong>Open Slots:</strong> {confirmJoinDrive.available_slots} of {confirmJoinDrive.volunteer_capacity}
              </div>
              {confirmJoinDrive.instructions && (
                <div>
                  <strong>Volunteer Instructions:</strong> {confirmJoinDrive.instructions}
                </div>
              )}
            </div>
            <p className="text-xs text-[var(--tx)]">
              By confirming participation, your volunteer registration will be saved in MySQL and you will unlock Tree Monitoring &amp; Photo Upload for this drive.
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${confirmJoinDrive.latitude},${confirmJoinDrive.longitude}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--g7)] px-3 py-2 text-xs font-semibold text-[var(--g7)]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                View on Google Maps
              </a>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmJoinDrive(null)}
                  className="rounded-lg border border-[var(--bd)] px-4 py-2 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => handleConfirmJoinOrLeave(confirmJoinDrive)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--g7)] px-4 py-2 text-xs font-semibold text-white hover:brightness-110 cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" />
                  Confirm Participation
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ADMIN VIEW VOLUNTEERS MODAL */}
      {volunteersDrive && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-2xl border border-[var(--bd)] bg-[var(--card)] p-6 space-y-4 max-h-[85vh] overflow-y-auto shadow-2xl animate-fade-up">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-[var(--tx)]">
                  Joined Volunteers · {volunteersDrive.title}
                </h3>
                <p className="text-xs text-[var(--mu)]">
                  Volunteers registered in MySQL for {volunteersDrive.drive_code}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setVolunteersDrive(null)}
                className="rounded-lg border border-[var(--bd)] px-3 py-1.5 text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>

            {driveVolunteers.length === 0 ? (
              <p className="py-6 text-center text-sm text-[var(--mu)]">No volunteers have joined this drive yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--bd)] text-[var(--mu)]">
                      <th className="py-2 pr-3">Volunteer</th>
                      <th className="py-2 pr-3">Email</th>
                      <th className="py-2 pr-3">Organization</th>
                      <th className="py-2 pr-3 text-right">Trees Added</th>
                      <th className="py-2 text-right">Updates</th>
                    </tr>
                  </thead>
                  <tbody>
                    {driveVolunteers.map((v) => (
                      <tr key={v.id} className="border-b border-[var(--bd)]">
                        <td className="py-2 pr-3 font-semibold text-[var(--tx)]">{v.name}</td>
                        <td className="py-2 pr-3 text-[var(--mu)]">{v.email}</td>
                        <td className="py-2 pr-3 text-[var(--mu)]">{v.organization || 'Community'}</td>
                        <td className="py-2 pr-3 text-right font-mono">{v.trees_added}</td>
                        <td className="py-2 text-right font-mono">{v.monitoring_updates}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* REGISTER NEWLY PLANTED TREE MODAL */}
      {showAddTreeModal && (
        <RegisterTreeModal
          drives={isAdmin ? drives : joinedDrives}
          initialDrive={addTreePreselectedDrive}
          onClose={() => setShowAddTreeModal(false)}
          onSuccess={async (tree) => {
            setNotice(`Registered tree ${tree.tree_uid} (${tree.tree_name}) with QR passport!`);
            await onRefresh();
          }}
          onOpenPublicTree={(uid) => {
            setShowAddTreeModal(false);
            onOpenPublicTree(uid);
          }}
        />
      )}

      {/* UPDATE TREE SURVIVAL STATUS MODAL */}
      {showSurvivalModal && (
        <SurvivalUpdateModal
          drives={isAdmin ? drives : joinedDrives}
          initialDriveId={survivalPreselectedDrive?.id}
          onClose={() => setShowSurvivalModal(false)}
          onSuccess={async (rep) => {
            setShowSurvivalModal(false);
            setNotice(
              `Saved survival update for ${rep.drive_title}: ${rep.total_trees_alive} alive, ${rep.total_trees_dead} dead, ${rep.total_trees_needing_attention} needing attention (${rep.total_trees_planted} planted).`
            );
            await onRefresh();
          }}
        />
      )}

      {/* TREE DETAILS MODAL */}
      {detailTree && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl border border-[var(--bd)] bg-[var(--card)] p-6 space-y-4 max-h-[90vh] overflow-y-auto shadow-2xl animate-fade-up">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="font-mono text-xs text-[var(--g7)]">
                  {detailTree.tree_uid} · <span className={conditionTextClass(detailTree.current_condition)}>{detailTree.current_condition}</span>
                </div>
                <h3 className="text-xl font-bold text-[var(--tx)] mt-1">{detailTree.tree_name}</h3>
                <p className="text-xs text-[var(--mu)]">
                  {detailTree.species} {detailTree.scientific_name ? <span className="italic">({detailTree.scientific_name})</span> : null}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailTree(null)}
                className="rounded-lg border border-[var(--bd)] p-1.5 text-[var(--mu)] hover:text-[var(--tx)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {(detailTree.latest_photo_url || detailTree.photo_url) && (
              <img
                src={detailTree.latest_photo_url || detailTree.photo_url || ''}
                alt={detailTree.tree_name}
                referrerPolicy="no-referrer"
                className="aspect-[16/9] w-full rounded-lg object-cover border border-[var(--bd)]"
              />
            )}

            <div className="rounded-lg border border-[var(--bd)] bg-[var(--bg)] p-3.5 text-xs space-y-1.5">
              <div><strong>Plantation Drive:</strong> {detailTree.drive_title} ({detailTree.drive_code})</div>
              <div><strong>Location Spot:</strong> {detailTree.location_name}</div>
              <div className="font-mono">
                <strong>GPS Coordinates:</strong> {Number(detailTree.latitude).toFixed(6)}, {Number(detailTree.longitude).toFixed(6)}
              </div>
              <div><strong>Plantation Date:</strong> {detailTree.planting_date}</div>
              <div><strong>Last Monitoring Date:</strong> {detailTree.last_monitored_date || detailTree.planting_date}</div>
              <div><strong>Registered By:</strong> {detailTree.added_by_name || 'Field Steward'}</div>
              <div><strong>Total Monitoring Updates:</strong> {detailTree.monitoring_count}</div>
              {(detailTree.latest_notes || detailTree.maintenance_notes) && (
                <div><strong>Latest Notes:</strong> {detailTree.latest_notes || detailTree.maintenance_notes}</div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${detailTree.latitude},${detailTree.longitude}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--g7)] px-3 py-2 text-xs font-semibold text-[var(--g7)]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                View on Google Maps
              </a>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const t = detailTree;
                    setDetailTree(null);
                    openMonitorTree(t);
                  }}
                  className="rounded-lg bg-[var(--g7)] px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
                >
                  Update Tree Status
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const t = detailTree;
                    setDetailTree(null);
                    openHistoryModal(t);
                  }}
                  className="rounded-lg border border-[var(--bd)] px-3.5 py-2 text-xs font-semibold cursor-pointer"
                >
                  Monitoring History
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MONITORING UPDATE MODAL */}
      {monitorTree && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <form
            onSubmit={handleSubmitMonitoring}
            className="w-full max-w-lg rounded-2xl border border-[var(--bd)] bg-[var(--card)] p-6 space-y-4 max-h-[90vh] overflow-y-auto shadow-2xl animate-fade-up"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-[var(--tx)]">Update Tree Monitoring &amp; Progress</h3>
                <p className="text-xs font-mono text-[var(--mu)]">
                  {monitorTree.tree_uid} · {monitorTree.tree_name}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  captureGps((lat, lng) => setMonitorForm((p) => ({ ...p, latitude: lat, longitude: lng })))
                }
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--g7)] px-3 py-1.5 text-xs font-semibold text-[var(--g7)] cursor-pointer"
              >
                <Crosshair className="h-3.5 w-3.5" />
                Capture GPS
              </button>
            </div>

            {monitorModalError && (
              <div className="rounded-lg border border-red-300 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300">
                {monitorModalError}
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">Monitoring Date</label>
                <input
                  type="date"
                  required
                  value={monitorForm.monitoring_date}
                  onChange={(e) => setMonitorForm({ ...monitorForm, monitoring_date: e.target.value })}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">Tree Condition</label>
                <select
                  value={monitorForm.tree_condition}
                  onChange={(e) => setMonitorForm({ ...monitorForm, tree_condition: e.target.value as any })}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
                >
                  <option value="Healthy">Healthy</option>
                  <option value="Needs Attention">Needs Attention</option>
                  <option value="At Risk">At Risk</option>
                  <option value="Dead">Dead / Not Surviving</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">GPS Latitude</label>
                <input
                  type="number"
                  step="any"
                  value={monitorForm.latitude}
                  onChange={(e) => setMonitorForm({ ...monitorForm, latitude: e.target.value })}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">GPS Longitude</label>
                <input
                  type="number"
                  step="any"
                  value={monitorForm.longitude}
                  onChange={(e) => setMonitorForm({ ...monitorForm, longitude: e.target.value })}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-[var(--mu)] mb-1">Upload Latest Tree Photograph (JPG/PNG/WebP max 5MB)</label>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleMonitorPhotoChange}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-xs"
                />
                {monitorPhotoPreviewUrl && (
                  <div className="mt-2 flex items-center gap-3">
                    <img
                      src={monitorPhotoPreviewUrl}
                      alt="Monitoring upload preview"
                      className="h-20 w-28 rounded-lg object-cover border border-[var(--bd)]"
                    />
                    <span className="text-xs text-[var(--mu)]">{monitorPhotoFile?.name}</span>
                  </div>
                )}
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-[var(--mu)] mb-1">Current Observations</label>
                <textarea
                  rows={2}
                  required
                  value={monitorForm.observations}
                  onChange={(e) => setMonitorForm({ ...monitorForm, observations: e.target.value })}
                  placeholder="Describe height growth, leaf health, canopy vigor..."
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-[var(--mu)] mb-1">Watering &amp; Maintenance Activities</label>
                <textarea
                  rows={2}
                  value={monitorForm.maintenance_notes}
                  onChange={(e) => setMonitorForm({ ...monitorForm, maintenance_notes: e.target.value })}
                  placeholder="Watering schedule, mulching, tree guard check, pest treatment..."
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMonitorTree(null)}
                className="rounded-lg border border-[var(--bd)] px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={monitorModalSubmitting}
                className="rounded-lg bg-[var(--g7)] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
              >
                {monitorModalSubmitting ? 'Saving...' : 'Submit Monitoring Update'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ADMIN EDIT TREE MODAL */}
      {editTree && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveAdminTree}
            className="w-full max-w-lg rounded-2xl border border-[var(--bd)] bg-[var(--card)] p-6 space-y-4 shadow-2xl animate-fade-up"
          >
            <h3 className="font-display text-lg font-bold text-[var(--tx)]">Edit Tree Record · {editTree.tree_uid}</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">Tree Name</label>
                <input
                  required
                  value={editTreeForm.tree_name}
                  onChange={(e) => setEditTreeForm({ ...editTreeForm, tree_name: e.target.value })}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">Species</label>
                <input
                  required
                  value={editTreeForm.species}
                  onChange={(e) => setEditTreeForm({ ...editTreeForm, species: e.target.value })}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">Scientific Name</label>
                <input
                  value={editTreeForm.scientific_name}
                  onChange={(e) => setEditTreeForm({ ...editTreeForm, scientific_name: e.target.value })}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">Condition</label>
                <select
                  value={editTreeForm.current_condition}
                  onChange={(e) => setEditTreeForm({ ...editTreeForm, current_condition: e.target.value as TreeCondition })}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
                >
                  <option value="Healthy">Healthy</option>
                  <option value="Needs Attention">Needs Attention</option>
                  <option value="Not Surviving">Not Surviving</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">Latitude</label>
                <input
                  type="number"
                  step="any"
                  value={editTreeForm.latitude}
                  onChange={(e) => setEditTreeForm({ ...editTreeForm, latitude: e.target.value })}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">Longitude</label>
                <input
                  type="number"
                  step="any"
                  value={editTreeForm.longitude}
                  onChange={(e) => setEditTreeForm({ ...editTreeForm, longitude: e.target.value })}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm font-mono"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditTree(null)}
                className="rounded-lg border border-[var(--bd)] px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[var(--g7)] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* HISTORY & PHOTOS MODAL */}
      {historyTree && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-2xl border border-[var(--bd)] bg-[var(--card)] p-6 space-y-4 max-h-[88vh] overflow-y-auto shadow-2xl animate-fade-up">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg font-bold text-[var(--tx)]">
                  Monitoring History · {historyTree.tree_name}
                </h3>
                <p className="text-xs font-mono text-[var(--mu)]">
                  {historyTree.tree_uid} · {historyTree.species}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryTree(null)}
                className="rounded-lg border border-[var(--bd)] px-3 py-1.5 text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>

            {treePhotos.length > 0 && (
              <div className="grid gap-3 sm:grid-cols-2">
                {treePhotos.map((p) => (
                  <div key={p.id} className="overflow-hidden rounded-lg border border-[var(--bd)]">
                    <img
                      src={p.photo_url}
                      alt={p.caption || historyTree.tree_name}
                      referrerPolicy="no-referrer"
                      className="aspect-[4/3] w-full object-cover"
                    />
                    <div className="p-2 text-xs text-[var(--mu)]">
                      {p.caption} {p.uploader_name ? `· ${p.uploader_name}` : ''}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-2.5">
              {treeHistory.map((h) => (
                <div key={h.id} className="rounded-lg border border-[var(--bd)] p-3 text-xs space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono">
                    <span className="font-semibold text-[var(--tx)]">
                      {h.monitoring_date} · <span className={conditionTextClass(h.tree_condition)}>{h.tree_condition}</span>
                    </span>
                    <span className="text-[var(--mu)]">
                      Volunteer #{h.volunteer_id || '—'} ({h.volunteer_name || 'Field Steward'})
                    </span>
                  </div>
                  {h.observations && (
                    <p className="text-sm text-[var(--tx)]">
                      <strong>Observations:</strong> {h.observations}
                    </p>
                  )}
                  {h.maintenance_notes && (
                    <p className="text-xs text-[var(--mu)]">
                      <strong>Maintenance:</strong> {h.maintenance_notes}
                    </p>
                  )}
                  {!h.observations && !h.maintenance_notes && (
                    <p className="text-sm text-[var(--tx)]">{h.notes}</p>
                  )}
                  {h.photograph_url && (
                    <img
                      src={h.photograph_url}
                      alt="Monitoring check"
                      referrerPolicy="no-referrer"
                      className="mt-1 h-28 w-40 rounded-lg object-cover border border-[var(--bd)]"
                    />
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* QR CODE MODAL */}
      {qrTree && (
        <TreeQrModal
          tree={qrTree}
          onClose={() => setQrTree(null)}
          onOpenPublicPage={onOpenPublicTree}
        />
      )}

      {/* ADMIN ADD LOCATION MODAL */}
      {showLocModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveLocation}
            className="w-full max-w-xl rounded-2xl border border-[var(--bd)] bg-[var(--card)] p-6 space-y-4 shadow-2xl animate-fade-up"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[var(--tx)]">Add Plantation Location</h3>
              <button
                type="button"
                onClick={() => captureGps((lat, lng) => setLocForm((p) => ({ ...p, latitude: lat, longitude: lng })))}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--g7)] px-3 py-1.5 text-xs font-semibold text-[var(--g7)] cursor-pointer"
              >
                <Crosshair className="h-3.5 w-3.5" />
                Use My GPS
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs text-[var(--mu)] mb-1">Site Name</label>
                <input
                  required
                  value={locForm.name}
                  onChange={(e) => setLocForm({ ...locForm, name: e.target.value })}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-[var(--mu)] mb-1">Full Address</label>
                <input
                  required
                  value={locForm.address}
                  onChange={(e) => setLocForm({ ...locForm, address: e.target.value })}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">City</label>
                <input
                  required
                  value={locForm.city}
                  onChange={(e) => setLocForm({ ...locForm, city: e.target.value })}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">State</label>
                <input
                  required
                  value={locForm.state}
                  onChange={(e) => setLocForm({ ...locForm, state: e.target.value })}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">Latitude</label>
                <input
                  type="number"
                  step="any"
                  required
                  value={locForm.latitude}
                  onChange={(e) => setLocForm({ ...locForm, latitude: e.target.value })}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--mu)] mb-1">Longitude</label>
                <input
                  type="number"
                  step="any"
                  required
                  value={locForm.longitude}
                  onChange={(e) => setLocForm({ ...locForm, longitude: e.target.value })}
                  className="w-full rounded-lg border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-sm font-mono"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowLocModal(false)}
                className="rounded-lg border border-[var(--bd)] px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[var(--g7)] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                Save Location
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmLeaveDrive)}
        title="Leave Plantation Drive?"
        message={`Leave "${confirmLeaveDrive?.title}"? Your previously logged trees and monitoring updates stay preserved in the database.`}
        confirmLabel="Leave Drive"
        variant="primary"
        onConfirm={() => {
          if (confirmLeaveDrive) handleConfirmJoinOrLeave(confirmLeaveDrive);
        }}
        onCancel={() => setConfirmLeaveDrive(null)}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteDrive)}
        title="Delete Plantation Drive?"
        message={`Permanently delete "${confirmDeleteDrive?.title}" (${confirmDeleteDrive?.drive_code}) and its associated monitoring records? Carbon offsets will automatically recalculate.`}
        confirmLabel="Delete Drive"
        loading={deletingDrive}
        onConfirm={handleDeleteDriveConfirm}
        onCancel={() => setConfirmDeleteDrive(null)}
      />
    </>
  );
}
