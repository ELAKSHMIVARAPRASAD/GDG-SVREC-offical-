import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Cloud,
  ExternalLink,
  FileText,
  Kanban,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Table as TableIcon,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';
import {
  auth,
  deleteWorkAllotmentFromFirestore,
  googleSignIn,
  initGoogleAuth,
  listMyWorkAllotmentsFromFirestore,
  syncAllTeamHubToFirestore,
  syncAssigneeProgressToFirestore,
  syncWorkAllotmentToFirestore,
  syncWorkPermissionToFirestore,
  workPermissionKey,
} from '../../lib/firebase';
import {
  DOMAIN_ACCENT,
  DOMAIN_LIST,
  formatShortDate,
  REVIEW_STATUS_TEXT,
  safeExternalHref,
  TASK_PRIORITY_TEXT,
  TASK_STATUS_TEXT,
} from '../../lib/format';
import type {
  AuthUser,
  CalendarItem,
  Domain,
  MeetingSummary,
  ReviewStatus,
  Task,
  TaskPriority,
  TaskStatus,
  WorkPermissionMember,
} from '../../types';

interface TasksViewProps {
  user: AuthUser | null;
  hasAccess?: boolean;
  onOpenAuth: () => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

const STATUS_COLUMNS: TaskStatus[] = ['Pending', 'In Progress', 'In Review', 'Completed'];
const ROLE_FILTERS = ['All', 'Organizer', 'Core Member', 'Associate Team'] as const;

export function TasksView({ user, hasAccess, onOpenAuth, onNotify }: TasksViewProps) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [permissions, setPermissions] = useState<WorkPermissionMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [firestoreOnlySource, setFirestoreOnlySource] = useState(false);

  // Admin sub-navigation
  const [adminTab, setAdminTab] = useState<'work' | 'permissions'>('work');
  const [viewMode, setViewMode] = useState<'table' | 'board'>('board');
  const [domainFilter, setDomainFilter] = useState<Domain | 'All'>('All');
  const [statusFilter, setStatusFilter] = useState<TaskStatus | 'All'>('All');
  const [roleFilter, setRoleFilter] = useState<(typeof ROLE_FILTERS)[number]>('All');

  // Firebase Auth sync state
  const [fbEmail, setFbEmail] = useState<string | null>(auth.currentUser?.email ?? null);
  const [syncingFirebase, setSyncingFirebase] = useState(false);
  const [togglingKey, setTogglingKey] = useState<string | null>(null);

  // Admin-only Allot Work modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newDomain, setNewDomain] = useState<Domain>('Technical');
  const [newAssigneeId, setNewAssigneeId] = useState('');
  const [newPriority, setNewPriority] = useState<TaskPriority>('Medium');
  const [newDeadline, setNewDeadline] = useState('2026-12-18');
  const [saving, setSaving] = useState(false);

  // Member / Admin progress modal
  const [activeTask, setActiveTask] = useState<Task | null>(null);
  const [editStatus, setEditStatus] = useState<TaskStatus>('In Progress');
  const [editProgress, setEditProgress] = useState(50);
  const [editNote, setEditNote] = useState('');
  const [editUrl, setEditUrl] = useState('');

  // Admin review modal
  const [reviewTask, setReviewTask] = useState<Task | null>(null);
  const [reviewFeedback, setReviewFeedback] = useState('');

  const isAdmin = user?.role === 'admin';
  const effectiveAccess = Boolean(isAdmin || hasAccess || user?.workHubAccess);

  useEffect(() => {
    return initGoogleAuth((fbUser) => {
      setFbEmail(fbUser?.email ?? null);
    });
  }, []);

