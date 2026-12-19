import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Calendar,
  CalendarCheck2,
  Check,
  ClipboardList,
  CloudUpload,
  Database,
  Download,
  ExternalLink,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  Megaphone,
  Pencil,
  Plus,
  RefreshCw,
  Rocket,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlock,
  UserCog,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { apiRequest, downloadAdminCsv } from '../../lib/api';
import { auth, exportAllAppDataToFirestore, googleSignIn, initGoogleAuth } from '../../lib/firebase';
import {
  DOMAIN_ACCENT,
  DOMAIN_BAR_BG,
  formatRelativeTime,
  formatShortDate,
} from '../../lib/format';
import type {
  AdminAnalytics,
  AdminEventRegistration,
  AdminEventSummary,
  AdminOverviewResponse,
  AdminRegisteredAccount,
  AdminWorkSubmission,
  Announcement,
  AuditLogEntry,
  AuthUser,
  CalendarItem,
  CampusEvent,
  EventRsvpApprovalStatus,
  GalleryItem,
  LaunchState,
  MeetingSummary,
  Member,
  MemberTitle,
  ResourceItem,
  Task,
  WorkPermissionMember,
} from '../../types';
import {
  AdminAccountModal,
  AdminAnnouncementModal,
  AdminConfirmModal,
  AdminEventModal,
  AdminPasswordResetModal,
  AdminRsvpEditModal,
  AdminTaskEditModal,
} from '../AdminEditModals';
import { AdminMailAutomationSection } from '../AdminMailAutomationSection';
import { FirebaseImportSection } from '../FirebaseImportSection';
import { WorkspaceHubSection } from '../WorkspaceHubSection';

