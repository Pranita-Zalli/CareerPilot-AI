import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Table2,
  Columns3,
  BarChart3,
  Calendar,
  ExternalLink,
  Pencil,
  Trash2,
  X,
  BellRing,
} from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { apiRequest, isSafeExternalUrl } from '../lib/api';
import {
  APPLICATION_STATUSES,
  type ApplicationStatus,
  type JobApplication,
} from '../types/career';

interface JobManagementViewProps {
  onDataChanged: () => void;
}

const EMPTY_FORM = {
  company: '',
  role_title: '',
  location: '',
  salary: '',
  work_mode: 'Remote',
  status: 'Applied' as ApplicationStatus,
  application_date: new Date().toISOString().slice(0, 10),
  interview_date: '',
  follow_up_date: '',
  apply_url: '',
  contact_name: '',
  contact_email: '',
  job_description: '',
  notes: '',
};

const STATUS_TEXT_COLOR: Record<ApplicationStatus, string> = {
  Saved: 'text-[#66758D] dark:text-[#9AA8C0]',
  Applied: 'text-[#6653E8] dark:text-[#7865F5]',
  Assessment: 'text-[#0284C7] dark:text-[#38D9F5]',
  Interview: 'text-[#7C3AED] dark:text-[#A78BFA]',
  Offer: 'text-[#15803D] dark:text-[#46D6A0]',
  Rejected: 'text-[#D63354] dark:text-[#FF7185]',
  Withdrawn: 'text-[#B45309] dark:text-[#F5B84B]',
};

