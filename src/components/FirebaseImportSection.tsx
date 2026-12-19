import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  CloudDownload,
  CloudUpload,
  Database,
  Download,
  ExternalLink,
  FileUp,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import {
  auth,
  ensureAdminDocInFirestore,
  exportAllAppDataToFirestore,
  googleSignIn,
  initGoogleAuth,
  pullDataFromFirestore,
} from '../lib/firebase';
import type {
  AdminOverviewResponse,
  Announcement,
  CampusEvent,
  GalleryItem,
  Member,
  ResourceItem,
  Task,
  MeetingSummary,
  CalendarItem,
  WorkPermissionMember,
} from '../types';

interface FirebaseImportSectionProps {
  overview: AdminOverviewResponse | null;
  onRefresh: () => Promise<void>;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

export function FirebaseImportSection({
  overview,
  onRefresh,
  onNotify,
}: FirebaseImportSectionProps) {
  const [fbEmail, setFbEmail] = useState<string | null>(auth.currentUser?.email ?? null);
  const [fbUid, setFbUid] = useState<string | null>(auth.currentUser?.uid ?? null);
  const [adminVerified, setAdminVerified] = useState(false);

  const [jsonInput, setJsonInput] = useState('');
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [syncAfterImport, setSyncAfterImport] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [liveFirestore, setLiveFirestore] = useState<{
    events: Partial<CampusEvent>[];
    meetings: unknown[];
    calendar: unknown[];
    tasks: unknown[];
    members?: unknown[];
  } | null>(null);

  async function ensureFirebaseConnected(): Promise<void> {
    if (fbEmail && adminVerified) return;
    if (!fbEmail) {
      await googleSignIn('lvprasaderva@gmail.com');
    }
    const res = await ensureAdminDocInFirestore();
    setFbEmail(res.email);
    setFbUid(res.uid);
    setAdminVerified(res.adminDocActive);
  }

  async function handleInspectFirestore() {
    setBusy('inspect');
    try {
      await ensureFirebaseConnected();
      const pulled = await pullDataFromFirestore();
      setLiveFirestore(pulled);
      onNotify(
        `Loaded live Firestore data: ${pulled.events.length} events, ${pulled.calendar.length} roadmap items, ${pulled.meetings.length} meetings, ${pulled.tasks.length} tasks.`
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Connect your verified Admin Google account to view Firestore data.',
        'error'
      );
    } finally {
      setBusy(null);
    }
  }

  useEffect(() => {
    const unsub = initGoogleAuth((u) => {
      setFbEmail(u?.email ?? null);
      setFbUid(u?.uid ?? null);
      if (!u) setAdminVerified(false);
    });
    return unsub;
  }, []);

  async function handleConnectFirebaseAdmin() {
    setBusy('connect');
    try {
      await googleSignIn('lvprasaderva@gmail.com');
      const res = await ensureAdminDocInFirestore();
      setFbEmail(res.email);
      setFbUid(res.uid);
      setAdminVerified(res.adminDocActive);
      onNotify(`Firebase Admin access verified for ${res.email}.`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to verify Firebase Admin access.',
        'error'
      );
    } finally {
      setBusy(null);
    }
  }

  async function handleVerifyAdminDoc() {
    setBusy('verify');
    try {
      const res = await ensureAdminDocInFirestore();
      setAdminVerified(res.adminDocActive);
      onNotify(`Firestore /admins/${res.uid} record is active.`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to register Firestore admin record.',
        'error'
      );
    } finally {
      setBusy(null);
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      JSON.parse(text);
      setJsonInput(text);
      onNotify(`Loaded ${file.name}. Click "Import Data" to apply.`);
    } catch {
      onNotify('Selected file is not valid JSON.', 'error');
    }
  }

  async function handleImportJson() {
    if (!jsonInput.trim()) {
      onNotify('Paste JSON data or upload a .json file first.', 'error');
      return;
    }
    setBusy('import');
    try {
      const parsed = JSON.parse(jsonInput) as Record<string, unknown>;
      const res = await apiRequest<{
        ok: boolean;
        mode: string;
        imported: Record<string, number>;
      }>('/api/admin/database/import', {
        method: 'POST',
        body: JSON.stringify({ data: parsed, mode: importMode }),
      });

      const summary = Object.entries(res.imported)
        .filter(([, count]) => count > 0)
        .map(([k, count]) => `${k}: ${count}`)
        .join(', ');

      if (syncAfterImport && auth.currentUser?.emailVerified) {
        await handlePushToFirestore(true);
      }

      await onRefresh();
      onNotify(summary ? `Imported (${summary}).` : 'Import completed.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to import JSON data.', 'error');
    } finally {
      setBusy(null);
    }
  }

  async function handlePushToFirestore(silent = false) {
    setBusy('push');
    try {
      await ensureFirebaseConnected();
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
          `Exported all data to Firestore: ${res.profilesSynced} profiles, ${res.eventsSynced} events, ${res.permissionsSynced} permissions, ${res.allotmentsSynced} tasks, ${res.meetingsSynced} meetings, ${res.roadmapSynced} calendar, ${res.announcementsSynced} notices, ${res.gallerySynced} gallery, ${res.resourcesSynced} resources.`
        );
      }
    } catch (err) {
      if (!silent) {
        onNotify(
          err instanceof Error ? err.message : 'Failed to export data to Firestore.',
          'error'
        );
      }
    } finally {
      setBusy(null);
    }
  }

  async function handleExportFirestoreToJson() {
    setBusy('export-fs');
    try {
      await ensureFirebaseConnected();
      const pulled = await pullDataFromFirestore();
      const blob = new Blob([JSON.stringify(pulled, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `gdg-svrec-firestore-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      onNotify('Exported live Firestore collections to JSON file.');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Connect Firebase Admin first to export Firestore data.',
        'error'
      );
    } finally {
      setBusy(null);
    }
  }

  async function handlePullFromFirestore() {
    setBusy('pull');
    try {
      await ensureFirebaseConnected();
      const pulled = await pullDataFromFirestore();
      const res = await apiRequest<{
        ok: boolean;
        imported: Record<string, number>;
      }>('/api/admin/database/import', {
        method: 'POST',
        body: JSON.stringify({ data: pulled, mode: importMode }),
      });
      await onRefresh();
      onNotify(
        `Imported from Firestore — Events: ${res.imported.events ?? 0}, Calendar: ${res.imported.calendar ?? 0}, Tasks: ${res.imported.tasks ?? 0}, Meetings: ${res.imported.meetings ?? 0}.`
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to pull data from Firestore.',
        'error'
      );
    } finally {
      setBusy(null);
    }
  }

  async function handleExportJson() {
    setBusy('export');
    try {
      const data = await apiRequest<Record<string, unknown>>('/api/admin/database/export');
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `gdg-svrec-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      onNotify('Database backup JSON downloaded.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to export database.', 'error');
    } finally {
      setBusy(null);
    }
  }

  async function handleResetDatabase() {
    setBusy('reset');
    try {
      await apiRequest('/api/admin/database/reset', { method: 'POST' });
      setConfirmReset(false);
      setJsonInput('');
      await onRefresh();
      onNotify('Database cleared. Ready for fresh data import.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to reset database.', 'error');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* 1. Firebase Admin Access */}
      <div className="bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-[14px] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#141824] dark:text-[#F5F3EB]">
              <ShieldCheck className="w-4 h-4 text-[#1D5CE5]" />
              <span>Firebase Admin Access &amp; Firestore Control</span>
            </div>
            <p className="text-xs text-[#5C606B] dark:text-[#9CA3AF]">
              Connect your verified <span className="font-mono">@svrec.ac.in</span> Google account
              (e.g. <span className="font-mono">25am1a3134@svrec.ac.in</span>) to unlock direct
              Firestore read/write and data import.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleConnectFirebaseAdmin}
              disabled={busy !== null}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-xs font-medium transition-colors disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busy === 'connect' ? 'animate-spin' : ''}`} />
              <span>{fbEmail ? 'Switch Google Account' : 'Connect Firebase Admin'}</span>
            </button>
            {fbEmail && (
              <button
                type="button"
                onClick={handleVerifyAdminDoc}
                disabled={busy !== null}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[#DFDCD2] dark:border-[#1E2638] bg-[#F5F3EB] dark:bg-[#0B101B] text-[#141824] dark:text-[#F5F3EB] text-xs font-medium hover:border-[#1D5CE5]/50 disabled:opacity-60"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-[#34A853]" />
                <span>Verify /admins/{fbUid?.slice(0, 6)}…</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="p-3 rounded-[12px] bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638]">
            <div className="text-[#5C606B] dark:text-[#9CA3AF]">Connected Account</div>
            <div className="mt-1 font-mono text-[#141824] dark:text-[#F5F3EB] truncate">
              {fbEmail || 'Not connected'}
            </div>
          </div>
          <div className="p-3 rounded-[12px] bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638]">
            <div className="text-[#5C606B] dark:text-[#9CA3AF]">Firebase UID</div>
            <div className="mt-1 font-mono text-[#141824] dark:text-[#F5F3EB] truncate">
              {fbUid || '—'}
            </div>
          </div>
          <div className="p-3 rounded-[12px] bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638]">
            <div className="text-[#5C606B] dark:text-[#9CA3AF]">Firestore Admin Record</div>
            <div className="mt-1 font-medium text-[#141824] dark:text-[#F5F3EB]">
              {adminVerified ? 'Active (/admins)' : fbEmail ? 'Ready to verify' : 'Sign in required'}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => handlePushToFirestore(false)}
            disabled={busy !== null}
            className="btn-sheen inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#0F1624] dark:bg-[#1D5CE5] text-white text-xs font-medium hover:opacity-90 disabled:opacity-60"
          >
            <CloudUpload className="w-3.5 h-3.5" />
            <span>{busy === 'push' ? 'Exporting to Firestore...' : 'Export All App Data → Firestore'}</span>
          </button>
          <button
            type="button"
            onClick={handleExportFirestoreToJson}
            disabled={busy !== null}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[#DFDCD2] dark:border-[#1E2638] bg-white dark:bg-[#0B101B] text-[#141824] dark:text-[#F5F3EB] text-xs font-medium hover:border-[#1D5CE5]/50 disabled:opacity-60"
          >
            <Download className="w-3.5 h-3.5 text-[#34A853]" />
            <span>{busy === 'export-fs' ? 'Downloading...' : 'Export Firestore → JSON'}</span>
          </button>
          <button
            type="button"
            onClick={handlePullFromFirestore}
            disabled={busy !== null}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[#DFDCD2] dark:border-[#1E2638] bg-white dark:bg-[#0B101B] text-[#141824] dark:text-[#F5F3EB] text-xs font-medium hover:border-[#1D5CE5]/50 disabled:opacity-60"
          >
            <CloudDownload className="w-3.5 h-3.5 text-[#1D5CE5]" />
            <span>Import from Firestore → App</span>
          </button>
          <a
            href="https://console.firebase.google.com/project/valid-grin-9klwk/firestore/databases/ai-studio-gdgoncampussvrec-7b6981f2-1588-4e55-a808-be2871488771/data"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[#DFDCD2] dark:border-[#1E2638] bg-[#F5F3EB] dark:bg-[#0B101B] text-[#141824] dark:text-[#F5F3EB] text-xs font-medium hover:border-[#1D5CE5]/50"
          >
            <ExternalLink className="w-3.5 h-3.5 text-[#FABB05]" />
            <span>Open Firebase Console</span>
          </a>
          <button
            type="button"
            onClick={handleInspectFirestore}
            disabled={busy !== null}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[#1D5CE5]/40 bg-[#1D5CE5]/10 text-[#1D5CE5] text-xs font-medium hover:bg-[#1D5CE5]/15 disabled:opacity-60"
          >
            <Database className="w-3.5 h-3.5" />
            <span>{busy === 'inspect' ? 'Loading...' : 'View Live Firestore Data'}</span>
          </button>
        </div>

        {liveFirestore && (
          <div className="mt-3 p-4 rounded-[12px] bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#141824] dark:text-[#F5F3EB]">
                Live Firestore Collections (Connected)
              </span>
              <span className="font-mono text-[#5C606B] dark:text-[#9CA3AF]">
                Events: {liveFirestore.events.length} · Roadmap: {liveFirestore.calendar.length} ·
                Meetings: {liveFirestore.meetings.length} · Tasks: {liveFirestore.tasks.length}
              </span>
            </div>
            <pre className="max-h-56 overflow-auto p-3 rounded-lg bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] font-mono text-[11px] text-[#141824] dark:text-[#F5F3EB]">
              {JSON.stringify(liveFirestore, null, 2)}
            </pre>
          </div>
        )}
      </div>

      {/* 2. JSON Data Import */}
      <div className="bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-[14px] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#141824] dark:text-[#F5F3EB]">
              <FileUp className="w-4 h-4 text-[#34A853]" />
              <span>Import Data (JSON)</span>
            </div>
            <p className="text-xs text-[#5C606B] dark:text-[#9CA3AF]">
              Import <span className="font-mono">events</span>,{' '}
              <span className="font-mono">members</span>,{' '}
              <span className="font-mono">calendar</span>,{' '}
              <span className="font-mono">tasks</span>,{' '}
              <span className="font-mono">meetings</span>,{' '}
              <span className="font-mono">announcements</span>, or{' '}
              <span className="font-mono">resources</span> from a JSON file or paste below.
            </p>
          </div>
          <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[#DFDCD2] dark:border-[#1E2638] bg-[#F5F3EB] dark:bg-[#0B101B] text-xs font-medium text-[#141824] dark:text-[#F5F3EB] cursor-pointer hover:border-[#1D5CE5]/50">
            <FileUp className="w-3.5 h-3.5 text-[#1D5CE5]" />
            <span>Choose .json file</span>
            <input type="file" accept=".json,application/json" onChange={handleFileUpload} className="hidden" />
          </label>
        </div>

        <textarea
          rows={7}
          value={jsonInput}
          onChange={(e) => setJsonInput(e.target.value)}
          placeholder={`{\n  "events": [\n    {\n      "id": "evt-1",\n      "title": "GenAI Workshop",\n      "date": "2026-12-20",\n      "venue": "SVREC Seminar Hall",\n      "domain": "Technical",\n      "capacity": 120\n    }\n  ]\n}`}
          className="w-full p-3.5 rounded-[12px] font-mono text-xs bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB] focus:outline-none focus:border-[#1D5CE5]"
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4 text-xs text-[#5C606B] dark:text-[#9CA3AF]">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="importMode"
                checked={importMode === 'merge'}
                onChange={() => setImportMode('merge')}
              />
              <span>Merge by ID</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="importMode"
                checked={importMode === 'replace'}
                onChange={() => setImportMode('replace')}
              />
              <span>Replace included collections</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={syncAfterImport}
                onChange={(e) => setSyncAfterImport(e.target.checked)}
              />
              <span>Auto-sync to Firestore</span>
            </label>
          </div>

          <button
            type="button"
            onClick={handleImportJson}
            disabled={busy !== null}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-xs font-medium disabled:opacity-60"
          >
            <Database className="w-3.5 h-3.5" />
            <span>{busy === 'import' ? 'Importing...' : 'Import Data'}</span>
          </button>
        </div>
      </div>

      {/* 3. Backup & Start Fresh */}
      <div className="bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-[14px] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-sm font-semibold text-[#141824] dark:text-[#F5F3EB]">
            Database Backup &amp; Fresh Reset
          </div>
          <p className="text-xs text-[#5C606B] dark:text-[#9CA3AF]">
            Current accounts: {overview?.registeredAccounts.length ?? 0} · Events:{' '}
            {overview?.eventsSummary.length ?? 0} · Announcements:{' '}
            {overview?.announcements.length ?? 0}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportJson}
            disabled={busy !== null}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[#DFDCD2] dark:border-[#1E2638] bg-[#F5F3EB] dark:bg-[#0B101B] text-[#141824] dark:text-[#F5F3EB] text-xs font-medium hover:border-[#1D5CE5]/50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export JSON Backup</span>
          </button>

          {confirmReset ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleResetDatabase}
                disabled={busy !== null}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#EA4335] text-white text-xs font-medium"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Confirm Clear All</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-3 py-2 rounded-full border border-[#DFDCD2] dark:border-[#1E2638] text-xs text-[#5C606B]"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[#EA4335]/40 text-[#EA4335] text-xs font-medium hover:bg-[#EA4335]/10"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear Database (Start Fresh)</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
