import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Search,
  Shield,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  UserX,
} from 'lucide-react';
import { api } from '../api';
import { Role, User } from '../types';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useToast } from '../components/ToastContext';
import { AnimatedNumber } from '../components/AnimatedNumber';

interface VolunteerManagementPageProps {
  currentUser: User;
  onRefresh: () => Promise<void>;
}

const PAGE_SIZE = 8;

export function VolunteerManagementPage({ currentUser, onRefresh }: VolunteerManagementPageProps) {
  const toast = useToast();
  const [usersList, setUsersList] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | Role>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [page, setPage] = useState(1);

  // Create Account Form
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newOrg, setNewOrg] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<Role>('volunteer');
  const [creating, setCreating] = useState(false);

  // Delete Confirmation
  const [deleteTarget, setDeleteTarget] = useState<User | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadUsers = async () => {
    setLoading(true);
    try {
      const res = await api.get<{ users: User[] }>('/api/users');
      setUsersList(res.users || []);
    } catch (err) {
      toast.error((err as Error).message, 'Failed to load users');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUsers();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return usersList.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (statusFilter !== 'all' && (u.status || 'active') !== statusFilter) return false;
      if (q && !`${u.name} ${u.email} ${u.organization || ''} ${u.phone || ''}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [usersList, search, roleFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pagedUsers = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      await api.post('/api/users', {
        name: newName.trim(),
        email: newEmail.trim(),
        phone: newPhone.trim(),
        organization: newOrg.trim() || undefined,
        password: newPassword,
        role: newRole,
      });
      setNewName('');
      setNewEmail('');
      setNewPhone('');
      setNewOrg('');
      setNewPassword('');
      toast.success(`Created ${newRole} account successfully.`);
      await loadUsers();
      await onRefresh();
    } catch (err) {
      toast.error((err as Error).message, 'Account creation failed');
    } finally {
      setCreating(false);
    }
  };

  const handleUpdateUser = async (target: User, patch: { role?: Role; status?: 'active' | 'suspended' }) => {
    try {
      await api.patch(`/api/users/${target.id}`, patch);
      toast.success(`Updated ${target.name}.`);
      await loadUsers();
      await onRefresh();
    } catch (err) {
      toast.error((err as Error).message, 'Update failed');
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.del(`/api/users/${deleteTarget.id}`);
      toast.success(`Deleted user ${deleteTarget.name}.`);
      setDeleteTarget(null);
      await loadUsers();
      await onRefresh();
    } catch (err) {
      toast.error((err as Error).message, 'Delete failed');
    } finally {
      setDeleting(false);
    }
  };

  const volunteersCount = usersList.filter((u) => u.role === 'volunteer').length;
  const adminsCount = usersList.filter((u) => u.role === 'admin').length;
  const activeCount = usersList.filter((u) => (u.status || 'active') === 'active').length;

  return (
    <div className="space-y-6 animate-fade-up">
      <section className="gt-section-canopy gt-card rounded-3xl p-6 sm:p-7">
        <span className="text-[11px] font-mono uppercase tracking-[0.2em] text-[var(--g7)] font-semibold">
          Directory &amp; Role Administration
        </span>
        <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-[var(--g9)]">
          Volunteer &amp; Role Management
        </h1>
        <p className="mt-1 text-sm text-[var(--mu)]">
          Manage volunteer accounts, assign administrator privileges, and monitor account status.
        </p>
      </section>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="gt-card gt-card-interactive rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--mu)]">
            <span>Total Accounts</span>
            <span className="gt-icon-box">
              <Users className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-1.5 font-display text-2xl font-extrabold text-[var(--tx)] tabular-nums">
            <AnimatedNumber value={usersList.length} />
          </div>
        </div>
        <div className="gt-card gt-card-interactive rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--mu)]">
            <span>Volunteers</span>
            <span className="gt-icon-box">
              <UserCheck className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-1.5 font-display text-2xl font-extrabold text-[var(--g7)] tabular-nums">
            <AnimatedNumber value={volunteersCount} />
          </div>
        </div>
        <div className="gt-card gt-card-interactive rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--mu)]">
            <span>Administrators</span>
            <span className="gt-icon-box">
              <Shield className="h-4 w-4 text-[var(--g9)]" />
            </span>
          </div>
          <div className="mt-1.5 font-display text-2xl font-extrabold text-[var(--g9)] tabular-nums">
            <AnimatedNumber value={adminsCount} />
          </div>
        </div>
        <div className="gt-card gt-card-interactive rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--mu)]">
            <span>Active Accounts</span>
            <span className="gt-icon-box">
              <UserX className="h-4 w-4 text-[#059669]" />
            </span>
          </div>
          <div className="mt-1.5 font-display text-2xl font-extrabold text-[#059669] tabular-nums">
            <AnimatedNumber value={activeCount} />
          </div>
        </div>
      </div>

      {/* Create New User Card */}
      <form onSubmit={handleCreateUser} className="gt-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-[var(--tx)]">
            <UserPlus className="h-4 w-4 text-[var(--g7)]" />
            Create Admin / Volunteer Account
          </div>
          <button
            type="button"
            onClick={() => setNewRole('admin')}
            className="rounded-lg border border-[var(--g7)] px-3 py-1.5 text-xs font-semibold text-[var(--g7)] hover:bg-[var(--g1)] transition cursor-pointer"
          >
            Preset Role: Admin
          </button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <input
            required
            placeholder="Full Name"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            className="rounded-xl border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-xs"
          />
          <input
            required
            type="email"
            placeholder="Email Address"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            className="rounded-xl border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-xs"
          />
          <input
            placeholder="Mobile (Optional)"
            value={newPhone}
            onChange={(e) => setNewPhone(e.target.value)}
            className="rounded-xl border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-xs"
          />
          <input
            placeholder="Organization"
            value={newOrg}
            onChange={(e) => setNewOrg(e.target.value)}
            className="rounded-xl border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-xs"
          />
          <input
            required
            type="password"
            minLength={6}
            placeholder="Password (min 6)"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="rounded-xl border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-xs"
          />
          <div className="flex gap-2">
            <select
              value={newRole}
              onChange={(e) => setNewRole(e.target.value as Role)}
              className="flex-1 rounded-xl border border-[var(--bd)] bg-[var(--bg)] px-2.5 py-2 text-xs font-semibold"
            >
              <option value="volunteer">Volunteer</option>
              <option value="admin">Admin</option>
            </select>
            <button
              type="submit"
              disabled={creating}
              className="gt-btn-primary rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              {creating ? 'Creating...' : newRole === 'admin' ? 'Create Admin' : 'Create Volunteer'}
            </button>
          </div>
        </div>
      </form>

      {/* Search & Filters + User Table */}
      <div className="gt-card rounded-2xl p-5 space-y-4">
        <div className="grid gap-3 sm:grid-cols-4">
          <div className="sm:col-span-2 relative group">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--mu)] transition-colors group-focus-within:text-[var(--g7)]" />
            <input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search by name, email, phone, or organization..."
              className="w-full rounded-xl border border-[var(--bd)] bg-[var(--bg)] pl-9 pr-3 py-2 text-xs"
            />
          </div>
          <select
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value as 'all' | Role);
              setPage(1);
            }}
            className="rounded-xl border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-xs"
          >
            <option value="all">All Roles</option>
            <option value="volunteer">Volunteers Only</option>
            <option value="admin">Administrators Only</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as 'all' | 'active' | 'suspended');
              setPage(1);
            }}
            className="rounded-xl border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-xs"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </select>
        </div>

        <div className="overflow-x-auto rounded-xl border border-[var(--bd)]">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--bg-alt)]/70">
              <tr className="border-b border-[var(--bd)] text-[var(--mu)]">
                <th className="px-3 py-2.5">Name</th>
                <th className="px-3 py-2.5">Email</th>
                <th className="px-3 py-2.5">Organization</th>
                <th className="px-3 py-2.5">Role</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[var(--mu)]">
                    Loading user directory...
                  </td>
                </tr>
              ) : pagedUsers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[var(--mu)]">
                    No matching users found.
                  </td>
                </tr>
              ) : (
                pagedUsers.map((u) => {
                  const isSelf = u.id === currentUser.id;
                  const status = u.status || 'active';
                  return (
                    <tr key={u.id} className="border-b border-[var(--bd)] last:border-b-0">
                      <td className="px-3 py-3">
                        <div className="font-semibold text-[var(--tx)]">{u.name}</div>
                        {u.phone && <div className="text-[11px] font-mono text-[var(--mu)]">{u.phone}</div>}
                      </td>
                      <td className="px-3 py-3 font-mono text-[var(--mu)]">{u.email}</td>
                      <td className="px-3 py-3 text-[var(--tx)]">{u.organization || '—'}</td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-flex items-center gap-1 font-mono text-[11px] font-bold uppercase tracking-wide ${
                            u.role === 'admin'
                              ? 'text-[var(--g9)]'
                              : 'text-[var(--g7)]'
                          }`}
                        >
                          {u.role === 'admin' && <Shield className="h-3 w-3" />}
                          {u.role}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`font-mono text-[11px] font-semibold uppercase ${
                            status === 'active'
                              ? 'text-[#059669]'
                              : 'text-[#dc2626]'
                          }`}
                        >
                          {status}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          disabled={isSelf}
                          onClick={() => handleUpdateUser(u, { role: u.role === 'admin' ? 'volunteer' : 'admin' })}
                          className="rounded-lg border border-[var(--bd)] px-2.5 py-1 text-[11px] font-semibold hover:bg-[var(--g1)] disabled:opacity-40 cursor-pointer"
                        >
                          {u.role === 'admin' ? 'Make Volunteer' : 'Make Admin'}
                        </button>
                        <button
                          type="button"
                          disabled={isSelf}
                          onClick={() =>
                            handleUpdateUser(u, { status: status === 'active' ? 'suspended' : 'active' })
                          }
                          className="rounded-lg border border-[var(--bd)] px-2.5 py-1 text-[11px] font-semibold hover:bg-[var(--g1)] disabled:opacity-40 cursor-pointer"
                        >
                          {status === 'active' ? 'Suspend' : 'Activate'}
                        </button>
                        <button
                          type="button"
                          disabled={isSelf}
                          onClick={() => setDeleteTarget(u)}
                          title="Delete User"
                          className="rounded-lg border border-red-300 px-2 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50 disabled:opacity-40 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5 inline" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between pt-2 border-t border-[var(--bd)] text-xs text-[var(--mu)]">
            <span>
              Showing {(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, filtered.length)} of{' '}
              {filtered.length}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-[var(--bd)] p-1.5 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="font-mono px-2">
                {currentPage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="rounded-lg border border-[var(--bd)] p-1.5 disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete User Account?"
        message={`Are you sure you want to permanently remove ${deleteTarget?.name} (${deleteTarget?.email})? This action cannot be undone.`}
        confirmLabel="Delete Account"
        loading={deleting}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