export default function JobManagementView({ onDataChanged }: JobManagementViewProps) {
  const [applications, setApplications] = useState<JobApplication[]>([]);
  const [viewMode, setViewMode] = useState<'table' | 'kanban' | 'analytics'>('table');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  async function loadApplications() {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ applications: JobApplication[] }>('/applications');
      setApplications(res.applications);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load applications.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadApplications();
  }, []);

  function openNewModal() {
    setEditingId(null);
    setForm({ ...EMPTY_FORM, application_date: new Date().toISOString().slice(0, 10) });
    setModalOpen(true);
  }

  function openEditModal(app: JobApplication) {
    setEditingId(app.id);
    setForm({
      company: app.company,
      role_title: app.role_title,
      location: app.location,
      salary: app.salary,
      work_mode: app.work_mode || 'Remote',
      status: app.status,
      application_date: app.application_date,
      interview_date: app.interview_date,
      follow_up_date: app.follow_up_date,
      apply_url: app.apply_url,
      contact_name: app.contact_name,
      contact_email: app.contact_email,
      job_description: app.job_description,
      notes: app.notes,
    });
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (editingId) {
        const res = await apiRequest<{ application: JobApplication }>(`/applications/${editingId}`, {
          method: 'PUT',
          body: form,
        });
        setApplications((prev) =>
          prev.map((a) => (a.id === editingId ? res.application : a))
        );
      } else {
        const res = await apiRequest<{ application: JobApplication }>('/applications', {
          method: 'POST',
          body: form,
        });
        setApplications((prev) => [res.application, ...prev]);
      }
      setModalOpen(false);
      onDataChanged();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save application.');
    } finally {
      setSaving(false);
    }
  }

  async function quickStatusUpdate(id: number, status: ApplicationStatus) {
    try {
      const res = await apiRequest<{ application: JobApplication }>(`/applications/${id}`, {
        method: 'PUT',
        body: { status },
      });
      setApplications((prev) => prev.map((a) => (a.id === id ? res.application : a)));
      onDataChanged();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to update status.');
    }
  }

  async function handleDelete(id: number) {
    try {
      await apiRequest(`/applications/${id}`, { method: 'DELETE' });
      setApplications((prev) => prev.filter((a) => a.id !== id));
      onDataChanged();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to delete application.');
    }
  }

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return applications.filter((a) => {
      if (statusFilter !== 'All' && a.status !== statusFilter) return false;
      if (q) {
        const hay = `${a.company} ${a.role_title} ${a.location} ${a.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [applications, statusFilter, searchTerm]);

  const reminders = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return applications
      .filter(
        (a) =>
          (a.interview_date && a.interview_date >= today) ||
          (a.follow_up_date && !['Rejected', 'Withdrawn', 'Offer'].includes(a.status))
      )
      .sort((a, b) => (a.interview_date || a.follow_up_date).localeCompare(b.interview_date || b.follow_up_date))
      .slice(0, 5);
  }, [applications]);

  const analyticsData = useMemo(() => {
    const counts = APPLICATION_STATUSES.map((status) => ({
      status,
      count: applications.filter((a) => a.status === status).length,
    }));
    const appliedTotal = applications.filter((a) => a.status !== 'Saved').length;
    const interviewTotal = applications.filter((a) =>
      ['Interview', 'Offer'].includes(a.status)
    ).length;
    const offerTotal = applications.filter((a) => a.status === 'Offer').length;
    return {
      counts,
      appliedTotal,
      interviewRate: appliedTotal > 0 ? Math.round((interviewTotal / appliedTotal) * 100) : 0,
      offerRate: appliedTotal > 0 ? Math.round((offerTotal / appliedTotal) * 100) : 0,
    };
  }, [applications]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight">Job Management</h2>
          <p className="text-xs sm:text-sm text-[#66758D] dark:text-[#9AA8C0]">
            Track every opportunity from Saved to Offer with interviews, follow-ups, and analytics.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#EEF1F8] dark:bg-[#1B2640]">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-white dark:bg-[#131B2E] text-[#182238] dark:text-[#F4F6FF] shadow-xs'
                  : 'text-[#66758D] dark:text-[#9AA8C0]'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              <span>Table</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                viewMode === 'kanban'
                  ? 'bg-white dark:bg-[#131B2E] text-[#182238] dark:text-[#F4F6FF] shadow-xs'
                  : 'text-[#66758D] dark:text-[#9AA8C0]'
              }`}
            >
              <Columns3 className="w-3.5 h-3.5" />
              <span>Kanban</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('analytics')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                viewMode === 'analytics'
                  ? 'bg-white dark:bg-[#131B2E] text-[#182238] dark:text-[#F4F6FF] shadow-xs'
                  : 'text-[#66758D] dark:text-[#9AA8C0]'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Analytics</span>
            </button>
          </div>

          <button
            type="button"
            onClick={openNewModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-white cp-btn-primary hover:opacity-95 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add Application</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-[#FF7185]/10 border border-[#FF7185]/30 text-xs text-[#D63354] dark:text-[#FF7185]">
          {error}
        </div>
      )}

      {/* Reminders Strip */}
      {reminders.length > 0 && (
        <section className="p-4 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#6653E8] dark:text-[#A78BFA]">
            <BellRing className="w-4 h-4" />
            <span>Upcoming Interviews & Follow-Up Reminders</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {reminders.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => openEditModal(r)}
                className="text-left p-3 rounded-xl bg-[#F6F7FC] dark:bg-[#1B2640] hover:opacity-90 transition-opacity cursor-pointer"
              >
                <p className="text-xs font-semibold truncate">
                  {r.role_title} · {r.company}
                </p>
                <p className="text-[11px] text-[#66758D] dark:text-[#9AA8C0] font-mono tabular-nums mt-1">
                  {r.interview_date ? `Interview: ${r.interview_date}` : `Follow-up: ${r.follow_up_date}`}
                </p>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Filter Toolbar */}
      {viewMode !== 'analytics' && (
        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Filter by company, role, location, or notes..."
            className="flex-1 px-4 py-2 rounded-xl text-sm bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 focus:outline-none focus:ring-2 focus:ring-[#7865F5]"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3.5 py-2 rounded-xl text-sm bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10"
          >
            <option value="All">All Statuses ({applications.length})</option>
            {APPLICATION_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st} ({applications.filter((a) => a.status === st).length})
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Main Content */}
      {loading ? (
        <div className="h-64 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 animate-pulse" />
      ) : viewMode === 'table' ? (
        <div className="rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 overflow-hidden">
          {filtered.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <p className="text-sm font-semibold">No applications recorded yet</p>
              <p className="text-xs text-[#66758D] dark:text-[#9AA8C0]">
                Log an application manually or mark roles as Applied from Smart Job Search.
              </p>
              <button
                type="button"
                onClick={openNewModal}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-white cp-btn-primary cursor-pointer"
              >
                Add First Application
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E5E9F2] dark:border-white/10 text-xs text-[#66758D] dark:text-[#9AA8C0]">
                    <th className="py-3 px-4 font-semibold">Role & Company</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                    <th className="py-3 px-4 font-semibold">Applied</th>
                    <th className="py-3 px-4 font-semibold">Interview / Follow-up</th>
                    <th className="py-3 px-4 font-semibold">Contact</th>
                    <th className="py-3 px-4 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E9F2] dark:divide-white/10 text-sm">
                  {filtered.map((app) => (
                    <tr key={app.id} className="hover:bg-[#F6F7FC] dark:hover:bg-[#1B2640]/50 transition-colors">
                      <td className="py-3 px-4">
                        <p className="font-semibold">{app.role_title}</p>
                        <p className="text-xs text-[#66758D] dark:text-[#9AA8C0]">
                          {app.company}
                          {app.location ? ` · ${app.location}` : ''}
                          {app.salary ? ` · ${app.salary}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <select
                          value={app.status}
                          onChange={(e) => quickStatusUpdate(app.id, e.target.value as ApplicationStatus)}
                          className={`text-xs font-semibold bg-transparent border border-[#E5E9F2] dark:border-white/10 rounded-lg px-2 py-1 ${STATUS_TEXT_COLOR[app.status]}`}
                        >
                          {APPLICATION_STATUSES.map((st) => (
                            <option key={st} value={st} className="text-[#182238] dark:text-[#F4F6FF] bg-white dark:bg-[#131B2E]">
                              {st}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-4 text-xs font-mono tabular-nums text-[#66758D] dark:text-[#9AA8C0]">
                        {app.application_date || '—'}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono tabular-nums">
                        {app.interview_date ? (
                          <span className="text-[#6653E8] dark:text-[#A78BFA] inline-flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5" />
                            {app.interview_date}
                          </span>
                        ) : app.follow_up_date ? (
                          <span className="text-[#B45309] dark:text-[#F5B84B]">Follow-up {app.follow_up_date}</span>
                        ) : (
                          <span className="text-[#66758D] dark:text-[#9AA8C0]">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#66758D] dark:text-[#9AA8C0]">
                        {app.contact_name || app.contact_email || '—'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {isSafeExternalUrl(app.apply_url) && (
                            <a
                              href={app.apply_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-1.5 rounded-lg text-[#66758D] dark:text-[#9AA8C0] hover:text-[#38D9F5]"
                              title="Open listing"
                            >
                              <ExternalLink className="w-4 h-4" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditModal(app)}
                            className="p-1.5 rounded-lg text-[#66758D] dark:text-[#9AA8C0] hover:text-[#7865F5] cursor-pointer"
                            title="Edit application"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(app.id)}
                            className="p-1.5 rounded-lg text-[#66758D] dark:text-[#9AA8C0] hover:text-[#FF7185] cursor-pointer"
                            title="Delete application"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : viewMode === 'kanban' ? (
        <div className="flex gap-3 overflow-x-auto pb-3 snap-x snap-mandatory -mx-1 px-1 md:mx-0 md:px-0 md:pb-0 md:grid md:grid-cols-2 xl:grid-cols-4 md:gap-4 md:overflow-visible">
          {APPLICATION_STATUSES.map((status) => {
            const items = filtered.filter((a) => a.status === status);
            return (
              <div
                key={status}
                className="w-[260px] max-w-[82vw] shrink-0 snap-start md:w-auto md:max-w-none p-4 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 space-y-3"
              >
                <div className="flex items-center justify-between pb-2 border-b border-[#E5E9F2] dark:border-white/10">
                  <h3 className={`text-xs font-bold ${STATUS_TEXT_COLOR[status]}`}>{status}</h3>
                  <span className="text-xs font-mono tabular-nums text-[#66758D] dark:text-[#9AA8C0]">
                    {items.length}
                  </span>
                </div>
                {items.length === 0 ? (
                  <p className="text-xs text-[#66758D] dark:text-[#9AA8C0] py-4 text-center">Empty</p>
                ) : (
                  <div className="space-y-2.5">
                    {items.map((app) => (
                      <div
                        key={app.id}
                        className="p-3 rounded-xl bg-[#F6F7FC] dark:bg-[#1B2640] space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-semibold truncate">{app.role_title}</p>
                            <p className="text-[11px] text-[#66758D] dark:text-[#9AA8C0] truncate">
                              {app.company}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => openEditModal(app)}
                            className="text-[#66758D] dark:text-[#9AA8C0] hover:text-[#7865F5] cursor-pointer"
                            aria-label="Edit application"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        {(app.interview_date || app.application_date) && (
                          <p className="text-[11px] font-mono tabular-nums text-[#66758D] dark:text-[#9AA8C0]">
                            {app.interview_date ? `Interview ${app.interview_date}` : `Applied ${app.application_date}`}
                          </p>
                        )}
                        <select
                          value={app.status}
                          onChange={(e) => quickStatusUpdate(app.id, e.target.value as ApplicationStatus)}
                          className="w-full px-2 py-1 rounded-lg text-[11px] bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10"
                        >
                          {APPLICATION_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              Move to {st}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        /* Analytics View */
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-5 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10">
              <p className="text-xs text-[#66758D] dark:text-[#9AA8C0]">Submitted Applications</p>
              <p className="text-3xl font-bold font-mono tabular-nums mt-2">{analyticsData.appliedTotal}</p>
            </div>
            <div className="p-5 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10">
              <p className="text-xs text-[#66758D] dark:text-[#9AA8C0]">Interview Conversion</p>
              <p className="text-3xl font-bold font-mono tabular-nums mt-2 text-[#6653E8] dark:text-[#A78BFA]">
                {analyticsData.interviewRate}%
              </p>
            </div>
            <div className="p-5 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10">
              <p className="text-xs text-[#66758D] dark:text-[#9AA8C0]">Offer Rate</p>
              <p className="text-3xl font-bold font-mono tabular-nums mt-2 text-[#15803D] dark:text-[#46D6A0]">
                {analyticsData.offerRate}%
              </p>
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 space-y-4">
            <h3 className="text-sm font-semibold">Pipeline Breakdown by Status</h3>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analyticsData.counts}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(154,168,192,0.14)" vertical={false} />
                  <XAxis dataKey="status" tick={{ fontSize: 12, fill: '#9AA8C0' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#9AA8C0' }} axisLine={false} tickLine={false} width={30} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#131B2E',
                      border: '1px solid rgba(255,255,255,0.12)',
                      borderRadius: '10px',
                      color: '#F4F6FF',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="count" name="Applications" fill="#7865F5" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <form
            onSubmit={handleSave}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">
                {editingId ? 'Edit Application' : 'Add Job Application'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-[#EEF1F8] dark:hover:bg-[#1B2640] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
                  Company *
                </label>
                <input
                  required
                  value={form.company}
                  onChange={(e) => setForm({ ...form, company: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl text-sm bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
                  Role Title *
                </label>
                <input
                  required
                  value={form.role_title}
                  onChange={(e) => setForm({ ...form, role_title: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl text-sm bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
                  Status
                </label>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as ApplicationStatus })}
                  className="w-full px-3 py-2 rounded-xl text-sm bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
                >
                  {APPLICATION_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
                  Work Mode
                </label>
                <select
                  value={form.work_mode}
                  onChange={(e) => setForm({ ...form, work_mode: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl text-sm bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
                >
                  <option value="Remote">Remote</option>
                  <option value="Hybrid">Hybrid</option>
                  <option value="Onsite">Onsite</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
                  Location
                </label>
                <input
                  value={form.location}
                  onChange={(e) => setForm({ ...form, location: e.target.value })}
                  placeholder="City or Remote"
                  className="w-full px-3 py-2 rounded-xl text-sm bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
                  Salary Range
                </label>
                <input
                  value={form.salary}
                  onChange={(e) => setForm({ ...form, salary: e.target.value })}
                  placeholder="e.g., $110k - $135k"
                  className="w-full px-3 py-2 rounded-xl text-sm bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
                  Application Date
                </label>
                <input
                  type="date"
                  value={form.application_date}
                  onChange={(e) => setForm({ ...form, application_date: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl text-sm bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
                  Interview Date
                </label>
                <input
                  type="date"
                  value={form.interview_date}
                  onChange={(e) => setForm({ ...form, interview_date: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl text-sm bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
                  Follow-up Date
                </label>
                <input
                  type="date"
                  value={form.follow_up_date}
                  onChange={(e) => setForm({ ...form, follow_up_date: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl text-sm bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
                  Job Listing URL
                </label>
                <input
                  type="url"
                  value={form.apply_url}
                  onChange={(e) => setForm({ ...form, apply_url: e.target.value })}
                  placeholder="https://..."
                  className="w-full px-3 py-2 rounded-xl text-sm bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
                  Recruiter / Contact Name
                </label>
                <input
                  value={form.contact_name}
                  onChange={(e) => setForm({ ...form, contact_name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl text-sm bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
                  Contact Email
                </label>
                <input
                  type="email"
                  value={form.contact_email}
                  onChange={(e) => setForm({ ...form, contact_email: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl text-sm bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
                Job Description
              </label>
              <textarea
                rows={3}
                value={form.job_description}
                onChange={(e) => setForm({ ...form, job_description: e.target.value })}
                className="w-full px-3 py-2 rounded-xl text-sm bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
                Notes
              </label>
              <textarea
                rows={2}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Referral details, recruiter notes, compensation expectations..."
                className="w-full px-3 py-2 rounded-xl text-sm bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-medium bg-[#EEF1F8] dark:bg-[#1B2640] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-white cp-btn-primary disabled:opacity-50 cursor-pointer"
              >
                {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Create Application'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