interface AdminPanelViewProps {
  user: AuthUser | null;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

type AdminTab = 'accounts' | 'events' | 'manage' | 'works' | 'mail' | 'activity' | 'workspace' | 'firebase' | 'launch';

const ROLE_TITLES: MemberTitle[] = [
  'Organizer',
  'Core Member',
  'Associate Team',
  'Community Member',
];

function isSafeHttpUrl(url: string): boolean {
  return /^https?:\/\//i.test(url.trim());
}

export function AdminPanelView({ user, onNotify }: AdminPanelViewProps) {
  const [analytics, setAnalytics] = useState<AdminAnalytics | null>(null);
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState<string | null>(null);
  const [syncingFirestore, setSyncingFirestore] = useState(false);
  const [autoSyncFirestore, setAutoSyncFirestore] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('gdg_auto_sync_firestore');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [busyId, setBusyId] = useState<string | null>(null);
  const [activeTab, setActiveTabState] = useState<AdminTab>(() => {
    try {
      const saved = window.sessionStorage.getItem('gdg_svrec_admin_tab') as AdminTab | null;
      if (
        saved &&
        ['accounts', 'rsvps', 'work', 'manage', 'activity', 'mail', 'workspace', 'firebase', 'launch'].includes(
          saved
        )
      ) {
        return saved;
      }
    } catch {
      // ignore
    }
    return 'accounts';
  });

  function setActiveTab(tab: AdminTab) {
    setActiveTabState(tab);
    try {
      window.sessionStorage.setItem('gdg_svrec_admin_tab', tab);
    } catch {
      // ignore
    }
  }

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [eventFilter, setEventFilter] = useState<string>('ALL');
  const [activityCategory, setActivityCategory] = useState<string>('ALL');
  const [activityScope, setActivityScope] = useState<'logins' | 'admin' | 'all'>('logins');

  // Active modals
  const [accountModal, setAccountModal] = useState<{
    open: boolean;
    account: AdminRegisteredAccount | null;
  }>({ open: false, account: null });
  const [passwordModalAccount, setPasswordModalAccount] = useState<AdminRegisteredAccount | null>(
    null
  );
  const [rsvpModal, setRsvpModal] = useState<AdminEventRegistration | null>(null);
  const [eventModal, setEventModal] = useState<{
    open: boolean;
    event: AdminEventSummary | null;
  }>({ open: false, event: null });
  const [announcementModal, setAnnouncementModal] = useState<{
    open: boolean;
    announcement: Announcement | null;
  }>({ open: false, announcement: null });
  const [taskModal, setTaskModal] = useState<AdminWorkSubmission | null>(null);
  const [confirmState, setConfirmState] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    danger?: boolean;
    run: () => Promise<void>;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  // Website Launch Panel state
  const [launchState, setLaunchState] = useState<LaunchState | null>(null);
  const [launchTitle, setLaunchTitle] = useState('GDG ON CAMPUS-SVREC Official Launch');
  const [launchSubtitle, setLaunchSubtitle] = useState('Welcome to the SVREC Developer Community');
  const [launchSeconds, setLaunchSeconds] = useState(30);
  const [launchTargetAt, setLaunchTargetAt] = useState('');
  const [launchBusy, setLaunchBusy] = useState(false);
  const [launchModalOpen, setLaunchModalOpen] = useState(false);

  useEffect(() => {
    apiRequest<{ launchState: LaunchState }>('/api/launch')
      .then((res) => {
        setLaunchState(res.launchState);
        if (res.launchState?.title) setLaunchTitle(res.launchState.title);
        if (res.launchState?.subtitle) setLaunchSubtitle(res.launchState.subtitle);
      })
      .catch(() => undefined);
  }, []);

  async function handleLaunchAction(action: 'start' | 'launch_now' | 'reset', overrideSeconds?: number) {
    setLaunchBusy(true);
    try {
      const res = await apiRequest<{ launchState: LaunchState }>('/api/admin/launch', {
        method: 'POST',
        body: JSON.stringify({
          action,
          targetAt: action === 'start' && !overrideSeconds && launchTargetAt ? new Date(launchTargetAt).toISOString() : undefined,
          durationSeconds: action === 'start' && (overrideSeconds || !launchTargetAt) ? (overrideSeconds ?? launchSeconds) : undefined,
          title: launchTitle.trim() || 'GDG ON CAMPUS-SVREC Official Launch',
          subtitle: launchSubtitle.trim() || 'Welcome to the SVREC Developer Community',
        }),
      });
      setLaunchState(res.launchState);
      window.dispatchEvent(new CustomEvent('gdg:launch-updated', { detail: res.launchState }));
      if (action === 'start') {
        setLaunchModalOpen(false);
        window.dispatchEvent(new CustomEvent('gdg:preview-visitor-gate'));
      }
      onNotify(
        action === 'start'
          ? `Launch countdown started (${overrideSeconds ?? launchSeconds}s) across the entire website!`
          : action === 'launch_now'
            ? 'Website launched! Fireworks & paper blast triggered across all screens.'
            : 'Launch timer reset.'
      );
      await loadAdminData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update launch timer.', 'error');
    } finally {
      setLaunchBusy(false);
    }
  }

  const isAdmin = user?.role === 'admin';

  async function syncAllToFirestoreNow(silent = false) {
    if (syncingFirestore) return;
    setSyncingFirestore(true);
    try {
      if (!auth.currentUser?.emailVerified) {
        if (silent) return;
        await googleSignIn('lvprasaderva@gmail.com');
      }
      const exported = await apiRequest<{
        members: (WorkPermissionMember & Member)[];
        events: CampusEvent[];
        tasks: Task[];
        meetings: MeetingSummary[];
        calendar: CalendarItem[];
        announcements?: Announcement[];
        gallery?: GalleryItem[];
        resources?: ResourceItem[];
      }>('/api/admin/database/export');
      const res = await exportAllAppDataToFirestore(exported);
      if (!silent) {
        onNotify(
          `Exported all data to Firestore: ${res.profilesSynced} profiles, ${res.eventsSynced} events, ${res.allotmentsSynced} tasks, ${res.meetingsSynced} meetings, ${res.roadmapSynced} calendar, ${res.announcementsSynced} notices, ${res.gallerySynced} gallery.`
        );
      }
    } catch (err) {
      if (!silent) {
        onNotify(
          err instanceof Error ? err.message : 'Unable to export all data to Firestore.',
          'error'
        );
      }
    } finally {
      setSyncingFirestore(false);
    }
  }

  function toggleAutoSyncFirestore() {
    const next = !autoSyncFirestore;
    setAutoSyncFirestore(next);
    try {
      window.localStorage.setItem('gdg_auto_sync_firestore', String(next));
    } catch {
      // ignore storage errors
    }
    onNotify(
      next
        ? 'Auto-Sync to Firestore enabled — changes will sync automatically when Firebase is connected.'
        : 'Auto-Sync to Firestore paused.'
    );
    if (next && auth.currentUser?.emailVerified) {
      void syncAllToFirestoreNow(true);
    }
  }

  async function loadAdminData() {
    if (!isAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [analyticsRes, overviewRes] = await Promise.all([
        apiRequest<AdminAnalytics>('/api/admin/analytics'),
        apiRequest<AdminOverviewResponse>('/api/admin/overview'),
      ]);
      setAnalytics(analyticsRes);
      setOverview(overviewRes);
      if (autoSyncFirestore && auth.currentUser?.emailVerified) {
        void syncAllToFirestoreNow(true);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load admin control data.', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAdminData();
  }, [user?.id, user?.role]);

  useEffect(() => {
    if (!isAdmin) return;
    return initGoogleAuth((fbUser) => {
      if (fbUser?.emailVerified && autoSyncFirestore) {
        void syncAllToFirestoreNow(true);
      }
    });
  }, [isAdmin, autoSyncFirestore]);

  async function handleExport(type: 'members' | 'tasks' | 'attendance' | 'full-json') {
    setExporting(type);
    try {
      await downloadAdminCsv(type);
      const label =
        type === 'members'
          ? 'Registered Users CSV report.'
          : type === 'tasks'
            ? 'Works & Tasks CSV report.'
            : type === 'full-json'
              ? 'Full Sanitized Admin Backup JSON.'
              : 'Event Registrations CSV report.';
      onNotify(`Downloaded ${label}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Export failed.', 'error');
    } finally {
      setExporting(null);
    }
  }

  async function handleRoleUpdate(accountId: string, name: string, nextTitle: MemberTitle) {
    setBusyId(accountId);
    try {
      await apiRequest(`/api/members/${accountId}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ title: nextTitle }),
      });
      onNotify(`Updated ${name}'s role to ${nextTitle}.`);
      await loadAdminData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update member role.', 'error');
    } finally {
      setBusyId(null);
    }
  }

  async function handleRevokeSessions(acc: AdminRegisteredAccount) {
    setBusyId(acc.id);
    try {
      const res = await apiRequest<{ revokedCount: number }>(
        `/api/admin/members/${acc.id}/revoke-sessions`,
        { method: 'POST' }
      );
      onNotify(`Revoked ${res.revokedCount} active session(s) for ${acc.name}.`);
      await loadAdminData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to revoke sessions.', 'error');
    } finally {
      setBusyId(null);
    }
  }

  function handleClearRsvpsHistory() {
    const isFiltered = eventFilter && eventFilter !== 'ALL';
    const targetName = isFiltered
      ? overview?.eventsSummary.find((e) => e.id === eventFilter)?.title || 'selected event'
      : 'ALL events';
    setConfirmState({
      title: 'Clear Event Registrations?',
      description: `This will permanently delete registration history for ${targetName} (member accounts and events stay intact).`,
      confirmLabel: 'Clear Registrations',
      danger: true,
      run: async () => {
        const q = isFiltered ? `?eventId=${encodeURIComponent(eventFilter)}` : '';
        const res = await apiRequest<{ cleared: number }>(`/api/admin/history/rsvps${q}`, {
          method: 'DELETE',
        });
        onNotify(`Cleared ${res.cleared} event registration(s).`);
        await loadAdminData();
      },
    });
  }

  function handleClearLoginHistory() {
    setConfirmState({
      title: 'Clear Login History?',
      description: 'This will remove all recorded login & failed sign-in history entries.',
      confirmLabel: 'Clear Login History',
      danger: true,
      run: async () => {
        const res = await apiRequest<{ cleared: number }>('/api/admin/history/logins', {
          method: 'DELETE',
        });
        onNotify(`Cleared ${res.cleared} login history record(s).`);
        await loadAdminData();
      },
    });
  }

  function handleClearAuditHistory() {
    setConfirmState({
      title: 'Clear Audit Activity Log?',
      description: 'This will clear all recorded admin and system activity logs.',
      confirmLabel: 'Clear Audit Log',
      danger: true,
      run: async () => {
        const res = await apiRequest<{ cleared: number }>('/api/admin/history/audit', {
          method: 'DELETE',
        });
        onNotify(`Cleared ${res.cleared} audit log record(s).`);
        await loadAdminData();
      },
    });
  }

  function handleClearAllHistory() {
    setConfirmState({
      title: 'Clear All Old History?',
      description:
        'This will permanently clear Login History, Audit Logs, Email History, and all Event Registration records while keeping member accounts, events, and gallery photos intact.',
      confirmLabel: 'Clear Everything',
      danger: true,
      run: async () => {
        await apiRequest('/api/admin/history/all', { method: 'DELETE' });
        onNotify('Cleared all login, event registration, mail, and audit history.');
        await loadAdminData();
      },
    });
  }

  async function handleUnlockAllLogins() {
    setBusyId('unlock-all');
    try {
      const res = await apiRequest<{ cleared: number }>('/api/admin/unlock-login', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      onNotify(`Cleared ${res.cleared} temporary login lockout(s).`);
      await loadAdminData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to clear lockouts.', 'error');
    } finally {
      setBusyId(null);
    }
  }

  async function handleEventRsvpDecision(
    eventId: string,
    rsvpId: string,
    attendeeName: string,
    status: 'approved' | 'declined'
  ) {
    setBusyId(rsvpId);
    try {
      await apiRequest(`/api/events/${eventId}/rsvps/${rsvpId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      onNotify(
        status === 'approved'
          ? `Approved event sign-up for ${attendeeName}.`
          : `Declined event sign-up for ${attendeeName}.`
      );
      await loadAdminData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update sign-up status.', 'error');
    } finally {
      setBusyId(null);
    }
  }

  async function handleSetEventRegistrationClosed(
    evt: AdminEventSummary,
    targetClosed: boolean
  ) {
    if (Boolean(evt.registrationClosed) === targetClosed) return;
    setBusyId(evt.id);
    try {
      const res = await apiRequest<{ ok: boolean; id: string; registrationClosed: boolean }>(
        `/api/events/${evt.id}/registration`,
        {
          method: 'PATCH',
          body: JSON.stringify({ closed: targetClosed }),
        }
      );
      const finalClosed =
        typeof res?.registrationClosed === 'boolean' ? res.registrationClosed : targetClosed;
      onNotify(
        finalClosed
          ? `Closed registrations for '${evt.title}'.`
          : `Opened registrations for '${evt.title}'.`
      );
      await loadAdminData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update registration state.', 'error');
    } finally {
      setBusyId(null);
    }
  }

  async function executeConfirm() {
    if (!confirmState) return;
    setConfirmBusy(true);
    try {
      await confirmState.run();
      setConfirmState(null);
      await loadAdminData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Action failed.', 'error');
    } finally {
      setConfirmBusy(false);
    }
  }

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredAccounts = useMemo(() => {
    const list = overview?.registeredAccounts ?? [];
    if (!normalizedQuery) return list;
    return list.filter(
      (a) =>
        a.name.toLowerCase().includes(normalizedQuery) ||
        a.email.toLowerCase().includes(normalizedQuery) ||
        a.title.toLowerCase().includes(normalizedQuery) ||
        a.domain.toLowerCase().includes(normalizedQuery) ||
        a.department.toLowerCase().includes(normalizedQuery)
    );
  }, [overview?.registeredAccounts, normalizedQuery]);

  const filteredEventRegs = useMemo(() => {
    const list = overview?.eventRegistrations ?? [];
    return list.filter((r) => {
      if (eventFilter !== 'ALL' && r.eventId !== eventFilter) return false;
      if (!normalizedQuery) return true;
      return (
        r.id.toLowerCase().includes(normalizedQuery) ||
        r.attendeeName.toLowerCase().includes(normalizedQuery) ||
        r.attendeeEmail.toLowerCase().includes(normalizedQuery) ||
        (r.rollNumber ?? '').toLowerCase().includes(normalizedQuery) ||
        (r.phone ?? '').toLowerCase().includes(normalizedQuery) ||
        r.eventTitle.toLowerCase().includes(normalizedQuery) ||
        r.department.toLowerCase().includes(normalizedQuery) ||
        r.approvalStatus.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [overview?.eventRegistrations, eventFilter, normalizedQuery]);

  const filteredEventsList = useMemo(() => {
    const list = overview?.eventsSummary ?? [];
    if (!normalizedQuery) return list;
    return list.filter(
      (e) =>
        e.title.toLowerCase().includes(normalizedQuery) ||
        e.venue.toLowerCase().includes(normalizedQuery) ||
        e.speakerName.toLowerCase().includes(normalizedQuery) ||
        e.domain.toLowerCase().includes(normalizedQuery)
    );
  }, [overview?.eventsSummary, normalizedQuery]);

  const filteredWorks = useMemo(() => {
    const list = overview?.workSubmissions ?? [];
    if (!normalizedQuery) return list;
    return list.filter(
      (w) =>
        w.title.toLowerCase().includes(normalizedQuery) ||
        w.assigneeName.toLowerCase().includes(normalizedQuery) ||
        w.assigneeEmail.toLowerCase().includes(normalizedQuery) ||
        w.domain.toLowerCase().includes(normalizedQuery) ||
        w.status.toLowerCase().includes(normalizedQuery)
    );
  }, [overview?.workSubmissions, normalizedQuery]);

  const filteredLoginHistory = useMemo(() => {
    const list = overview?.loginHistory ?? [];
    if (!normalizedQuery) return list;
    return list.filter(
      (l) =>
        l.email.toLowerCase().includes(normalizedQuery) ||
        l.memberName.toLowerCase().includes(normalizedQuery) ||
        l.detail.toLowerCase().includes(normalizedQuery) ||
        l.eventType.toLowerCase().includes(normalizedQuery)
    );
  }, [overview?.loginHistory, normalizedQuery]);

  const adminActivityEntries = useMemo(() => {
    const list: AuditLogEntry[] = overview?.auditLogs ?? [];
    if (activityScope === 'admin') {
      return list.filter((entry) => entry.actorRole === 'admin');
    }
    return list;
  }, [overview?.auditLogs, activityScope]);

  const filteredLogs = useMemo(() => {
    return adminActivityEntries.filter((entry) => {
      if (activityCategory !== 'ALL' && entry.category !== activityCategory) return false;
      if (!normalizedQuery) return true;
      return (
        entry.actorName.toLowerCase().includes(normalizedQuery) ||
        entry.action.toLowerCase().includes(normalizedQuery) ||
        entry.category.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [adminActivityEntries, activityCategory, normalizedQuery]);

  const adminActionCount = useMemo(
    () => (overview?.auditLogs ?? []).filter((e) => e.actorRole === 'admin').length,
    [overview?.auditLogs]
  );

  function renderRsvpStatusLabel(status: EventRsvpApprovalStatus) {
    if (status === 'approved') {
      return <span className="font-medium text-[#34A853]">Approved</span>;
    }
    if (status === 'declined') {
      return <span className="font-medium text-[#EA4335]">Declined</span>;
    }
    return <span className="font-medium text-[#FBBC05]">Pending</span>;
  }

  if (!isAdmin) {
    return (
      <div className="bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-lg p-10 max-w-xl mx-auto text-center space-y-3">
        <ShieldAlert className="w-8 h-8 text-[#EA4335] mx-auto" />
        <h2 className="font-display text-lg font-semibold text-[#141824] dark:text-[#F5F3EB]">
          Administrator Access Required
        </h2>
        <p className="text-sm text-slate-600 dark:text-[#9CA3AF]">
          Full Admin Control, login &amp; registration records, direct record editing, and chapter
          management tools are restricted to the GDG ON CAMPUS-SVREC Admin.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Exports */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-bold text-[#141824] dark:text-[#F5F3EB]">
            Admin Control Center
          </h1>
          <p className="text-sm text-slate-600 dark:text-[#9CA3AF]">
            Complete access &amp; editing control over all @svrec.ac.in accounts, login activity,
            event registrations, campus events, announcements, and team deliverables.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={exporting === 'members'}
            onClick={() => handleExport('members')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] bg-white dark:bg-[#0F1624] hover:bg-slate-50 dark:hover:bg-[#1E1E26] text-xs font-medium text-[#141824] dark:text-[#F5F3EB] transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-[#1D5CE5]" />
            <span>{exporting === 'members' ? 'Exporting...' : 'Users CSV'}</span>
          </button>
          <button
            type="button"
            disabled={exporting === 'attendance'}
            onClick={() => handleExport('attendance')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] bg-white dark:bg-[#0F1624] hover:bg-slate-50 dark:hover:bg-[#1E1E26] text-xs font-medium text-[#141824] dark:text-[#F5F3EB] transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-[#34A853]" />
            <span>{exporting === 'attendance' ? 'Exporting...' : 'RSVPs CSV'}</span>
          </button>
          <button
            type="button"
            disabled={exporting === 'tasks'}
            onClick={() => handleExport('tasks')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] bg-white dark:bg-[#0F1624] hover:bg-slate-50 dark:hover:bg-[#1E1E26] text-xs font-medium text-[#141824] dark:text-[#F5F3EB] transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-[#FBBC05]" />
            <span>{exporting === 'tasks' ? 'Exporting...' : 'Works CSV'}</span>
          </button>
          <button
            type="button"
            disabled={exporting === 'full-json'}
            onClick={() => handleExport('full-json')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] bg-white dark:bg-[#0F1624] hover:bg-slate-50 dark:hover:bg-[#1E1E26] text-xs font-medium text-[#141824] dark:text-[#F5F3EB] transition-colors whitespace-nowrap"
          >
            <Database className="w-3.5 h-3.5 text-[#EA4335]" />
            <span>{exporting === 'full-json' ? 'Exporting...' : 'Full Backup JSON'}</span>
          </button>
          <button
            type="button"
            disabled={syncingFirestore}
            onClick={() => syncAllToFirestoreNow(false)}
            className="btn-sheen inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-60"
            title="Export all app collections directly to Firebase Firestore"
          >
            <CloudUpload className="w-3.5 h-3.5" />
            <span>{syncingFirestore ? 'Syncing Firestore...' : 'Export → Firestore'}</span>
          </button>
          <button
            type="button"
            onClick={toggleAutoSyncFirestore}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-md border text-xs font-medium transition-colors whitespace-nowrap ${
              autoSyncFirestore
                ? 'border-[#34A853]/50 bg-[#34A853]/10 text-[#1E8E3E] dark:text-[#34A853]'
                : 'border-[#DFDCD2] dark:border-[#1E2638] bg-white dark:bg-[#0F1624] text-[#5C606B] dark:text-[#9CA3AF]'
            }`}
            title="Automatically store all app data in Firestore whenever Admin data updates"
          >
            <span
              className={`w-2 h-2 rounded-full ${
                autoSyncFirestore ? 'bg-[#34A853]' : 'bg-slate-400'
              }`}
            />
            <span>Auto-Sync: {autoSyncFirestore ? 'ON' : 'OFF'}</span>
          </button>
          <button
            type="button"
            onClick={() => setLaunchModalOpen(true)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-md border text-xs font-semibold transition-colors whitespace-nowrap ${
              launchModalOpen || activeTab === 'launch' || launchState?.status === 'counting'
                ? 'border-[#FBBC05]/70 bg-[#FBBC05]/15 text-[#9A6700] dark:text-[#FABB05]'
                : 'border-[#DFDCD2] dark:border-[#1E2638] bg-white dark:bg-[#0F1624] text-[#141824] dark:text-[#F5F3EB] hover:border-[#1D5CE5]/50'
            }`}
            title="Open Website Launch Countdown & Fireworks Timer Pop-up"
          >
            <Rocket className="w-3.5 h-3.5 text-[#1D5CE5]" />
            <span>
              {launchState?.status === 'counting' ? 'Timer Running' : 'Launch & Timer'}
            </span>
          </button>
          <button
            type="button"
            disabled={launchBusy}
            onClick={() => handleLaunchAction('launch_now')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-[#34A853] hover:bg-[#2B8A44] text-white text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-60"
            title="Blast fireworks & paper confetti across the website immediately"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{launchBusy ? 'Blasting...' : 'Blast Fireworks'}</span>
          </button>
          <button
            type="button"
            onClick={loadAdminData}
            className="p-2 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] bg-white dark:bg-[#0F1624] text-slate-500 hover:text-[#141824] dark:hover:text-[#F5F3EB]"
            aria-label="Refresh admin data"
            title="Refresh live records"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Permanent Website Launch Timer & Fireworks Quick Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-white dark:bg-[#0F1624] border border-[#1D5CE5]/35 shadow-xs font-ui-sans">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-[#1D5CE5]/10 border border-[#1D5CE5]/30 flex items-center justify-center shrink-0">
            <Rocket className="w-4 h-4 text-[#1D5CE5]" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-[#141824] dark:text-[#F5F3EB] truncate">
              Website Launch Timer &amp; Fireworks Blast
            </div>
            <div className="text-xs text-slate-600 dark:text-[#9CA3AF]">
              Status:{' '}
              <span
                className={
                  launchState?.status === 'counting'
                    ? 'font-semibold text-[#9A6700] dark:text-[#FABB05]'
                    : launchState?.status === 'launched'
                      ? 'font-semibold text-[#34A853]'
                      : 'font-semibold text-[#1D5CE5]'
                }
              >
                {launchState?.status === 'counting'
                  ? 'Countdown Running'
                  : launchState?.status === 'launched'
                    ? 'Launched'
                    : 'Ready'}
              </span>{' '}
              — Starts full-page timer, fireworks blast, intro video &amp; opens website.
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setLaunchModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <Rocket className="w-3.5 h-3.5" />
            <span>Open Timer Pop-up</span>
          </button>
          <button
            type="button"
            disabled={launchBusy}
            onClick={() => handleLaunchAction('launch_now')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#34A853] hover:bg-[#2B8A44] text-white text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-60"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{launchBusy ? 'Blasting...' : 'Blast Now'}</span>
          </button>
          <button
            type="button"
            disabled={launchBusy}
            onClick={() => handleLaunchAction('reset')}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-full border border-[#DFDCD2] dark:border-[#1E2638] text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1E1E26] disabled:opacity-60 whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5 text-[#EA4335]" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3.5">
        <button
          type="button"
          onClick={() => setActiveTab('accounts')}
          className={`text-left p-4 rounded-lg border transition-colors ${
            activeTab === 'accounts'
              ? 'bg-[#1D5CE5]/8 border-[#1D5CE5]/50 dark:bg-[#1D5CE5]/12'
              : 'bg-white dark:bg-[#0F1624] border-[#DFDCD2] dark:border-[#1E2638] hover:border-slate-300 dark:hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-[#9CA3AF]">
            <span>Accounts &amp; Logins</span>
            <Users className="w-4 h-4 text-[#1D5CE5]" />
          </div>
          <div className="mt-2 font-mono tabular-nums text-2xl font-bold text-[#141824] dark:text-[#F5F3EB]">
            {overview?.counts.registeredAccounts ?? 0}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-[#9CA3AF]">
            {overview?.counts.activeSessions ?? 0} active session(s)
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('events')}
          className={`text-left p-4 rounded-lg border transition-colors ${
            activeTab === 'events'
              ? 'bg-[#34A853]/8 border-[#34A853]/50 dark:bg-[#34A853]/12'
              : 'bg-white dark:bg-[#0F1624] border-[#DFDCD2] dark:border-[#1E2638] hover:border-slate-300 dark:hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-[#9CA3AF]">
            <span>Event RSVPs</span>
            <CalendarCheck2 className="w-4 h-4 text-[#34A853]" />
          </div>
          <div className="mt-2 font-mono tabular-nums text-2xl font-bold text-[#141824] dark:text-[#F5F3EB]">
            {overview?.counts.eventRegistrations ?? 0}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-[#9CA3AF]">
            Edit, approve or remove
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('manage')}
          className={`text-left p-4 rounded-lg border transition-colors ${
            activeTab === 'manage'
              ? 'bg-[#1D5CE5]/8 border-[#1D5CE5]/50 dark:bg-[#1D5CE5]/12'
              : 'bg-white dark:bg-[#0F1624] border-[#DFDCD2] dark:border-[#1E2638] hover:border-slate-300 dark:hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-[#9CA3AF]">
            <span>Events &amp; Notices</span>
            <Calendar className="w-4 h-4 text-[#1D5CE5]" />
          </div>
          <div className="mt-2 font-mono tabular-nums text-2xl font-bold text-[#141824] dark:text-[#F5F3EB]">
            {overview?.eventsSummary.length ?? 0}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-[#9CA3AF]">
            {overview?.counts.announcements ?? 0} pinned notice(s)
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('works')}
          className={`text-left p-4 rounded-lg border transition-colors ${
            activeTab === 'works'
              ? 'bg-[#FBBC05]/10 border-[#FBBC05]/60 dark:bg-[#FBBC05]/12'
              : 'bg-white dark:bg-[#0F1624] border-[#DFDCD2] dark:border-[#1E2638] hover:border-slate-300 dark:hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-[#9CA3AF]">
            <span>Works &amp; Tasks</span>
            <ClipboardList className="w-4 h-4 text-[#FBBC05]" />
          </div>
          <div className="mt-2 font-mono tabular-nums text-2xl font-bold text-[#141824] dark:text-[#F5F3EB]">
            {overview?.counts.workSubmissions ?? 0}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-[#9CA3AF]">
            Edit &amp; review deliverables
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('mail')}
          className={`text-left p-4 rounded-lg border transition-colors ${
            activeTab === 'mail'
              ? 'bg-[#34A853]/8 border-[#34A853]/50 dark:bg-[#34A853]/12'
              : 'bg-white dark:bg-[#0F1624] border-[#DFDCD2] dark:border-[#1E2638] hover:border-slate-300 dark:hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-[#9CA3AF]">
            <span>Auto Mail &amp; Certs</span>
            <Mail className="w-4 h-4 text-[#34A853]" />
          </div>
          <div className="mt-2 font-mono tabular-nums text-2xl font-bold text-[#141824] dark:text-[#F5F3EB]">
            {overview?.counts.emailsSent ?? 0}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-[#9CA3AF]">
            {overview?.counts.emailsQueued ?? 0} queued
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('activity')}
          className={`text-left p-4 rounded-lg border transition-colors ${
            activeTab === 'activity'
              ? 'bg-[#EA4335]/8 border-[#EA4335]/50 dark:bg-[#EA4335]/12'
              : 'bg-white dark:bg-[#0F1624] border-[#DFDCD2] dark:border-[#1E2638] hover:border-slate-300 dark:hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-[#9CA3AF]">
            <span>Login &amp; Audit Log</span>
            <Activity className="w-4 h-4 text-[#EA4335]" />
          </div>
          <div className="mt-2 font-mono tabular-nums text-2xl font-bold text-[#141824] dark:text-[#F5F3EB]">
            {overview?.loginHistory?.length ?? 0}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-[#9CA3AF]">
            {adminActionCount} admin action(s)
          </div>
        </button>
      </div>

      {loading && !overview ? (
        <div className="space-y-4 animate-pulse">
          <div className="h-80 rounded-lg bg-slate-200 dark:bg-[#1E1E26]" />
        </div>
      ) : (
        <>
          {/* Unified Admin Control Workspace */}
          <section className="bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-lg overflow-hidden">
            {/* Section Navigation + Search Toolbar */}
            <div className="px-5 py-4 border-b border-[#DFDCD2] dark:border-[#1E2638] flex flex-col xl:flex-row xl:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1 p-1 rounded-md bg-slate-100 dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638]">
                {(
                  [
                    {
                      id: 'accounts',
                      label: `Accounts & Logins (${overview?.registeredAccounts.length ?? 0})`,
                    },
                    {
                      id: 'events',
                      label: `Event Sign-Ups (${overview?.eventRegistrations.length ?? 0})`,
                    },
                    {
                      id: 'manage',
                      label: `Events & Notices (${overview?.eventsSummary.length ?? 0})`,
                    },
                    {
                      id: 'works',
                      label: `Works (${overview?.workSubmissions.length ?? 0})`,
                    },
                    {
                      id: 'mail',
                      label:
                        (overview?.counts.emailsQueued ?? 0) > 0
                          ? `Auto Mail & Certs (${overview?.counts.emailsQueued} queued)`
                          : 'Auto Mail & Certs',
                    },
                    {
                      id: 'activity',
                      label: `Logins & Audit (${overview?.auditLogs.length ?? 0})`,
                    },
                    { id: 'workspace', label: 'Google Workspace' },
                    { id: 'firebase', label: 'Firebase & Import' },
                    { id: 'launch', label: 'Website Launch' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(t.id);
                      setSearchQuery('');
                    }}
                    className={`px-3 py-1.5 rounded-sm text-xs font-medium transition-colors whitespace-nowrap ${
                      activeTab === t.id
                        ? 'bg-white dark:bg-[#1E1E26] text-[#141824] dark:text-[#F5F3EB] shadow-xs'
                        : 'text-slate-600 dark:text-[#9CA3AF] hover:text-[#141824] dark:hover:text-[#F5F3EB]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {activeTab === 'accounts' && (
                  <button
                    type="button"
                    onClick={() => setAccountModal({ open: true, account: null })}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-xs font-medium whitespace-nowrap"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Add Account</span>
                  </button>
                )}

                {activeTab === 'events' && (
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={eventFilter}
                      onChange={(e) => setEventFilter(e.target.value)}
                      aria-label="Filter by event"
                      className="px-3 py-1.5 rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-xs text-[#141824] dark:text-[#F5F3EB] focus:outline-none focus:border-[#1D5CE5]"
                    >
                      <option value="ALL">All Events</option>
                      {overview?.eventsSummary.map((evt) => (
                        <option key={evt.id} value={evt.id}>
                          {evt.title} ({evt.rsvpCount})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleClearRsvpsHistory}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#EA4335]/40 text-xs font-medium text-[#EA4335] hover:bg-[#EA4335]/10 whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Clear Registrations</span>
                    </button>
                  </div>
                )}

                {activeTab === 'manage' && (
                  <>
                    <button
                      type="button"
                      onClick={() => setEventModal({ open: true, event: null })}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-xs font-medium whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>New Event</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setAnnouncementModal({ open: true, announcement: null })}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] bg-white dark:bg-[#0F1624] hover:bg-slate-50 dark:hover:bg-[#1E1E26] text-xs font-medium text-[#141824] dark:text-[#F5F3EB] whitespace-nowrap"
                    >
                      <Megaphone className="w-3.5 h-3.5 text-[#FABB05]" />
                      <span>New Notice</span>
                    </button>
                  </>
                )}

                {activeTab === 'activity' && (
                  <>
                    <div className="flex items-center gap-1 p-0.5 rounded-md bg-slate-100 dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638]">
                      <button
                        type="button"
                        onClick={() => setActivityScope('logins')}
                        className={`px-2.5 py-1 rounded-sm text-[11px] font-medium transition-colors ${
                          activityScope === 'logins'
                            ? 'bg-white dark:bg-[#1E1E26] text-[#141824] dark:text-[#F5F3EB] shadow-xs'
                            : 'text-slate-600 dark:text-[#9CA3AF]'
                        }`}
                      >
                        Login History ({overview?.loginHistory?.length ?? 0})
                      </button>
                      <button
                        type="button"
                        onClick={() => setActivityScope('admin')}
                        className={`px-2.5 py-1 rounded-sm text-[11px] font-medium transition-colors ${
                          activityScope === 'admin'
                            ? 'bg-white dark:bg-[#1E1E26] text-[#141824] dark:text-[#F5F3EB] shadow-xs'
                            : 'text-slate-600 dark:text-[#9CA3AF]'
                        }`}
                      >
                        Admin Actions
                      </button>
                      <button
                        type="button"
                        onClick={() => setActivityScope('all')}
                        className={`px-2.5 py-1 rounded-sm text-[11px] font-medium transition-colors ${
                          activityScope === 'all'
                            ? 'bg-white dark:bg-[#1E1E26] text-[#141824] dark:text-[#F5F3EB] shadow-xs'
                            : 'text-slate-600 dark:text-[#9CA3AF]'
                        }`}
                      >
                        All Audit
                      </button>
                    </div>
                    {activityScope === 'logins' ? (
                      <>
                        <button
                          type="button"
                          disabled={busyId === 'unlock-all'}
                          onClick={handleUnlockAllLogins}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] text-xs font-medium text-[#34A853] hover:bg-[#34A853]/10 whitespace-nowrap"
                        >
                          <Unlock className="w-3.5 h-3.5" />
                          <span>Clear Lockouts</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleClearLoginHistory}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#EA4335]/40 text-xs font-medium text-[#EA4335] hover:bg-[#EA4335]/10 whitespace-nowrap"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Clear Login History</span>
                        </button>
                      </>
                    ) : (
                      <>
                        <select
                          value={activityCategory}
                          onChange={(e) => setActivityCategory(e.target.value)}
                          aria-label="Filter activity category"
                          className="px-3 py-1.5 rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-xs text-[#141824] dark:text-[#F5F3EB]"
                        >
                          <option value="ALL">All Categories</option>
                          <option value="Member">Roles &amp; Members</option>
                          <option value="Event">Events &amp; RSVPs</option>
                          <option value="Task">Works &amp; Tasks</option>
                          <option value="Meeting">Meetings</option>
                          <option value="Calendar">Calendar</option>
                          <option value="Mail">Mail &amp; Certificates</option>
                          <option value="System">Logins &amp; System</option>
                        </select>
                        <button
                          type="button"
                          onClick={handleClearAuditHistory}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#EA4335]/40 text-xs font-medium text-[#EA4335] hover:bg-[#EA4335]/10 whitespace-nowrap"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Clear Audit Log</span>
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={handleClearAllHistory}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#EA4335] hover:bg-[#C5221F] text-white text-xs font-medium whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Clear All History</span>
                    </button>
                  </>
                )}

                {activeTab !== 'workspace' && activeTab !== 'mail' && (
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search records..."
                      className="pl-8 pr-3 py-1.5 w-48 rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-xs text-[#141824] dark:text-[#F5F3EB] focus:outline-none focus:border-[#1D5CE5]"
                    />
                  </div>
                )}
              </div>
            </div>

            {/* TAB 1: ACCOUNTS & LOGIN ACCESS CONTROL */}
            {activeTab === 'accounts' && (
              <div className="overflow-x-auto">
                {filteredAccounts.length === 0 ? (
                  <p className="p-8 text-center text-sm text-slate-500 dark:text-[#9CA3AF]">
                    No matching registered accounts found.
                  </p>
                ) : (
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#DFDCD2] dark:border-[#1E2638] text-[11px] uppercase tracking-wider text-slate-500 dark:text-[#9CA3AF] bg-[#F5F3EB] dark:bg-[#0B101B]">
                        <th className="py-3 px-4 font-semibold">User &amp; @svrec.ac.in Login</th>
                        <th className="py-3 px-3 font-semibold">Role</th>
                        <th className="py-3 px-3 font-semibold">Track &amp; Program</th>
                        <th className="py-3 px-3 font-semibold">Login Details &amp; Sessions</th>
                        <th className="py-3 px-3 font-semibold">Activity</th>
                        <th className="py-3 px-4 font-semibold text-right">Admin Controls</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#DFDCD2] dark:divide-[#1E2638] text-xs">
                      {filteredAccounts.map((acc) => (
                        <tr
                          key={acc.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-[#1A1A22] transition-colors"
                        >
                          <td className="py-3.5 px-4">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-[#141824] dark:text-[#F5F3EB]">
                                {acc.name}
                              </span>
                              <span
                                className={`text-[10px] font-medium uppercase ${
                                  acc.status === 'active' ? 'text-[#34A853]' : 'text-[#FABB05]'
                                }`}
                              >
                                {acc.status}
                              </span>
                            </div>
                            <div className="font-mono text-[11px] text-slate-600 dark:text-[#9CA3AF]">
                              {acc.email || '—'}
                            </div>
                          </td>
                          <td className="py-3.5 px-3">
                            {acc.id === user?.id ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-[#1D5CE5]">
                                <ShieldCheck className="w-3.5 h-3.5" />
                                <span>Admin (Organizer)</span>
                              </span>
                            ) : (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <select
                                  value={acc.title}
                                  disabled={busyId === acc.id}
                                  aria-label={`Update role for ${acc.name}`}
                                  onChange={(e) =>
                                    handleRoleUpdate(
                                      acc.id,
                                      acc.name,
                                      e.target.value as MemberTitle
                                    )
                                  }
                                  className="px-2 py-1 rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-xs font-medium text-[#141824] dark:text-[#F5F3EB] focus:outline-none focus:border-[#1D5CE5] disabled:opacity-60"
                                >
                                  {ROLE_TITLES.map((t) => (
                                    <option key={t} value={t}>
                                      {t}
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  disabled={busyId === acc.id}
                                  onClick={async () => {
                                    setBusyId(acc.id);
                                    try {
                                      const nextRole = acc.role === 'admin' ? 'member' : 'admin';
                                      await apiRequest(`/api/members/${acc.id}/role`, {
                                        method: 'PATCH',
                                        body: JSON.stringify({ role: nextRole }),
                                      });
                                      await loadAdminData();
                                      onNotify(
                                        `${acc.name} ${nextRole === 'admin' ? 'granted Admin access' : 'set to Member access'}.`
                                      );
                                    } catch (err) {
                                      onNotify(
                                        err instanceof Error ? err.message : 'Unable to update Admin access.',
                                        'error'
                                      );
                                    } finally {
                                      setBusyId(null);
                                    }
                                  }}
                                  className={`px-2 py-1 rounded-full text-[10px] font-semibold transition-colors ${
                                    acc.role === 'admin'
                                      ? 'bg-[#1D5CE5] text-white'
                                      : 'border border-[#DFDCD2] dark:border-[#1E2638] text-[#5C606B] dark:text-[#9CA3AF] hover:border-[#1D5CE5]/50 hover:text-[#1D5CE5]'
                                  }`}
                                  title={
                                    acc.role === 'admin'
                                      ? 'Revoke Admin access'
                                      : 'Grant Admin access'
                                  }
                                >
                                  {acc.role === 'admin' ? 'Admin ✓' : '+ Admin'}
                                </button>
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-3">
                            <div className={`font-semibold ${DOMAIN_ACCENT[acc.domain]}`}>
                              {acc.domain}
                            </div>
                            <div className="text-[11px] text-slate-600 dark:text-[#9CA3AF]">
                              {acc.department} · {acc.year}
                            </div>
                          </td>
                          <td className="py-3.5 px-3">
                            <div className="font-mono tabular-nums text-[11px] text-[#141824] dark:text-[#F5F3EB]">
                              {acc.loginCount} login{acc.loginCount === 1 ? '' : 's'} ·{' '}
                              <span
                                className={
                                  acc.activeSessions > 0
                                    ? 'text-[#34A853] font-semibold'
                                    : 'text-slate-500 dark:text-[#9CA3AF]'
                                }
                              >
                                {acc.activeSessions} active
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                              Last:{' '}
                              {acc.lastLoginAt
                                ? formatRelativeTime(acc.lastLoginAt)
                                : `Joined ${formatShortDate(acc.joinedAt)}`}
                            </div>
                          </td>
                          <td className="py-3.5 px-3 font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {acc.tasksSubmitted} works · {acc.eventsRegistered} events
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setAccountModal({ open: true, account: acc })}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] text-[11px] font-medium text-[#141824] dark:text-[#F5F3EB] hover:bg-slate-100 dark:hover:bg-[#1E1E26]"
                                title={`Edit all details for ${acc.name}`}
                              >
                                <Pencil className="w-3 h-3 text-[#1D5CE5]" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setPasswordModalAccount(acc)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] text-[11px] font-medium text-[#141824] dark:text-[#F5F3EB] hover:bg-slate-100 dark:hover:bg-[#1E1E26]"
                                title={`Reset login password for ${acc.name}`}
                              >
                                <KeyRound className="w-3 h-3 text-[#FABB05]" />
                                <span>Password</span>
                              </button>
                              {acc.id !== user?.id && acc.activeSessions > 0 && (
                                <button
                                  type="button"
                                  disabled={busyId === acc.id}
                                  onClick={() => handleRevokeSessions(acc)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1E1E26]"
                                  title={`Force sign out ${acc.name}`}
                                >
                                  <LogOut className="w-3 h-3" />
                                  <span>Kick</span>
                                </button>
                              )}
                              {acc.id !== user?.id && (
                                <button
                                  type="button"
                                  disabled={busyId === acc.id}
                                  onClick={() =>
                                    setConfirmState({
                                      title: `Remove ${acc.name}?`,
                                      description: `This permanently deletes the account for ${acc.email} and revokes all active login sessions.`,
                                      confirmLabel: 'Delete Account',
                                      run: async () => {
                                        await apiRequest(`/api/members/${acc.id}`, {
                                          method: 'DELETE',
                                        });
                                        onNotify(`Removed ${acc.name} from registered accounts.`);
                                      },
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] text-[11px] font-medium text-[#EA4335] hover:bg-[#EA4335]/10"
                                  title={`Remove ${acc.name}`}
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {/* TAB 2: EVENT SIGN-UPS WITH APPROVE / DECLINE / EDIT / DELETE */}
            {activeTab === 'events' && (
              <div className="overflow-x-auto">
                {filteredEventRegs.length === 0 ? (
                  <p className="p-8 text-center text-sm text-slate-500 dark:text-[#9CA3AF]">
                    No event registrations match the current filter.
                  </p>
                ) : (
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#DFDCD2] dark:border-[#1E2638] text-[11px] uppercase tracking-wider text-slate-500 dark:text-[#9CA3AF] bg-[#F5F3EB] dark:bg-[#0B101B]">
                        <th className="py-3 px-4 font-semibold">Attendee &amp; Email</th>
                        <th className="py-3 px-3 font-semibold">Roll No. &amp; Phone</th>
                        <th className="py-3 px-3 font-semibold">Event Registered</th>
                        <th className="py-3 px-3 font-semibold">Program</th>
                        <th className="py-3 px-3 font-semibold">Status</th>
                        <th className="py-3 px-3 font-semibold">Signed Up</th>
                        <th className="py-3 px-4 font-semibold text-right">Controls</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#DFDCD2] dark:divide-[#1E2638] text-xs">
                      {filteredEventRegs.map((reg) => (
                        <tr
                          key={reg.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-[#1A1A22] transition-colors"
                        >
                          <td className="py-3.5 px-4">
                            <div className="font-semibold text-[#141824] dark:text-[#F5F3EB]">
                              {reg.attendeeName}
                            </div>
                            <div className="font-mono text-[11px] text-slate-600 dark:text-[#9CA3AF]">
                              {reg.attendeeEmail}
                            </div>
                            <div className="font-mono text-[10px] text-slate-400">{reg.id}</div>
                          </td>
                          <td className="py-3.5 px-3">
                            <div className="font-mono font-medium text-[#141824] dark:text-[#F5F3EB]">
                              {reg.rollNumber || '—'}
                            </div>
                            <div className="font-mono text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                              {reg.phone || '—'}
                            </div>
                          </td>
                          <td className="py-3.5 px-3">
                            <div className="font-semibold text-[#141824] dark:text-[#F5F3EB]">
                              {reg.eventTitle}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                              {formatShortDate(reg.eventDate)} · {reg.isMember ? 'Member' : 'Guest'}
                            </div>
                          </td>
                          <td className="py-3.5 px-3 text-slate-700 dark:text-slate-300">
                            {reg.department}
                          </td>
                          <td className="py-3.5 px-3 whitespace-nowrap">
                            {renderRsvpStatusLabel(reg.approvalStatus)}
                          </td>
                          <td className="py-3.5 px-3 font-mono tabular-nums text-slate-500 dark:text-[#9CA3AF] whitespace-nowrap">
                            {formatRelativeTime(reg.registeredAt)}
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {reg.approvalStatus !== 'approved' && (
                                <button
                                  type="button"
                                  disabled={busyId === reg.id}
                                  onClick={() =>
                                    handleEventRsvpDecision(
                                      reg.eventId,
                                      reg.id,
                                      reg.attendeeName,
                                      'approved'
                                    )
                                  }
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#34A853] hover:bg-[#2B8A44] disabled:opacity-50 text-white text-[11px] font-medium"
                                  title="Approve sign-up"
                                >
                                  <Check className="w-3 h-3" />
                                  <span>Approve</span>
                                </button>
                              )}
                              {reg.approvalStatus !== 'declined' && (
                                <button
                                  type="button"
                                  disabled={busyId === reg.id}
                                  onClick={() =>
                                    handleEventRsvpDecision(
                                      reg.eventId,
                                      reg.id,
                                      reg.attendeeName,
                                      'declined'
                                    )
                                  }
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] text-[#EA4335] hover:bg-[#EA4335]/10 disabled:opacity-50 text-[11px] font-medium"
                                  title="Decline sign-up"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setRsvpModal(reg)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] text-[11px] font-medium text-[#141824] dark:text-[#F5F3EB] hover:bg-slate-100 dark:hover:bg-[#1E1E26]"
                                title="Edit attendee registration details"
                              >
                                <Pencil className="w-3 h-3 text-[#1D5CE5]" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmState({
                                    title: `Delete Registration for ${reg.attendeeName}?`,
                                    description: `Removes ${reg.attendeeEmail} (${reg.id}) from '${reg.eventTitle}' and frees 1 seat.`,
                                    confirmLabel: 'Delete RSVP',
                                    run: async () => {
                                      await apiRequest(
                                        `/api/events/${reg.eventId}/rsvps/${reg.id}`,
                                        { method: 'DELETE' }
                                      );
                                      onNotify(`Deleted registration for ${reg.attendeeName}.`);
                                    },
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] text-[11px] font-medium text-[#EA4335] hover:bg-[#EA4335]/10"
                                title="Delete registration"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {/* TAB 3: CAMPUS EVENTS & PINNED ANNOUNCEMENTS FULL CRUD */}
            {activeTab === 'manage' && (
              <div className="divide-y divide-[#DFDCD2] dark:divide-[#1E2638]">
                {/* Events Management Table */}
                <div className="p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-sm font-semibold text-[#141824] dark:text-[#F5F3EB]">
                      Campus Events ({filteredEventsList.length})
                    </h3>
                    <span className="text-xs text-slate-500 dark:text-[#9CA3AF]">
                      Edit details, toggle registrations, or remove events
                    </span>
                  </div>
                  <div className="overflow-x-auto border border-[#DFDCD2] dark:border-[#1E2638] rounded-md">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[#DFDCD2] dark:border-[#1E2638] text-[11px] uppercase tracking-wider text-slate-500 dark:text-[#9CA3AF] bg-[#F5F3EB] dark:bg-[#0B101B]">
                          <th className="py-2.5 px-4 font-semibold">Event &amp; Speaker</th>
                          <th className="py-2.5 px-3 font-semibold">Date &amp; Venue</th>
                          <th className="py-2.5 px-3 font-semibold">Seats</th>
                          <th className="py-2.5 px-3 font-semibold">Registration</th>
                          <th className="py-2.5 px-4 font-semibold text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#DFDCD2] dark:divide-[#1E2638] text-xs">
                        {filteredEventsList.map((evt) => (
                          <tr
                            key={evt.id}
                            className="hover:bg-slate-50/70 dark:hover:bg-[#1A1A22]"
                          >
                            <td className="py-3 px-4">
                              <div className="font-semibold text-[#141824] dark:text-[#F5F3EB]">
                                {evt.title}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                                {evt.speakerName} · {evt.domain}
                              </div>
                            </td>
                            <td className="py-3 px-3">
                              <div className="font-mono text-[11px] text-[#141824] dark:text-[#F5F3EB]">
                                {formatShortDate(evt.date)} · {evt.startTime}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-[#9CA3AF] line-clamp-1">
                                {evt.venue}
                              </div>
                            </td>
                            <td className="py-3 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                              {evt.rsvpCount} / {evt.capacity}
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap">
                              {evt.isPast ? (
                                <span className="text-slate-500 font-medium">Completed</span>
                              ) : evt.registrationClosed ? (
                                <span className="text-[#EA4335] font-medium">Closed</span>
                              ) : (
                                <span className="text-[#34A853] font-medium">Open</span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {!evt.isPast && (
                                  <div
                                    className="inline-flex items-center p-0.5 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] bg-[#F5F3EB] dark:bg-[#0B101B]"
                                    role="group"
                                    aria-label="Registration status control"
                                  >
                                    <button
                                      type="button"
                                      disabled={busyId === evt.id}
                                      onClick={() => handleSetEventRegistrationClosed(evt, false)}
                                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-sm text-[11px] font-semibold transition-colors ${
                                        !evt.registrationClosed
                                          ? 'bg-[#34A853] text-white shadow-xs'
                                          : 'text-slate-600 dark:text-[#9CA3AF] hover:text-[#141824] dark:hover:text-[#F5F3EB]'
                                      }`}
                                      title="Set registration Open"
                                    >
                                      <Unlock className="w-3 h-3" />
                                      <span>Open</span>
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busyId === evt.id}
                                      onClick={() => handleSetEventRegistrationClosed(evt, true)}
                                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-sm text-[11px] font-semibold transition-colors ${
                                        evt.registrationClosed
                                          ? 'bg-[#EA4335] text-white shadow-xs'
                                          : 'text-slate-600 dark:text-[#9CA3AF] hover:text-[#141824] dark:hover:text-[#F5F3EB]'
                                      }`}
                                      title="Set registration Closed"
                                    >
                                      <Lock className="w-3 h-3" />
                                      <span>Closed</span>
                                    </button>
                                  </div>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setEventModal({ open: true, event: evt })}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] text-[11px] font-medium text-[#141824] dark:text-[#F5F3EB] hover:bg-slate-100 dark:hover:bg-[#1E1E26]"
                                >
                                  <Pencil className="w-3 h-3 text-[#1D5CE5]" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setConfirmState({
                                      title: `Delete Event '${evt.title}'?`,
                                      description: `Permanently deletes this event and its ${evt.rsvpCount} registration record(s).`,
                                      confirmLabel: 'Delete Event',
                                      run: async () => {
                                        await apiRequest(`/api/events/${evt.id}`, {
                                          method: 'DELETE',
                                        });
                                        onNotify(`Deleted event '${evt.title}'.`);
                                      },
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] text-[11px] font-medium text-[#EA4335] hover:bg-[#EA4335]/10"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Pinned Announcements Management */}
                <div className="p-5 space-y-3">
                  <h3 className="font-display text-sm font-semibold text-[#141824] dark:text-[#F5F3EB]">
                    Pinned Chapter Announcements ({overview?.announcements?.length ?? 0})
                  </h3>
                  {(overview?.announcements ?? []).length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-[#9CA3AF]">
                      No pinned announcements yet.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {(overview?.announcements ?? []).map((ann) => (
                        <div
                          key={ann.id}
                          className="p-3.5 rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center gap-2 text-xs">
                              <span
                                className={`font-semibold uppercase text-[10px] ${
                                  ann.priority === 'Important' ? 'text-[#EA4335]' : 'text-[#1D5CE5]'
                                }`}
                              >
                                {ann.priority}
                              </span>
                              <span className="font-semibold text-[#141824] dark:text-[#F5F3EB]">
                                {ann.title}
                              </span>
                            </div>
                            <p className="text-xs text-slate-600 dark:text-[#9CA3AF]">
                              {ann.message}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                setAnnouncementModal({ open: true, announcement: ann })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] bg-white dark:bg-[#0F1624] text-[11px] font-medium text-[#141824] dark:text-[#F5F3EB]"
                            >
                              <Pencil className="w-3 h-3 text-[#1D5CE5]" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmState({
                                  title: `Remove Announcement?`,
                                  description: `Removes '${ann.title}' from the Dashboard immediately.`,
                                  confirmLabel: 'Remove',
                                  run: async () => {
                                    await apiRequest(`/api/announcements/${ann.id}`, {
                                      method: 'DELETE',
                                    });
                                    onNotify(`Removed announcement '${ann.title}'.`);
                                  },
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] bg-white dark:bg-[#0F1624] text-[11px] font-medium text-[#EA4335]"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 4: WORKS & TASKS WITH FULL EDIT & REVIEW */}
            {activeTab === 'works' && (
              <div className="overflow-x-auto">
                {filteredWorks.length === 0 ? (
                  <p className="p-8 text-center text-sm text-slate-500 dark:text-[#9CA3AF]">
                    No works or task submissions found.
                  </p>
                ) : (
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#DFDCD2] dark:border-[#1E2638] text-[11px] uppercase tracking-wider text-slate-500 dark:text-[#9CA3AF] bg-[#F5F3EB] dark:bg-[#0B101B]">
                        <th className="py-3 px-4 font-semibold">Work / Deliverable</th>
                        <th className="py-3 px-3 font-semibold">Assignee</th>
                        <th className="py-3 px-3 font-semibold">Status &amp; Progress</th>
                        <th className="py-3 px-3 font-semibold">Review</th>
                        <th className="py-3 px-3 font-semibold">Link</th>
                        <th className="py-3 px-4 font-semibold text-right">Controls</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#DFDCD2] dark:divide-[#1E2638] text-xs">
                      {filteredWorks.map((work) => (
                        <tr
                          key={work.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-[#1A1A22] transition-colors"
                        >
                          <td className="py-3.5 px-4 max-w-xs">
                            <div className="font-semibold text-[#141824] dark:text-[#F5F3EB]">
                              {work.title}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-[#9CA3AF] line-clamp-1">
                              {work.progressNote || work.description}
                            </div>
                          </td>
                          <td className="py-3.5 px-3">
                            <div className="font-medium text-[#141824] dark:text-[#F5F3EB]">
                              {work.assigneeName}
                            </div>
                            <div className="font-mono text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                              {work.assigneeEmail || work.assigneeTitle}
                            </div>
                          </td>
                          <td className="py-3.5 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-200 whitespace-nowrap">
                            {work.status} · {work.progress}%
                          </td>
                          <td className="py-3.5 px-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {work.reviewStatus}
                          </td>
                          <td className="py-3.5 px-3">
                            {work.submissionUrl && isSafeHttpUrl(work.submissionUrl) ? (
                              <a
                                href={work.submissionUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[#1D5CE5] hover:underline font-medium whitespace-nowrap"
                              >
                                <span>Open</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setTaskModal(work)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] text-[11px] font-medium text-[#141824] dark:text-[#F5F3EB] hover:bg-slate-100 dark:hover:bg-[#1E1E26]"
                              >
                                <Pencil className="w-3 h-3 text-[#1D5CE5]" />
                                <span>Edit &amp; Review</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmState({
                                    title: `Delete Task '${work.title}'?`,
                                    description: 'This permanently removes this deliverable from the task hub.',
                                    confirmLabel: 'Delete Task',
                                    run: async () => {
                                      await apiRequest(`/api/tasks/${work.id}`, {
                                        method: 'DELETE',
                                      });
                                      onNotify(`Deleted task '${work.title}'.`);
                                    },
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] text-[11px] font-medium text-[#EA4335] hover:bg-[#EA4335]/10"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {/* TAB 5: LOGIN HISTORY & AUDIT LOG */}
            {activeTab === 'activity' && (
              <div className="divide-y divide-[#DFDCD2] dark:divide-[#1E2638] max-h-[500px] overflow-y-auto">
                {activityScope === 'logins' ? (
                  filteredLoginHistory.length === 0 ? (
                    <p className="p-8 text-center text-sm text-slate-500 dark:text-[#9CA3AF]">
                      No login or authentication events recorded yet. Sign-ins, registrations,
                      password resets, and failed attempts appear here automatically.
                    </p>
                  ) : (
                    filteredLoginHistory.map((item) => (
                      <div
                        key={item.id}
                        className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50/70 dark:hover:bg-[#1A1A22]"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 text-xs">
                            <span className="font-semibold text-[#141824] dark:text-[#F5F3EB]">
                              {item.memberName}
                            </span>
                            <span className="font-mono text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                              {item.email}
                            </span>
                            <span
                              className={`text-[10px] font-semibold uppercase ${
                                item.eventType === 'login_failed'
                                  ? 'text-[#EA4335]'
                                  : item.eventType === 'login_success' ||
                                      item.eventType === 'registered'
                                    ? 'text-[#34A853]'
                                    : 'text-[#FABB05]'
                              }`}
                            >
                              {item.eventType.replace('_', ' ')}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-300">
                            {item.detail}
                          </p>
                        </div>
                        <span className="font-mono tabular-nums text-[11px] text-slate-400 shrink-0">
                          {formatRelativeTime(item.createdAt)}
                        </span>
                      </div>
                    ))
                  )
                ) : filteredLogs.length === 0 ? (
                  <p className="p-8 text-center text-sm text-slate-500 dark:text-[#9CA3AF]">
                    No activity entries match your filter.
                  </p>
                ) : (
                  filteredLogs.map((entry) => (
                    <div
                      key={entry.id}
                      className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50/70 dark:hover:bg-[#1A1A22] transition-colors"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 text-xs">
                          <span className="font-semibold text-[#141824] dark:text-[#F5F3EB]">
                            {entry.actorName}
                          </span>
                          <span className="text-slate-300 dark:text-slate-700">·</span>
                          <span className="text-[11px] font-medium uppercase tracking-wide text-[#1D5CE5]">
                            {entry.category}
                          </span>
                          <span className="text-slate-300 dark:text-slate-700">·</span>
                          <span className="text-[11px] text-slate-500 dark:text-[#9CA3AF] capitalize">
                            {entry.actorRole}
                          </span>
                        </div>
                        <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                          {entry.action}
                        </p>
                      </div>
                      <span className="font-mono tabular-nums text-[11px] text-slate-400 shrink-0">
                        {formatRelativeTime(entry.createdAt)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* TAB 6: AUTO MAIL, CONFIRMATIONS & CERTIFICATES */}
            {activeTab === 'mail' && (
              <AdminMailAutomationSection
                overview={overview}
                adminName={user?.name ?? 'GDG ON CAMPUS-SVREC Admin'}
                onRefresh={loadAdminData}
                onNotify={onNotify}
              />
            )}

            {/* TAB 7: GOOGLE WORKSPACE (FORMS, SHEETS, GMAIL) */}
            {activeTab === 'workspace' && (
              <WorkspaceHubSection overview={overview} onNotify={onNotify} />
            )}

            {/* TAB 8: FIREBASE & DATA IMPORT */}
            {activeTab === 'firebase' && (
              <FirebaseImportSection
                overview={overview}
                onRefresh={loadAdminData}
                onNotify={onNotify}
              />
            )}

            {/* TAB 9: WEBSITE LAUNCH & FIREWORKS TIMER */}
            {activeTab === 'launch' && (
              <div className="p-6 space-y-6 font-ui-sans">
                <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#DFDCD2] dark:border-[#1E2638]">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#1D5CE5]/10 border border-[#1D5CE5]/30 flex items-center justify-center">
                      <Rocket className="w-5 h-5 text-[#1D5CE5]" />
                    </div>
                    <div>
                      <h3 className="font-display text-base font-semibold text-[#141824] dark:text-[#F5F3EB]">
                        Website Launch Countdown &amp; Celebration
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-[#9CA3AF]">
                        Start a live countdown visible on every page of the website. When the timer
                        ends, fireworks and paper confetti blast across the screen!
                      </p>
                    </div>
                  </div>
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-semibold ${
                      launchState?.status === 'counting'
                        ? 'bg-[#FABB05]/20 text-[#9A6700] dark:text-[#FABB05]'
                        : launchState?.status === 'launched'
                          ? 'bg-[#34A853]/15 text-[#34A853]'
                          : 'bg-slate-100 dark:bg-[#0B101B] text-slate-600 dark:text-[#9CA3AF]'
                    }`}
                  >
                    Status:{' '}
                    {launchState?.status === 'counting'
                      ? 'Countdown Running'
                      : launchState?.status === 'launched'
                        ? 'Launched'
                        : 'Idle'}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Launch Title
                    </label>
                    <input
                      type="text"
                      value={launchTitle}
                      onChange={(e) => setLaunchTitle(e.target.value)}
                      placeholder="GDG ON CAMPUS-SVREC Official Launch"
                      className="w-full px-3.5 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Celebration Subtitle
                    </label>
                    <input
                      type="text"
                      value={launchSubtitle}
                      onChange={(e) => setLaunchSubtitle(e.target.value)}
                      placeholder="Welcome to the SVREC Developer Community"
                      className="w-full px-3.5 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                    />
                  </div>
                </div>

                <div className="p-4 rounded-lg bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] space-y-3">
                  <div className="text-xs font-semibold text-[#141824] dark:text-[#F5F3EB]">
                    Countdown Timer Duration
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {[
                      { label: '10 sec (Quick Test)', sec: 10 },
                      { label: '30 sec', sec: 30 },
                      { label: '1 min', sec: 60 },
                      { label: '5 min', sec: 300 },
                      { label: '15 min', sec: 900 },
                      { label: '1 hour', sec: 3600 },
                    ].map((preset) => (
                      <button
                        key={preset.sec}
                        type="button"
                        onClick={() => {
                          setLaunchSeconds(preset.sec);
                          setLaunchTargetAt('');
                        }}
                        className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                          launchSeconds === preset.sec && !launchTargetAt
                            ? 'bg-[#1D5CE5] border-[#1D5CE5] text-white'
                            : 'bg-white dark:bg-[#0F1624] border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                    <div className="flex flex-wrap items-center gap-2 ml-auto">
                      <label className="text-xs text-slate-600 dark:text-[#9CA3AF]">
                        Custom (sec):
                      </label>
                      <input
                        type="number"
                        min={3}
                        max={2592000}
                        value={launchSeconds}
                        onChange={(e) => {
                          setLaunchSeconds(Math.max(3, Number(e.target.value) || 10));
                          setLaunchTargetAt('');
                        }}
                        className="w-24 px-2.5 py-1.5 text-xs font-mono rounded-md bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                      />
                      <label className="text-xs text-slate-600 dark:text-[#9CA3AF]">
                        or Target Time:
                      </label>
                      <input
                        type="datetime-local"
                        value={launchTargetAt}
                        onChange={(e) => setLaunchTargetAt(e.target.value)}
                        className="px-2.5 py-1.5 text-xs rounded-md bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={launchBusy}
                    onClick={() => handleLaunchAction('start')}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-xs font-semibold shadow-xs disabled:opacity-60"
                  >
                    <Rocket className="w-4 h-4" />
                    <span>
                      {launchBusy ? 'Starting...' : `Start ${launchSeconds}s Launch Countdown`}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={launchBusy}
                    onClick={() => handleLaunchAction('launch_now')}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#34A853] hover:bg-[#2B8A44] text-white text-xs font-semibold shadow-xs disabled:opacity-60"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>Launch Now + Blast Fireworks</span>
                  </button>

                  <button
                    type="button"
                    disabled={launchBusy}
                    onClick={() => handleLaunchAction('reset')}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full border border-[#DFDCD2] dark:border-[#1E2638] text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1E1E26] disabled:opacity-60"
                  >
                    <Trash2 className="w-3.5 h-3.5 text-[#EA4335]" />
                    <span>Reset / Hide Timer</span>
                  </button>

                  {launchState?.status === 'counting' && (
                    <button
                      type="button"
                      onClick={() => window.dispatchEvent(new CustomEvent('gdg:preview-visitor-gate'))}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full border border-[#1D5CE5]/40 text-xs font-semibold text-[#1D5CE5] hover:bg-[#1D5CE5]/10"
                    >
                      <span>Preview Visitor Lock Screen</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* Persistent Simple Admin Activity Log + Domain Analytics */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <section className="lg:col-span-6 bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-lg p-6 space-y-4">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#DFDCD2] dark:border-[#1E2638]">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#1D5CE5]" />
                  <h2 className="font-display text-base font-semibold text-[#141824] dark:text-[#F5F3EB]">
                    Recent Admin Activity Log
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActivityScope('admin');
                    setActiveTab('activity');
                  }}
                  className="text-xs font-medium text-[#1D5CE5] hover:underline whitespace-nowrap"
                >
                  View all ({adminActionCount})
                </button>
              </div>

              {adminActionCount === 0 ? (
                <p className="text-xs text-slate-500 dark:text-[#9CA3AF] py-4">
                  No administrative actions recorded yet. Editing accounts, resetting passwords, or
                  approving sign-ups will appear here automatically.
                </p>
              ) : (
                <div className="divide-y divide-[#DFDCD2] dark:divide-[#1E2638] max-h-[340px] overflow-y-auto pr-1">
                  {(overview?.auditLogs ?? [])
                    .filter((e) => e.actorRole === 'admin')
                    .slice(0, 12)
                    .map((entry) => (
                      <div key={entry.id} className="py-3 first:pt-0 last:pb-0 flex items-start gap-3">
                        <div className="mt-0.5 p-1.5 rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] shrink-0">
                          {entry.category === 'Member' ? (
                            <UserCog className="w-3.5 h-3.5 text-[#1D5CE5]" />
                          ) : entry.category === 'Event' ? (
                            <CalendarCheck2 className="w-3.5 h-3.5 text-[#34A853]" />
                          ) : (
                            <Activity className="w-3.5 h-3.5 text-[#FABB05]" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <p className="text-xs text-slate-800 dark:text-slate-200 leading-relaxed">
                            {entry.action}
                          </p>
                          <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                            <span className="font-medium">{entry.actorName}</span>
                            <span aria-hidden="true">·</span>
                            <span>{entry.category}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {formatRelativeTime(entry.createdAt)}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </section>

            {/* Domain Delivery Analytics */}
            <section className="lg:col-span-6 bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-lg p-6 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-[#DFDCD2] dark:border-[#1E2638]">
                <h2 className="font-display text-base font-semibold text-[#141824] dark:text-[#F5F3EB]">
                  Track Delivery Analytics
                </h2>
                <span className="font-mono tabular-nums text-xs text-slate-500 dark:text-[#9CA3AF]">
                  {analytics?.totalRsvps ?? 0} Total RSVPs
                </span>
              </div>

              <div className="space-y-4">
                {(analytics?.byDomain ?? []).map((row) => (
                  <div key={row.domain} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className={`font-semibold ${DOMAIN_ACCENT[row.domain]}`}>
                        {row.domain}
                      </span>
                      <span className="font-mono tabular-nums text-slate-600 dark:text-[#9CA3AF]">
                        {row.membersCount} members · {row.completedTasks}/{row.totalTasks} tasks (
                        {row.completionRate}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-[#0B101B] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${DOMAIN_BAR_BG[row.domain]}`}
                        style={{ width: `${row.completionRate}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </>
      )}

      {/* ADMIN MODALS */}
      {accountModal.open && (
        <AdminAccountModal
          account={accountModal.account}
          isSelf={accountModal.account?.id === user?.id}
          onClose={() => setAccountModal({ open: false, account: null })}
          onSaved={loadAdminData}
          onNotify={onNotify}
        />
      )}

      {passwordModalAccount && (
        <AdminPasswordResetModal
          account={passwordModalAccount}
          onClose={() => setPasswordModalAccount(null)}
          onSaved={loadAdminData}
          onNotify={onNotify}
        />
      )}

      {rsvpModal && (
        <AdminRsvpEditModal
          reg={rsvpModal}
          onClose={() => setRsvpModal(null)}
          onSaved={loadAdminData}
          onNotify={onNotify}
        />
      )}

      {eventModal.open && (
        <AdminEventModal
          event={eventModal.event}
          onClose={() => setEventModal({ open: false, event: null })}
          onSaved={loadAdminData}
          onNotify={onNotify}
        />
      )}

      {announcementModal.open && (
        <AdminAnnouncementModal
          announcement={announcementModal.announcement}
          onClose={() => setAnnouncementModal({ open: false, announcement: null })}
          onSaved={loadAdminData}
          onNotify={onNotify}
        />
      )}

      {taskModal && (
        <AdminTaskEditModal
          work={taskModal}
          accounts={overview?.registeredAccounts ?? []}
          onClose={() => setTaskModal(null)}
          onSaved={loadAdminData}
          onNotify={onNotify}
        />
      )}

      {confirmState && (
        <AdminConfirmModal
          title={confirmState.title}
          description={confirmState.description}
          confirmLabel={confirmState.confirmLabel}
          danger={confirmState.danger ?? true}
          busy={confirmBusy}
          onConfirm={executeConfirm}
          onCancel={() => setConfirmState(null)}
        />
      )}

      {launchModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#0B101B]/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setLaunchModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Website Launch Timer & Fireworks Pop-up"
        >
          <div
            className="w-full max-w-2xl bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-xl shadow-2xl p-6 space-y-5 max-h-[90vh] overflow-y-auto font-ui-sans"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#DFDCD2] dark:border-[#1E2638]">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#1D5CE5]/10 border border-[#1D5CE5]/30 flex items-center justify-center shrink-0">
                  <Rocket className="w-5 h-5 text-[#1D5CE5]" />
                </div>
                <div>
                  <h3 className="font-display text-base font-semibold text-[#141824] dark:text-[#F5F3EB]">
                    Launch Timer &amp; Fireworks Pop-up
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-[#9CA3AF]">
                    Set a countdown timer to lock the site for visitors, then blast fireworks and open with the intro video.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLaunchModalOpen(false)}
                className="px-2.5 py-1 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] text-xs font-medium text-slate-600 dark:text-[#9CA3AF] hover:text-[#141824] dark:hover:text-[#F5F3EB]"
              >
                Close
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Launch Title
                </label>
                <input
                  type="text"
                  value={launchTitle}
                  onChange={(e) => setLaunchTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Celebration Subtitle
                </label>
                <input
                  type="text"
                  value={launchSubtitle}
                  onChange={(e) => setLaunchSubtitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                />
              </div>
            </div>

            <div className="p-4 rounded-lg bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#141824] dark:text-[#F5F3EB]">
                  Countdown Timer
                </span>
                <span className="text-xs font-semibold text-[#1D5CE5]">
                  Status:{' '}
                  {launchState?.status === 'counting'
                    ? 'Countdown Running'
                    : launchState?.status === 'launched'
                      ? 'Launched'
                      : 'Idle'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {[
                  { label: '10 sec', sec: 10 },
                  { label: '30 sec', sec: 30 },
                  { label: '1 min', sec: 60 },
                  { label: '5 min', sec: 300 },
                  { label: '15 min', sec: 900 },
                  { label: '1 hour', sec: 3600 },
                ].map((preset) => (
                  <button
                    key={preset.sec}
                    type="button"
                    onClick={() => {
                      setLaunchSeconds(preset.sec);
                      setLaunchTargetAt('');
                    }}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                      launchSeconds === preset.sec && !launchTargetAt
                        ? 'bg-[#1D5CE5] border-[#1D5CE5] text-white'
                        : 'bg-white dark:bg-[#0F1624] border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <div className="flex items-center gap-1.5">
                  <label className="text-xs text-slate-600 dark:text-[#9CA3AF]">Custom (sec):</label>
                  <input
                    type="number"
                    min={3}
                    max={2592000}
                    value={launchSeconds}
                    onChange={(e) => {
                      setLaunchSeconds(Math.max(3, Number(e.target.value) || 10));
                      setLaunchTargetAt('');
                    }}
                    className="w-24 px-2.5 py-1.5 text-xs font-mono rounded-md bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <label className="text-xs text-slate-600 dark:text-[#9CA3AF]">or Target Time:</label>
                  <input
                    type="datetime-local"
                    value={launchTargetAt}
                    onChange={(e) => setLaunchTargetAt(e.target.value)}
                    className="px-2.5 py-1.5 text-xs rounded-md bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={launchBusy}
                onClick={async () => {
                  await handleLaunchAction('start');
                  setLaunchModalOpen(false);
                }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-xs font-semibold disabled:opacity-60"
              >
                <Rocket className="w-3.5 h-3.5" />
                <span>{launchBusy ? 'Starting...' : `Start ${launchTargetAt ? 'Scheduled' : `${launchSeconds}s`} Timer`}</span>
              </button>
              <button
                type="button"
                disabled={launchBusy}
                onClick={async () => {
                  await handleLaunchAction('launch_now');
                  setLaunchModalOpen(false);
                }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#34A853] hover:bg-[#2B8A44] text-white text-xs font-semibold disabled:opacity-60"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Blast Fireworks Now</span>
              </button>
              <button
                type="button"
                disabled={launchBusy}
                onClick={() => handleLaunchAction('reset')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[#DFDCD2] dark:border-[#1E2638] text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1E1E26] disabled:opacity-60"
              >
                <Trash2 className="w-3.5 h-3.5 text-[#EA4335]" />
                <span>Reset / Hide Timer</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