  async function loadData() {
    if (!user || !effectiveAccess) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setFirestoreOnlySource(false);
    try {
      if (isAdmin) {
        const [tasksRes, permRes] = await Promise.all([
          apiRequest<{ tasks: Task[] }>('/api/tasks'),
          apiRequest<{ members: WorkPermissionMember[] }>('/api/work-permissions'),
        ]);
        setTasks(tasksRes.tasks);
        setPermissions(permRes.members);
        const firstPermitted = permRes.members.find((m) => m.workHubAccess);
        if (!newAssigneeId && firstPermitted) {
          setNewAssigneeId(firstPermitted.id);
          setNewDomain(firstPermitted.domain);
        }
      } else {
        try {
          const tasksRes = await apiRequest<{ tasks: Task[] }>('/api/tasks');
          setTasks(tasksRes.tasks);
        } catch (err) {
          if (hasAccess && auth.currentUser && user.email) {
            const fbTasks = await listMyWorkAllotmentsFromFirestore(user.email);
            setTasks(fbTasks);
            setFirestoreOnlySource(true);
          } else {
            throw err;
          }
        }
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load allotted work.', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadData();
  }, [user?.id, user?.role, effectiveAccess, fbEmail]);

  const permittedWorkMembers = useMemo(
    () => permissions.filter((m) => m.workHubAccess),
    [permissions]
  );

  const filteredPermissions = useMemo(() => {
    if (roleFilter === 'All') return permissions;
    return permissions.filter((m) => m.title === roleFilter);
  }, [permissions, roleFilter]);

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (domainFilter !== 'All' && t.domain !== domainFilter) return false;
      if (statusFilter !== 'All' && t.status !== statusFilter) return false;
      return true;
    });
  }, [tasks, domainFilter, statusFilter]);

  const kpis = useMemo(() => {
    const total = tasks.length;
    const completed = tasks.filter((t) => t.status === 'Completed').length;
    const active = tasks.filter((t) => t.status === 'In Progress' || t.status === 'In Review').length;
    const avgProgress =
      total > 0 ? Math.round(tasks.reduce((sum, t) => sum + t.progress, 0) / total) : 0;
    const workCount = permissions.filter((m) => m.workHubAccess && m.role !== 'admin').length;
    const meetingsCount = permissions.filter((m) => m.meetingsAccess && m.role !== 'admin').length;
    return { total, completed, active, avgProgress, workCount, meetingsCount };
  }, [tasks, permissions]);

  function openUpdateProgress(task: Task) {
    if (!isAdmin && task.reviewStatus === 'Approved') {
      onNotify('This work has been approved by Admin and is locked from edits.', 'error');
      return;
    }
    setActiveTask(task);
    setEditStatus(task.status);
    setEditProgress(task.progress);
    setEditNote(task.progressNote);
    setEditUrl(task.submissionUrl);
  }

  async function handleConnectGoogle() {
    try {
      const { user: fbUser } = await googleSignIn();
      setFbEmail(fbUser.email ?? null);
      onNotify(`Connected ${fbUser.email} for live Firebase sync.`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to connect @svrec.ac.in Google account.',
        'error'
      );
    }
  }

  async function handleTogglePermission(
    member: WorkPermissionMember,
    field: 'workHubAccess' | 'meetingsAccess'
  ) {
    if (member.role === 'admin') return;
    const key = `${member.id}:${field}`;
    setTogglingKey(key);
    const nextValue = !member[field];
    try {
      const res = await apiRequest<{ member: WorkPermissionMember; message: string }>(
        `/api/work-permissions/${member.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ [field]: nextValue }),
        }
      );

      setPermissions((prev) =>
        prev.map((m) => (m.id === member.id ? res.member : m))
      );

      if (fbEmail) {
        try {
          await syncWorkPermissionToFirestore(res.member);
          onNotify(`${res.message} Synced to Firebase.`);
        } catch {
          onNotify(`${res.message} (Connect Admin Google account to mirror to Firebase.)`);
        }
      } else {
        onNotify(res.message);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update permission.', 'error');
    } finally {
      setTogglingKey(null);
    }
  }

  async function handleSyncAllToFirebase() {
    if (!fbEmail) {
      await handleConnectGoogle();
      if (!auth.currentUser?.email) return;
    }
    setSyncingFirebase(true);
    try {
      const [meetingsRes, roadmapRes] = await Promise.all([
        apiRequest<{ meetings: MeetingSummary[] }>('/api/meetings'),
        apiRequest<{ items: CalendarItem[] }>('/api/calendar'),
      ]);
      const result = await syncAllTeamHubToFirestore({
        members: permissions,
        tasks,
        meetings: meetingsRes.meetings,
        roadmap: roadmapRes.items,
      });
      onNotify(
        `Synced to Firebase: ${result.permissionsSynced} permissions, ${result.allotmentsSynced} work items, ${result.meetingsSynced} meetings, ${result.roadmapSynced} calendar dates.`
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to sync team hub data to Firebase.',
        'error'
      );
    } finally {
      setSyncingFirebase(false);
    }
  }

  async function handleAllotWork(e: React.FormEvent) {
    e.preventDefault();
    if (!isAdmin) return;
    setSaving(true);
    try {
      const res = await apiRequest<{ task: Task }>('/api/tasks', {
        method: 'POST',
        body: JSON.stringify({
          title: newTitle,
          description: newDesc,
          domain: newDomain,
          assigneeId: newAssigneeId,
          priority: newPriority,
          deadline: newDeadline,
        }),
      });

      if (fbEmail && res.task) {
        const assigneePerm = permissions.find((m) => m.id === res.task.assigneeId);
        try {
          if (assigneePerm) {
            await syncWorkPermissionToFirestore(assigneePerm);
          }
          await syncWorkAllotmentToFirestore(res.task);
        } catch {
          // Non-blocking mirror if Firebase rules/auth not yet aligned
        }
      }

      setCreateOpen(false);
      setNewTitle('');
      setNewDesc('');
      onNotify(`Work allotted to ${res.task.assigneeName ?? 'team member'}.`);
      await loadData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to allot work.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveProgress(e: React.FormEvent) {
    e.preventDefault();
    if (!activeTask) return;
    setSaving(true);
    try {
      if (firestoreOnlySource && !isAdmin) {
        await syncAssigneeProgressToFirestore(activeTask.id, {
          status: editStatus,
          progress: editProgress,
          progressNote: editNote,
          submissionUrl: editUrl,
        });
      } else {
        const res = await apiRequest<{ task: Task }>(`/api/tasks/${activeTask.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            status: editStatus,
            progress: editProgress,
            progressNote: editNote,
            submissionUrl: editUrl,
          }),
        });

        if (fbEmail) {
          try {
            if (isAdmin) {
              await syncWorkAllotmentToFirestore(res.task);
            } else {
              await syncAssigneeProgressToFirestore(activeTask.id, {
                status: res.task.status,
                progress: res.task.progress,
                progressNote: res.task.progressNote,
                submissionUrl: res.task.submissionUrl,
              });
            }
          } catch {
            // Non-blocking Firestore mirror
          }
        }
      }

      setActiveTask(null);
      onNotify('Work progress updated.');
      await loadData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update progress.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleReviewDecision(decision: ReviewStatus) {
    if (!reviewTask || !isAdmin) return;
    setSaving(true);
    try {
      const res = await apiRequest<{ task: Task }>(`/api/tasks/${reviewTask.id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({
          reviewStatus: decision,
          reviewFeedback,
        }),
      });
      if (fbEmail && res.task) {
        try {
          await syncWorkAllotmentToFirestore(res.task);
        } catch {
          // Non-blocking mirror
        }
      }
      setReviewTask(null);
      setReviewFeedback('');
      onNotify(`Deliverable marked as ${decision}.`);
      await loadData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to submit review.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteTask(task: Task) {
    if (!isAdmin) return;
    try {
      await apiRequest(`/api/tasks/${task.id}`, { method: 'DELETE' });
      if (fbEmail) {
        await deleteWorkAllotmentFromFirestore(task.id).catch(() => {});
      }
      onNotify(`Deleted work item "${task.title}".`);
      await loadData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to delete work item.', 'error');
    }
  }

  // Gate for Guests or Unpermitted Members
  if (!user || !effectiveAccess) {
    return (
      <div className="bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-lg p-10 max-w-2xl mx-auto text-center space-y-4">
        <div className="w-11 h-11 rounded-md bg-slate-100 dark:bg-[#1E1E26] flex items-center justify-center mx-auto text-slate-500">
          <Lock className="w-5 h-5" />
        </div>
        <h2 className="font-display text-xl font-bold text-[#141824] dark:text-[#F5F3EB]">
          Work Allotment &amp; Progress — Selected Team Only
        </h2>
        <p className="text-sm text-slate-600 dark:text-[#9CA3AF] leading-relaxed">
          {!user
            ? 'Sign in with a verified Organizer, Core Team, or Associate Team account enabled by the Chapter Admin to view your allotted work and update progress.'
            : 'Your account does not currently have Work Allotment & Progress permission. Only Organizers, Core Team, and Associate Team members selected by the Chapter Admin can access this workspace.'}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          {!user ? (
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-5 py-2.5 rounded-md bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-sm font-medium transition-colors"
            >
              Sign In
            </button>
          ) : (
            !fbEmail &&
            user.title !== 'Community Member' && (
              <button
                type="button"
                onClick={handleConnectGoogle}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] text-sm font-medium text-[#141824] dark:text-[#F5F3EB] hover:border-[#1D5CE5]"
              >
                <Cloud className="w-4 h-4 text-[#1D5CE5]" />
                <span>Sync Firebase Permissions with Google</span>
              </button>
            )
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-bold text-[#141824] dark:text-[#F5F3EB]">
            {isAdmin ? 'Work Allotment & Progress' : 'My Allotted Work & Progress'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-[#9CA3AF]">
            {isAdmin
              ? 'Allot deliverables exclusively to Admin-selected Organizers, Core Team, and Associate Team members, track progress, and manage Firebase feature permissions.'
              : `Assigned deliverables for ${user.name} (${user.title} · ${user.domain}). Update your live completion progress and attach submission links.`}
          </p>
        </div>

        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#0F1624] rounded-md border border-[#DFDCD2] dark:border-[#1E2638]">
              <button
                type="button"
                onClick={() => setAdminTab('work')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                  adminTab === 'work'
                    ? 'bg-white dark:bg-[#1E1E26] text-[#141824] dark:text-[#F5F3EB] shadow-xs'
                    : 'text-slate-600 dark:text-[#9CA3AF]'
                }`}
              >
                <ClipboardList className="w-3.5 h-3.5" />
                <span>Allotted Work</span>
              </button>
              <button
                type="button"
                onClick={() => setAdminTab('permissions')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                  adminTab === 'permissions'
                    ? 'bg-white dark:bg-[#1E1E26] text-[#141824] dark:text-[#F5F3EB] shadow-xs'
                    : 'text-slate-600 dark:text-[#9CA3AF]'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Team Permissions (Firebase)</span>
              </button>
            </div>

            {adminTab === 'work' && (
              <button
                type="button"
                onClick={() => {
                  if (permittedWorkMembers.length === 0) {
                    setAdminTab('permissions');
                    onNotify(
                      'Enable Work & Progress permission for at least one team member first.',
                      'error'
                    );
                    return;
                  }
                  if (!permittedWorkMembers.some((m) => m.id === newAssigneeId)) {
                    setNewAssigneeId(permittedWorkMembers[0].id);
                    setNewDomain(permittedWorkMembers[0].domain);
                  }
                  setCreateOpen(true);
                }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Allot Work</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* KPI Strip */}
      <div
        className={`grid grid-cols-2 ${isAdmin ? 'lg:grid-cols-5' : 'sm:grid-cols-3'} gap-3.5`}
      >
        <div className="bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-lg p-4">
          <div className="text-xs text-slate-500 dark:text-[#9CA3AF]">
            {isAdmin ? 'Total Allotted' : 'My Allotted Work'}
          </div>
          <div className="font-mono tabular-nums text-2xl font-bold text-[#141824] dark:text-[#F5F3EB] mt-1">
            {kpis.total}
          </div>
        </div>
        <div className="bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-lg p-4">
          <div className="text-xs text-slate-500 dark:text-[#9CA3AF]">In Progress / Review</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-[#1D5CE5] mt-1">
            {kpis.active}
          </div>
        </div>
        <div className="bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-lg p-4">
          <div className="text-xs text-slate-500 dark:text-[#9CA3AF]">Completed</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-[#34A853] mt-1">
            {kpis.completed}
          </div>
        </div>
        {isAdmin && (
          <>
            <div className="bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-lg p-4">
              <div className="text-xs text-slate-500 dark:text-[#9CA3AF]">Avg Completion</div>
              <div className="font-mono tabular-nums text-2xl font-bold text-[#141824] dark:text-[#F5F3EB] mt-1">
                {kpis.avgProgress}%
              </div>
            </div>
            <div className="col-span-2 lg:col-span-1 bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-lg p-4">
              <div className="text-xs text-slate-500 dark:text-[#9CA3AF]">Enabled Team</div>
              <div className="font-mono tabular-nums text-xs font-semibold text-[#141824] dark:text-[#F5F3EB] mt-2 space-y-0.5">
                <div>Work: {kpis.workCount}</div>
                <div className="text-slate-500 dark:text-[#9CA3AF]">Meetings: {kpis.meetingsCount}</div>
              </div>
            </div>
          </>
        )}
      </div>

      {/* ADMIN TAB 2: TEAM PERMISSIONS & FIREBASE SYNC */}
      {isAdmin && adminTab === 'permissions' ? (
        <div className="space-y-4">
          {/* Firebase Sync Banner */}
          <div className="bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-lg p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#141824] dark:text-[#F5F3EB]">
                <Cloud className="w-4 h-4 text-[#1D5CE5]" />
                <span>Live Firebase Feature Permissions</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-[#9CA3AF] leading-relaxed max-w-2xl">
                Toggle <span className="font-semibold">Work &amp; Progress</span> or{' '}
                <span className="font-semibold">Meetings</span> per Organizer, Core Member,
                or Associate Team member below—or flip{' '}
                <span className="font-mono">enabled</span> or{' '}
                <span className="font-mono">meetingsEnabled</span> directly in Firestore under{' '}
                <span className="font-mono">workPermissions/&lt;memberKey&gt;</span> and enabled
                members receive those tabs automatically. The Calendar is public for everyone and
                editable only by Admin.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {!fbEmail ? (
                <button
                  type="button"
                  onClick={handleConnectGoogle}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] text-xs font-semibold text-[#141824] dark:text-[#F5F3EB] hover:border-[#1D5CE5]"
                >
                  <Cloud className="w-3.5 h-3.5 text-[#1D5CE5]" />
                  <span>Connect Admin Google</span>
                </button>
              ) : (
                <span className="text-xs font-mono text-[#34A853] px-2.5 py-1.5 rounded bg-[#34A853]/10">
                  {fbEmail}
                </span>
              )}
              <button
                type="button"
                disabled={syncingFirebase}
                onClick={handleSyncAllToFirebase}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#1D5CE5] hover:bg-[#174BB8] disabled:opacity-60 text-white text-xs font-semibold transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingFirebase ? 'animate-spin' : ''}`} />
                <span>{syncingFirebase ? 'Syncing...' : 'Sync All to Firebase'}</span>
              </button>
            </div>
          </div>

          {/* Role Filter */}
          <div className="bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto">
              {ROLE_FILTERS.map((role) => (
                <button
                  key={role}
                  type="button"
                  onClick={() => setRoleFilter(role)}
                  className={`px-3 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                    roleFilter === role
                      ? 'bg-[#141824] dark:bg-[#F5F3EB] text-white dark:text-[#0B101B]'
                      : 'bg-slate-100 dark:bg-[#1E1E26] text-slate-600 dark:text-[#9CA3AF]'
                  }`}
                >
                  {role === 'All' ? `All Eligible Team (${permissions.length})` : role}
                </button>
              ))}
            </div>
            <span className="text-xs text-slate-500 dark:text-[#9CA3AF]">
              Community Members are excluded automatically
            </span>
          </div>

          {/* Permissions Matrix Table */}
          <div className="bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#DFDCD2] dark:border-[#1E2638] text-xs text-slate-500 dark:text-[#9CA3AF]">
                    <th className="py-3.5 px-5 font-medium">Team Member</th>
                    <th className="py-3.5 px-4 font-medium">Role &amp; Domain</th>
                    <th className="py-3.5 px-4 font-medium">Work Progress</th>
                    <th className="py-3.5 px-4 font-medium text-center">Work &amp; Progress</th>
                    <th className="py-3.5 px-5 font-medium text-center">Meetings</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DFDCD2] dark:divide-[#1E2638] text-sm">
                  {filteredPermissions.map((m) => {
                    const isRowAdmin = m.role === 'admin';
                    const docKey = workPermissionKey(m.email);
                    return (
                      <tr
                        key={m.id}
                        className="hover:bg-slate-50 dark:hover:bg-[#181820] transition-colors"
                      >
                        <td className="py-3.5 px-5">
                          <div className="font-medium text-[#141824] dark:text-[#F5F3EB]">
                            {m.name}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-[#9CA3AF] font-mono">
                            {m.email}
                          </div>
                          <div className="text-[11px] text-slate-400 dark:text-slate-500 font-mono mt-0.5">
                            doc: workPermissions/{docKey}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="text-xs font-semibold text-[#141824] dark:text-[#F5F3EB]">
                            {isRowAdmin ? 'Chapter Admin' : m.title}
                          </div>
                          <div className={`text-xs ${DOMAIN_ACCENT[m.domain]}`}>{m.domain}</div>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="text-xs font-mono tabular-nums text-[#141824] dark:text-[#F5F3EB]">
                            {m.tasksCompleted}/{m.tasksAssigned} done ({m.avgProgress}%)
                          </div>
                          <div className="w-24 h-1.5 bg-slate-100 dark:bg-[#1E1E26] rounded-full overflow-hidden mt-1">
                            <div
                              className="h-full bg-[#1D5CE5]"
                              style={{ width: `${m.avgProgress}%` }}
                            />
                          </div>
                        </td>

                        {/* Work & Progress Toggle */}
                        <td className="py-3.5 px-4 text-center whitespace-nowrap">
                          {isRowAdmin ? (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#34A853]">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Always On
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={togglingKey === `${m.id}:workHubAccess`}
                              onClick={() => handleTogglePermission(m, 'workHubAccess')}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold border transition-colors ${
                                m.workHubAccess
                                  ? 'bg-[#34A853]/10 border-[#34A853]/40 text-[#34A853]'
                                  : 'bg-slate-50 dark:bg-[#0B101B] border-[#DFDCD2] dark:border-[#1E2638] text-slate-500 dark:text-[#9CA3AF] hover:border-[#1D5CE5]'
                              }`}
                            >
                              <ClipboardList className="w-3.5 h-3.5" />
                              <span>{m.workHubAccess ? 'Enabled' : 'Disabled'}</span>
                            </button>
                          )}
                        </td>

                        {/* Meetings Toggle */}
                        <td className="py-3.5 px-5 text-center whitespace-nowrap">
                          {isRowAdmin ? (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#34A853]">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Always On
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={togglingKey === `${m.id}:meetingsAccess`}
                              onClick={() => handleTogglePermission(m, 'meetingsAccess')}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold border transition-colors ${
                                m.meetingsAccess
                                  ? 'bg-[#1D5CE5]/10 border-[#1D5CE5]/40 text-[#1D5CE5]'
                                  : 'bg-slate-50 dark:bg-[#0B101B] border-[#DFDCD2] dark:border-[#1E2638] text-slate-500 dark:text-[#9CA3AF] hover:border-[#1D5CE5]'
                              }`}
                            >
                              <FileText className="w-3.5 h-3.5" />
                              <span>{m.meetingsAccess ? 'Enabled' : 'Disabled'}</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        /* WORK ALLOTMENTS & PROGRESS VIEW */
        <>
          {/* Filters + Board/Table Toggle */}
          <div className="bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto">
              {(['All', ...STATUS_COLUMNS] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    statusFilter === st
                      ? 'bg-[#141824] dark:bg-[#F5F3EB] text-white dark:text-[#0B101B]'
                      : 'bg-slate-100 dark:bg-[#1E1E26] text-slate-600 dark:text-[#9CA3AF] hover:text-[#141824] dark:hover:text-[#F5F3EB]'
                  }`}
                >
                  {st === 'All' ? `All (${tasks.length})` : st}
                </button>
              ))}
            </div>

            {isAdmin && (
              <div className="flex items-center gap-2">
                <select
                  value={domainFilter}
                  onChange={(e) => setDomainFilter(e.target.value as Domain | 'All')}
                  aria-label="Filter work by domain"
                  className="px-3 py-1.5 text-xs rounded bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                >
                  <option value="All">All Domains</option>
                  {DOMAIN_LIST.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>

                <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#0B101B] rounded border border-[#DFDCD2] dark:border-[#1E2638]">
                  <button
                    type="button"
                    onClick={() => setViewMode('board')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium ${
                      viewMode === 'board'
                        ? 'bg-white dark:bg-[#1E1E26] text-[#141824] dark:text-[#F5F3EB]'
                        : 'text-slate-500 dark:text-[#9CA3AF]'
                    }`}
                  >
                    <Kanban className="w-3.5 h-3.5" />
                    <span>Board</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('table')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium ${
                      viewMode === 'table'
                        ? 'bg-white dark:bg-[#1E1E26] text-[#141824] dark:text-[#F5F3EB]'
                        : 'text-slate-500 dark:text-[#9CA3AF]'
                    }`}
                  >
                    <TableIcon className="w-3.5 h-3.5" />
                    <span>Table</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 animate-pulse">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-44 rounded-lg bg-slate-200 dark:bg-[#1E1E26]" />
              ))}
            </div>
          ) : filteredTasks.length === 0 ? (
            <div className="bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-lg p-12 text-center space-y-2">
              <p className="text-sm font-semibold text-[#141824] dark:text-[#F5F3EB]">
                No allotted work matches this filter
              </p>
              <p className="text-xs text-slate-500 dark:text-[#9CA3AF]">
                {isAdmin
                  ? 'Allot a new deliverable to a permitted team member or adjust the active filter.'
                  : 'Work allotted to you by the Chapter Admin will appear here.'}
              </p>
            </div>
          ) : !isAdmin ? (
            /* PERMITTED TEAM MEMBER PROGRESS WORKSPACE */
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {filteredTasks.map((task) => {
                const subHref = safeExternalHref(task.submissionUrl);
                const isApprovedLocked = task.reviewStatus === 'Approved';
                return (
                  <article
                    key={task.id}
                    className="bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-lg p-6 flex flex-col justify-between gap-5"
                  >
                    <div className="space-y-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2">
                          <span className={`font-semibold ${DOMAIN_ACCENT[task.domain]}`}>
                            {task.domain}
                          </span>
                          <span className="text-slate-300 dark:text-slate-700">·</span>
                          <span className={`font-medium ${TASK_PRIORITY_TEXT[task.priority]}`}>
                            {task.priority} Priority
                          </span>
                          <span className="text-slate-300 dark:text-slate-700">·</span>
                          <span className={`font-medium ${TASK_STATUS_TEXT[task.status]}`}>
                            {task.status}
                          </span>
                        </div>
                        <span className="font-mono tabular-nums text-slate-500 dark:text-[#9CA3AF]">
                          Due {formatShortDate(task.deadline)}
                        </span>
                      </div>

                      <h3 className="font-display text-lg font-semibold text-[#141824] dark:text-[#F5F3EB] leading-snug">
                        {task.title}
                      </h3>

                      <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                        {task.description}
                      </p>

                      {/* Progress Bar */}
                      <div className="space-y-1.5 pt-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-500 dark:text-[#9CA3AF]">My Progress</span>
                          <span className="font-mono tabular-nums font-semibold text-[#141824] dark:text-[#F5F3EB]">
                            {task.progress}%
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-slate-100 dark:bg-[#1E1E26] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#1D5CE5] rounded-full transition-all"
                            style={{ width: `${task.progress}%` }}
                          />
                        </div>
                      </div>

                      {task.progressNote && (
                        <div className="text-xs text-slate-600 dark:text-[#9CA3AF] pt-1">
                          <span className="font-semibold text-[#141824] dark:text-[#F5F3EB]">
                            Latest Update:{' '}
                          </span>
                          {task.progressNote}
                        </div>
                      )}

                      {task.reviewFeedback && (
                        <div className="p-3 rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-xs space-y-1">
                          <div className={`font-semibold ${REVIEW_STATUS_TEXT[task.reviewStatus]}`}>
                            Admin Review: {task.reviewStatus}
                          </div>
                          <p className="text-slate-600 dark:text-slate-300">{task.reviewFeedback}</p>
                        </div>
                      )}
                    </div>

                    <div className="pt-4 border-t border-[#DFDCD2] dark:border-[#1E2638] flex flex-wrap items-center justify-between gap-3">
                      <div className="text-xs">
                        {subHref ? (
                          <a
                            href={subHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#1D5CE5] hover:underline"
                          >
                            <span>View Submission Link</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : (
                          <span className="text-slate-400">No link attached yet</span>
                        )}
                      </div>

                      {isApprovedLocked ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#34A853]/10 text-[#34A853] text-xs font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Approved &amp; Locked</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openUpdateProgress(task)}
                          className="px-4 py-2 rounded-md bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-xs font-semibold transition-colors whitespace-nowrap"
                        >
                          Update Progress &amp; Submit
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : viewMode === 'table' ? (
            /* ADMIN TABLE VIEW */
            <div className="bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#DFDCD2] dark:border-[#1E2638] text-xs text-slate-500 dark:text-[#9CA3AF]">
                      <th className="py-3.5 px-5 font-medium">Deliverable</th>
                      <th className="py-3.5 px-4 font-medium">Allotted To</th>
                      <th className="py-3.5 px-4 font-medium">Status</th>
                      <th className="py-3.5 px-4 font-medium text-right">Progress</th>
                      <th className="py-3.5 px-4 font-medium">Review</th>
                      <th className="py-3.5 px-4 font-medium text-right">Deadline</th>
                      <th className="py-3.5 px-5 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DFDCD2] dark:divide-[#1E2638] text-sm">
                    {filteredTasks.map((task) => {
                      const subHref = safeExternalHref(task.submissionUrl);
                      return (
                        <tr
                          key={task.id}
                          className="hover:bg-slate-50 dark:hover:bg-[#181820] transition-colors"
                        >
                          <td className="py-3.5 px-5 max-w-xs">
                            <div className="font-medium text-[#141824] dark:text-[#F5F3EB] truncate">
                              {task.title}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-[#9CA3AF] flex items-center gap-2 mt-0.5">
                              <span className={DOMAIN_ACCENT[task.domain]}>{task.domain}</span>
                              <span>·</span>
                              <span className={TASK_PRIORITY_TEXT[task.priority]}>
                                {task.priority}
                              </span>
                              {subHref && (
                                <>
                                  <span>·</span>
                                  <a
                                    href={subHref}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-[#1D5CE5] hover:underline inline-flex items-center gap-0.5"
                                  >
                                    Link <ExternalLink className="w-2.5 h-2.5" />
                                  </a>
                                </>
                              )}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <div className="text-xs font-medium text-[#141824] dark:text-[#F5F3EB]">
                              {task.assigneeName}
                            </div>
                            {task.assigneeTitle && (
                              <div className="text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                                {task.assigneeTitle}
                              </div>
                            )}
                          </td>
                          <td
                            className={`py-3.5 px-4 text-xs font-medium whitespace-nowrap ${TASK_STATUS_TEXT[task.status]}`}
                          >
                            {task.status}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-[#141824] dark:text-[#F5F3EB]">
                            {task.progress}%
                          </td>
                          <td
                            className={`py-3.5 px-4 text-xs font-medium whitespace-nowrap ${REVIEW_STATUS_TEXT[task.reviewStatus]}`}
                          >
                            {task.reviewStatus}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-slate-500 dark:text-[#9CA3AF] whitespace-nowrap">
                            {formatShortDate(task.deadline)}
                          </td>
                          <td className="py-3.5 px-5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setReviewTask(task);
                                  setReviewFeedback(task.reviewFeedback);
                                }}
                                className="text-xs font-medium text-[#1D5CE5] hover:underline"
                              >
                                Review
                              </button>
                              <button
                                type="button"
                                onClick={() => openUpdateProgress(task)}
                                className="text-xs text-slate-500 hover:text-[#141824] dark:hover:text-[#F5F3EB]"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteTask(task)}
                                className="p-1 text-slate-400 hover:text-[#EA4335]"
                                aria-label={`Delete ${task.title}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            /* ADMIN KANBAN BOARD VIEW */
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
              {STATUS_COLUMNS.map((col) => {
                const colTasks = filteredTasks.filter((t) => t.status === col);
                return (
                  <div
                    key={col}
                    className="bg-slate-100/70 dark:bg-[#0F1624]/80 border border-[#DFDCD2] dark:border-[#1E2638] rounded-lg p-3.5 space-y-3"
                  >
                    <div className="flex items-center justify-between px-1">
                      <span className={`text-xs font-semibold ${TASK_STATUS_TEXT[col]}`}>
                        {col}
                      </span>
                      <span className="font-mono tabular-nums text-xs text-slate-500 dark:text-[#9CA3AF]">
                        {colTasks.length}
                      </span>
                    </div>

                    <div className="space-y-3">
                      {colTasks.length === 0 ? (
                        <div className="py-6 text-center text-xs text-slate-400">No items</div>
                      ) : (
                        colTasks.map((task) => {
                          const subHref = safeExternalHref(task.submissionUrl);
                          return (
                            <div
                              key={task.id}
                              className="bg-white dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] rounded-md p-4 space-y-3"
                            >
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className={`font-semibold ${DOMAIN_ACCENT[task.domain]}`}>
                                  {task.domain} · {task.priority}
                                </span>
                                <span className="font-mono tabular-nums text-slate-500 dark:text-[#9CA3AF]">
                                  {formatShortDate(task.deadline)}
                                </span>
                              </div>

                              <h4 className="font-display text-sm font-semibold text-[#141824] dark:text-[#F5F3EB] leading-snug">
                                {task.title}
                              </h4>

                              <div className="text-xs text-slate-500 dark:text-[#9CA3AF]">
                                {task.assigneeName}
                                {task.assigneeTitle ? ` · ${task.assigneeTitle}` : ''}
                              </div>

                              <div className="space-y-1">
                                <div className="flex items-center justify-between text-[11px]">
                                  <span className={REVIEW_STATUS_TEXT[task.reviewStatus]}>
                                    {task.reviewStatus}
                                  </span>
                                  <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                    {task.progress}%
                                  </span>
                                </div>
                                <div className="w-full h-1 bg-slate-100 dark:bg-[#1E1E26] rounded-full overflow-hidden">
                                  <div
                                    className="h-full bg-[#1D5CE5] rounded-full"
                                    style={{ width: `${task.progress}%` }}
                                  />
                                </div>
                              </div>

                              {subHref && (
                                <a
                                  href={subHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] text-[#1D5CE5] hover:underline"
                                >
                                  <span>Submission Link</span>
                                  <ExternalLink className="w-2.5 h-2.5" />
                                </a>
                              )}

                              <div className="pt-2.5 border-t border-[#DFDCD2] dark:border-[#1E2638] flex items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReviewTask(task);
                                    setReviewFeedback(task.reviewFeedback);
                                  }}
                                  className="text-xs font-medium text-[#1D5CE5] hover:underline"
                                >
                                  Review
                                </button>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => openUpdateProgress(task)}
                                    className="text-xs text-slate-500 hover:text-[#141824] dark:hover:text-[#F5F3EB]"
                                  >
                                    Update
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteTask(task)}
                                    className="text-slate-400 hover:text-[#EA4335]"
                                    aria-label={`Delete ${task.title}`}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* ADMIN-ONLY ALLOT WORK MODAL */}
      {createOpen && isAdmin && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-lg shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#DFDCD2] dark:border-[#1E2638]">
              <h2 className="font-display text-base font-semibold text-[#141824] dark:text-[#F5F3EB]">
                Allot Work to Selected Team Member
              </h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1.5 rounded-md text-slate-400 hover:text-[#141824] dark:hover:text-[#F5F3EB]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAllotWork} className="p-6 overflow-y-auto space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Work Title
                </label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Build Campus Event Registration Landing Page"
                  className="w-full px-3.5 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Description &amp; Deliverables
                </label>
                <textarea
                  rows={3}
                  required
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Allot To (Permitted Team)
                  </label>
                  <select
                    required
                    value={newAssigneeId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setNewAssigneeId(id);
                      const chosen = permittedWorkMembers.find((m) => m.id === id);
                      if (chosen) setNewDomain(chosen.domain);
                    }}
                    className="w-full px-3 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                  >
                    {permittedWorkMembers.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.title})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Domain
                  </label>
                  <select
                    value={newDomain}
                    onChange={(e) => setNewDomain(e.target.value as Domain)}
                    className="w-full px-3 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                  >
                    {DOMAIN_LIST.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Priority
                  </label>
                  <select
                    value={newPriority}
                    onChange={(e) => setNewPriority(e.target.value as TaskPriority)}
                    className="w-full px-3 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                  >
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Target Date / Deadline
                  </label>
                  <input
                    type="date"
                    required
                    value={newDeadline}
                    onChange={(e) => setNewDeadline(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 rounded-md text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1E1E26]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-md bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-xs font-semibold"
                >
                  {saving ? 'Allotting...' : 'Allot Work'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* UPDATE PROGRESS MODAL */}
      {activeTask && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-lg shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#DFDCD2] dark:border-[#1E2638]">
              <div className="min-w-0 pr-3">
                <h2 className="font-display text-base font-semibold text-[#141824] dark:text-[#F5F3EB] truncate">
                  Update Work Progress
                </h2>
                <p className="text-xs text-slate-500 dark:text-[#9CA3AF] truncate">
                  {activeTask.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTask(null)}
                className="p-1.5 rounded-md text-slate-400 hover:text-[#141824] dark:hover:text-[#F5F3EB]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveProgress} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Workflow Status
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {STATUS_COLUMNS.map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => {
                        setEditStatus(st);
                        if (st === 'Pending') setEditProgress(0);
                        if (st === 'In Progress' && editProgress === 0) setEditProgress(45);
                        if (st === 'In Review' && editProgress < 80) setEditProgress(90);
                        if (st === 'Completed') setEditProgress(100);
                      }}
                      className={`py-2 px-2.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap ${
                        editStatus === st
                          ? 'border-[#1D5CE5] bg-[#1D5CE5]/10 text-[#1D5CE5]'
                          : 'border-[#DFDCD2] dark:border-[#1E2638] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <label className="font-medium text-slate-700 dark:text-slate-300">
                    Completion Percentage
                  </label>
                  <span className="font-mono tabular-nums font-semibold text-[#141824] dark:text-[#F5F3EB]">
                    {editProgress}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={editProgress}
                  onChange={(e) => setEditProgress(Number(e.target.value))}
                  className="w-full accent-[#1D5CE5]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Submission Link (GitHub / Google Drive / Figma)
                </label>
                <input
                  type="url"
                  value={editUrl}
                  onChange={(e) => setEditUrl(e.target.value)}
                  placeholder="https://github.com/gdg-svrec/..."
                  className="w-full px-3.5 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Progress Notes / Blockers
                </label>
                <textarea
                  rows={3}
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  placeholder="Summarize what you completed or any blockers..."
                  className="w-full px-3.5 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveTask(null)}
                  className="px-4 py-2 rounded-md text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1E1E26]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-md bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-xs font-semibold"
                >
                  {saving ? 'Saving...' : 'Save Progress'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADMIN REVIEW MODAL */}
      {reviewTask && isAdmin && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-lg shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#DFDCD2] dark:border-[#1E2638]">
              <h2 className="font-display text-base font-semibold text-[#141824] dark:text-[#F5F3EB]">
                Review Deliverable
              </h2>
              <button
                type="button"
                onClick={() => setReviewTask(null)}
                className="p-1.5 rounded-md text-slate-400 hover:text-[#141824] dark:hover:text-[#F5F3EB]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="space-y-1">
                <div className="text-sm font-semibold text-[#141824] dark:text-[#F5F3EB]">
                  {reviewTask.title}
                </div>
                <div className="text-xs text-slate-500 dark:text-[#9CA3AF]">
                  Allotted to {reviewTask.assigneeName} · Progress {reviewTask.progress}%
                </div>
              </div>

              {reviewTask.progressNote && (
                <div className="p-3.5 rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-xs text-slate-700 dark:text-slate-300">
                  <div className="font-semibold text-[#141824] dark:text-[#F5F3EB] mb-1">
                    Member Update Notes
                  </div>
                  {reviewTask.progressNote}
                </div>
              )}

              {safeExternalHref(reviewTask.submissionUrl) && (
                <a
                  href={safeExternalHref(reviewTask.submissionUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1D5CE5] hover:underline"
                >
                  <span>Inspect Submitted Link</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Admin Review Feedback
                </label>
                <textarea
                  rows={3}
                  value={reviewFeedback}
                  onChange={(e) => setReviewFeedback(e.target.value)}
                  placeholder="Provide approval notes or requested revisions..."
                  className="w-full px-3.5 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleReviewDecision('Needs Revision')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md border border-[#EA4335]/40 text-[#EA4335] hover:bg-[#EA4335]/10 text-xs font-medium transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Needs Revision</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleReviewDecision('Approved')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#34A853] hover:bg-[#2B8A44] text-white text-xs font-semibold transition-colors"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Approve &amp; Lock</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
