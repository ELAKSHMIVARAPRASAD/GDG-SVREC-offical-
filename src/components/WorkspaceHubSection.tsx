import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  LogOut,
  Mail,
  RefreshCw,
  Send,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  googleSignIn,
  googleSignOut,
  initGoogleAuth,
  subscribeWorkspaceToken,
  syncAdminLogToFirestore,
} from '../lib/firebase';
import {
  createEventRegistrationForm,
  exportRowsToGoogleSheet,
  fetchGoogleFormSummary,
  listRecentGmailMessages,
  readGoogleSheetPreview,
  sendChapterEmail,
} from '../lib/workspace';
import type {
  CreatedGoogleForm,
  CreatedGoogleSheet,
  GmailMessagePreview,
  GoogleFormSummary,
  GoogleSheetPreview,
} from '../lib/workspace';
import type { AdminOverviewResponse } from '../types';
import { GoogleSignInButton } from './GoogleSignInButton';

interface WorkspaceHubSectionProps {
  overview: AdminOverviewResponse | null;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

type WorkspaceToolTab = 'forms' | 'sheets' | 'gmail';

interface PendingConfirmAction {
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => Promise<void>;
}

export function WorkspaceHubSection({ overview, onNotify }: WorkspaceHubSectionProps) {
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [toolTab, setToolTab] = useState<WorkspaceToolTab>('forms');
  const [busy, setBusy] = useState(false);

  // Forms state
  const [selectedEventId, setSelectedEventId] = useState<string>('');
  const [createdForm, setCreatedForm] = useState<CreatedGoogleForm | null>(null);
  const [inspectFormInput, setInspectFormInput] = useState('');
  const [formSummary, setFormSummary] = useState<GoogleFormSummary | null>(null);

  // Sheets state
  const [createdSheet, setCreatedSheet] = useState<CreatedGoogleSheet | null>(null);
  const [inspectSheetInput, setInspectSheetInput] = useState('');
  const [sheetPreview, setSheetPreview] = useState<GoogleSheetPreview | null>(null);

  // Gmail state
  const [mailTo, setMailTo] = useState('');
  const [mailSubject, setMailSubject] = useState('GDG ON CAMPUS-SVREC — Event Update');
  const [mailBody, setMailBody] = useState(
    'Hello,\n\nThank you for registering with GDG ON CAMPUS-SVREC (SVR Engineering College, Nandyal). Please bring your student ID card and confirmation slip to the venue.\n\nWarm regards,\nGDG ON CAMPUS-SVREC Organizers'
  );
  const [recentMessages, setRecentMessages] = useState<GmailMessagePreview[]>([]);
  const [loadingMail, setLoadingMail] = useState(false);

  // Mandatory explicit confirmation dialog for every mutating/sending Workspace API action
  const [confirmAction, setConfirmAction] = useState<PendingConfirmAction | null>(null);

  useEffect(() => {
    const unsubAuth = initGoogleAuth((u) => setGoogleUser(u));
    const unsubToken = subscribeWorkspaceToken((tok) => setAccessToken(tok));
    return () => {
      unsubAuth();
      unsubToken();
    };
  }, []);

  useEffect(() => {
    if (!selectedEventId && overview?.eventsSummary?.[0]?.id) {
      setSelectedEventId(overview.eventsSummary[0].id);
    }
  }, [overview?.eventsSummary, selectedEventId]);

  useEffect(() => {
    if (!confirmAction) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !busy) {
        setConfirmAction(null);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmAction, busy]);

  async function handleConnectGoogle() {
    setBusy(true);
    try {
      const { user, accessToken: token } = await googleSignIn();
      if (token) {
        onNotify(`Connected Google Workspace as ${user.email ?? user.displayName}.`);
      } else {
        onNotify(
          'Signed in with Google, but Workspace permissions were not granted. Please try again.',
          'error'
        );
      }
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to sign in with Google.',
        'error'
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleDisconnectGoogle() {
    setBusy(true);
    try {
      await googleSignOut();
      setFormSummary(null);
      setSheetPreview(null);
      setRecentMessages([]);
      onNotify('Disconnected Google Workspace session.');
    } finally {
      setBusy(false);
    }
  }

  function requestCreateGoogleForm() {
    const evt = overview?.eventsSummary.find((e) => e.id === selectedEventId);
    if (!evt) {
      onNotify('Select an event first to generate a live Google Form.', 'error');
      return;
    }

    setConfirmAction({
      title: 'Create Live Google Form',
      description: `This will create a new Google Form titled "${evt.title} — GDG ON CAMPUS-SVREC Registration" in your Google Drive with student registration questions (Full Name, Roll Number, 10-Digit Mobile, Department).`,
      confirmLabel: 'Create Google Form',
      onConfirm: async () => {
        const result = await createEventRegistrationForm({
          title: evt.title,
          date: evt.date,
          venue: evt.venue,
          domain: evt.domain,
        });
        setCreatedForm(result);
        setInspectFormInput(result.formId);
        await syncAdminLogToFirestore(
          'Workspace',
          `Created Google Form '${result.title}' (${result.formId})`
        ).catch(() => {});
        onNotify('Live Google Form created in your Google Workspace.');
      },
    });
  }

  async function handleInspectForm(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const summary = await fetchGoogleFormSummary(inspectFormInput);
      setFormSummary(summary);
      onNotify(`Loaded form "${summary.title}" (${summary.responseCount} responses).`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to read Google Form.', 'error');
    } finally {
      setBusy(false);
    }
  }

  function requestExportToGoogleSheets(kind: 'registrations' | 'members') {
    if (!overview) return;

    const isRegs = kind === 'registrations';
    const title = isRegs
      ? `GDG ON CAMPUS-SVREC Event Registrations — ${new Date().toISOString().slice(0, 10)}`
      : `GDG ON CAMPUS-SVREC Registered Members — ${new Date().toISOString().slice(0, 10)}`;
    const count = isRegs
      ? overview.eventRegistrations.length
      : overview.registeredAccounts.length;

    setConfirmAction({
      title: isRegs
        ? 'Export Event Registrations to Google Sheets'
        : 'Export Registered Members to Google Sheets',
      description: `This will create a new Google Sheet named "${title}" in your Google Drive and write ${count} row(s) of chapter data.`,
      confirmLabel: 'Create & Export Sheet',
      onConfirm: async () => {
        const result = isRegs
          ? await exportRowsToGoogleSheet({
              title,
              headers: [
                'Registration ID',
                'Event Title',
                'Event Date',
                'Attendee Name',
                'Roll Number',
                'Phone',
                'Email',
                'Department',
                'Approval Status',
                'Registered At',
              ],
              rows: overview.eventRegistrations.map((r) => [
                r.id,
                r.eventTitle,
                r.eventDate,
                r.attendeeName,
                r.rollNumber || '—',
                r.phone || '—',
                r.attendeeEmail,
                r.department,
                r.approvalStatus,
                r.registeredAt,
              ]),
            })
          : await exportRowsToGoogleSheet({
              title,
              headers: [
                'Member ID',
                'Name',
                'Email',
                'Role',
                'Domain',
                'Department',
                'Year',
                'Joined',
              ],
              rows: overview.registeredAccounts.map((a) => [
                a.id,
                a.name,
                a.email,
                a.title,
                a.domain,
                a.department,
                a.year,
                a.joinedAt,
              ]),
            });
        setCreatedSheet(result);
        setInspectSheetInput(result.spreadsheetId);
        await syncAdminLogToFirestore(
          'Workspace',
          `Exported ${result.rowsWritten} row(s) to Google Sheet '${result.title}'`
        ).catch(() => {});
        onNotify(`Exported ${result.rowsWritten} row(s) to Google Sheets.`);
      },
    });
  }

  async function handleInspectSheet(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const preview = await readGoogleSheetPreview(inspectSheetInput);
      setSheetPreview(preview);
      onNotify(`Loaded sheet "${preview.title}" (${preview.sheetName}).`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to read Google Sheet.', 'error');
    } finally {
      setBusy(false);
    }
  }

  function requestSendGmail(e: React.FormEvent) {
    e.preventDefault();
    const to = mailTo.trim();
    const subject = mailSubject.trim();
    const body = mailBody.trim();
    if (!to || !subject || !body) {
      onNotify('Recipient email, subject, and message body are required.', 'error');
      return;
    }

    setConfirmAction({
      title: 'Confirm Sending Email via Gmail',
      description: `Send an email from ${googleUser?.email || 'your connected Google account'} to "${to}" with subject "${subject}"?`,
      confirmLabel: 'Send Email',
      onConfirm: async () => {
        await sendChapterEmail({ to, subject, body });
        await syncAdminLogToFirestore(
          'Workspace',
          `Sent Gmail update to ${to}: "${subject}"`
        ).catch(() => {});
        onNotify(`Email sent to ${to} via Gmail.`);
      },
    });
  }

  async function handleLoadRecentGmail() {
    setLoadingMail(true);
    try {
      const msgs = await listRecentGmailMessages(6);
      setRecentMessages(msgs);
      onNotify(`Loaded ${msgs.length} recent Gmail message(s).`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to read Gmail inbox.', 'error');
    } finally {
      setLoadingMail(false);
    }
  }

  async function executePendingConfirmation() {
    if (!confirmAction) return;
    setBusy(true);
    try {
      await confirmAction.onConfirm();
      setConfirmAction(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Workspace operation failed.', 'error');
    } finally {
      setBusy(false);
    }
  }

  const isConnected = Boolean(googleUser && accessToken);

  return (
    <div className="p-6 space-y-6">
      {/* Connection Banner */}
      <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Google Workspace Integration (Forms · Sheets · Gmail)
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {isConnected
              ? `Connected as ${googleUser?.email ?? googleUser?.displayName}. OAuth access token is kept in memory only for this session.`
              : 'Sign in with your official @svrec.ac.in Google account to create live event Google Forms, export registrations to Google Sheets, and send attendee confirmations via Gmail.'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isConnected ? (
            <button
              type="button"
              disabled={busy}
              onClick={handleDisconnectGoogle}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-[#EA4335] hover:bg-[#EA4335]/10 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Disconnect Google</span>
            </button>
          ) : (
            <GoogleSignInButton
              onClick={handleConnectGoogle}
              disabled={busy}
              label={googleUser ? 'Reconnect Google Workspace' : 'Sign in with Google'}
            />
          )}
        </div>
      </div>

      {/* Workspace Tool Switcher */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        <button
          type="button"
          onClick={() => setToolTab('forms')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors ${
            toolTab === 'forms'
              ? 'bg-[#1A73E8] text-white'
              : 'bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          <span>Google Forms</span>
        </button>
        <button
          type="button"
          onClick={() => setToolTab('sheets')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors ${
            toolTab === 'sheets'
              ? 'bg-[#34A853] text-white'
              : 'bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
          }`}
        >
          <FileSpreadsheet className="w-3.5 h-3.5" />
          <span>Google Sheets</span>
        </button>
        <button
          type="button"
          onClick={() => setToolTab('gmail')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors ${
            toolTab === 'gmail'
              ? 'bg-[#EA4335] text-white'
              : 'bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
          }`}
        >
          <Mail className="w-3.5 h-3.5" />
          <span>Gmail</span>
        </button>
      </div>

      {/* GOOGLE FORMS PANEL */}
      {toolTab === 'forms' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div>
              <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Create Live Event Registration Form
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                Generate a real Google Form pre-populated with SVREC student fields (Full Name,
                Roll Number, 10-Digit Mobile, Department) ready to share on WhatsApp.
              </p>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Select Campus Event
              </label>
              <select
                value={selectedEventId}
                onChange={(e) => setSelectedEventId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              >
                {(overview?.eventsSummary ?? []).map((evt) => (
                  <option key={evt.id} value={evt.id}>
                    {evt.title} ({evt.date})
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              disabled={!isConnected || busy || !selectedEventId}
              onClick={requestCreateGoogleForm}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1A73E8] hover:bg-[#1557B0] disabled:opacity-50 text-white text-xs font-medium transition-colors"
            >
              <FileText className="w-4 h-4" />
              <span>Create Live Google Form</span>
            </button>

            {createdForm && (
              <div className="p-3.5 rounded-lg bg-[#34A853]/10 border border-[#34A853]/30 space-y-2 text-xs">
                <div className="flex items-center gap-1.5 font-semibold text-[#1E8E3E] dark:text-[#34A853]">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{createdForm.title}</span>
                </div>
                <div className="flex flex-wrap gap-3 pt-1">
                  <a
                    href={createdForm.responderUri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#1A73E8] font-medium hover:underline"
                  >
                    <span>Open Student Form</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  <a
                    href={createdForm.editUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-300 font-medium hover:underline"
                  >
                    <span>Edit in Google Forms</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            )}
          </div>

          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div>
              <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Inspect Form &amp; Live Responses
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                Paste any Google Form URL or Form ID you own to view live response counts and recent
                submissions.
              </p>
            </div>

            <form onSubmit={handleInspectForm} className="flex gap-2">
              <input
                type="text"
                value={inspectFormInput}
                onChange={(e) => setInspectFormInput(e.target.value)}
                placeholder="Google Form URL or Form ID"
                className="flex-1 px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={!isConnected || busy || !inspectFormInput.trim()}
                className="px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 disabled:opacity-50 text-xs font-medium whitespace-nowrap"
              >
                Load Responses
              </button>
            </form>

            {formSummary && (
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {formSummary.title}
                  </span>
                  <span className="font-mono text-slate-600 dark:text-slate-300">
                    {formSummary.responseCount} responses · {formSummary.questionCount} questions
                  </span>
                </div>
                {formSummary.recentResponses.length === 0 ? (
                  <p className="text-slate-500 dark:text-slate-400">
                    No responses submitted to this form yet.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-48 overflow-y-auto">
                    {formSummary.recentResponses.map((r) => (
                      <div
                        key={r.responseId}
                        className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                      >
                        <div className="text-slate-800 dark:text-slate-200 font-medium">
                          {r.answersPreview.join(' · ') || 'Submitted response'}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {r.respondentEmail || 'Anonymous'} · {r.submittedAt.slice(0, 16).replace('T', ' ')}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* GOOGLE SHEETS PANEL */}
      {toolTab === 'sheets' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div>
              <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Export Chapter Records to Google Sheets
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                Create a live Google Sheet in your Drive with all event sign-ups (including Roll
                Numbers and Mobile Numbers) or registered chapter members.
              </p>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                disabled={!isConnected || busy || !overview}
                onClick={() => requestExportToGoogleSheets('registrations')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#34A853] hover:bg-[#2B8A44] disabled:opacity-50 text-white text-xs font-medium transition-colors"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>
                  Export Event Sign-Ups ({overview?.eventRegistrations.length ?? 0})
                </span>
              </button>
              <button
                type="button"
                disabled={!isConnected || busy || !overview}
                onClick={() => requestExportToGoogleSheets('members')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-slate-800 dark:text-slate-100 text-xs font-medium transition-colors"
              >
                <FileSpreadsheet className="w-4 h-4 text-[#1A73E8]" />
                <span>
                  Export Registered Members ({overview?.registeredAccounts.length ?? 0})
                </span>
              </button>
            </div>

            {createdSheet && (
              <div className="p-3.5 rounded-lg bg-[#34A853]/10 border border-[#34A853]/30 space-y-1.5 text-xs">
                <div className="flex items-center gap-1.5 font-semibold text-[#1E8E3E] dark:text-[#34A853]">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{createdSheet.title}</span>
                </div>
                <p className="text-slate-600 dark:text-slate-300">
                  Wrote {createdSheet.rowsWritten} row(s) into tab &ldquo;{createdSheet.sheetName}&rdquo;.
                </p>
                <a
                  href={createdSheet.spreadsheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#1A73E8] font-medium hover:underline pt-1"
                >
                  <span>Open in Google Sheets</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            )}
          </div>

          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div>
              <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Preview Existing Google Sheet
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                Paste a Google Sheets URL or Spreadsheet ID to preview its first worksheet directly
                inside Admin Control.
              </p>
            </div>

            <form onSubmit={handleInspectSheet} className="flex gap-2">
              <input
                type="text"
                value={inspectSheetInput}
                onChange={(e) => setInspectSheetInput(e.target.value)}
                placeholder="Google Sheet URL or Spreadsheet ID"
                className="flex-1 px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={!isConnected || busy || !inspectSheetInput.trim()}
                className="px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 disabled:opacity-50 text-xs font-medium whitespace-nowrap"
              >
                Load Preview
              </button>
            </form>

            {sheetPreview && (
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {sheetPreview.title} — <span className="text-slate-500">{sheetPreview.sheetName}</span>
                </div>
                <div className="overflow-x-auto max-h-52 border border-slate-200 dark:border-slate-800 rounded-lg">
                  <table className="w-full text-left border-collapse text-xs">
                    <tbody>
                      {sheetPreview.rows.map((row, idx) => (
                        <tr
                          key={idx}
                          className={
                            idx === 0
                              ? 'bg-slate-100 dark:bg-slate-900 font-semibold'
                              : 'border-t border-slate-200 dark:border-slate-800'
                          }
                        >
                          {row.map((cell, cIdx) => (
                            <td key={cIdx} className="px-2.5 py-1.5 whitespace-nowrap">
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* GMAIL PANEL */}
      {toolTab === 'gmail' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={requestSendGmail}
            className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3.5"
          >
            <div>
              <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Send Event Confirmation or Update via Gmail
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                Pick a registered attendee or enter an email address to send an official GDG ON CAMPUS-SVREC
                confirmation email.
              </p>
            </div>

            {overview && overview.eventRegistrations.length > 0 && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Quick Fill from Recent Event Sign-Ups
                </label>
                <select
                  value=""
                  onChange={(e) => {
                    const reg = overview.eventRegistrations.find((r) => r.id === e.target.value);
                    if (!reg) return;
                    setMailTo(reg.attendeeEmail);
                    setMailSubject(`Seat Confirmed: ${reg.eventTitle} — GDG ON CAMPUS-SVREC`);
                    setMailBody(
                      `Hi ${reg.attendeeName},\n\nYour registration (${reg.id}) for ${reg.eventTitle} on ${reg.eventDate} at ${reg.eventVenue} has been reviewed by GDG ON CAMPUS-SVREC.\n\nRoll Number: ${reg.rollNumber || 'Provided at check-in'}\nDepartment: ${reg.department}\n\nSee you at the event!\nGDG ON CAMPUS-SVREC Organizers`
                    );
                  }}
                  className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                >
                  <option value="">Choose an attendee to pre-fill...</option>
                  {overview.eventRegistrations.slice(0, 20).map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.attendeeName} ({r.attendeeEmail}) — {r.eventTitle}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Recipient Email
              </label>
              <input
                type="email"
                required
                value={mailTo}
                onChange={(e) => setMailTo(e.target.value)}
                placeholder="student@svrec.ac.in"
                className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Subject
              </label>
              <input
                type="text"
                required
                value={mailSubject}
                onChange={(e) => setMailSubject(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Message
              </label>
              <textarea
                rows={5}
                required
                value={mailBody}
                onChange={(e) => setMailBody(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              />
            </div>

            <button
              type="submit"
              disabled={!isConnected || busy}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1A73E8] hover:bg-[#1557B0] disabled:opacity-50 text-white text-xs font-medium transition-colors"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Review &amp; Send via Gmail</span>
            </button>
          </form>

          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Recent Gmail Activity
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  Check recent messages in your connected organizer inbox.
                </p>
              </div>
              <button
                type="button"
                disabled={!isConnected || loadingMail}
                onClick={handleLoadRecentGmail}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingMail ? 'animate-spin' : ''}`} />
                <span>Refresh Inbox</span>
              </button>
            </div>

            {recentMessages.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                Click &ldquo;Refresh Inbox&rdquo; after connecting Google Workspace to load recent
                messages.
              </p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-72 overflow-y-auto">
                {recentMessages.map((msg) => (
                  <div key={msg.id} className="py-3 first:pt-0 space-y-1">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {msg.subject}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {msg.from}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                      {msg.snippet}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Mandatory Custom Confirmation Modal before any Workspace mutation/send */}
      {confirmAction && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="workspace-confirm-title"
          onClick={() => !busy && setConfirmAction(null)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-[#1A73E8]" />
                <h3
                  id="workspace-confirm-title"
                  className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100"
                >
                  {confirmAction.title}
                </h3>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmAction(null)}
                aria-label="Cancel action"
                className="p-1 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-5">
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {confirmAction.description}
              </p>
              <div className="flex justify-end gap-2.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmAction(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={executePendingConfirmation}
                  className="px-4 py-2 rounded-lg bg-[#1A73E8] hover:bg-[#1557B0] disabled:opacity-50 text-white text-xs font-medium transition-colors"
                >
                  {busy ? 'Working...' : confirmAction.confirmLabel}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
