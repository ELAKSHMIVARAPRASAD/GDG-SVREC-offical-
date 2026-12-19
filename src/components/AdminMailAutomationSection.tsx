import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  Mail,
  MailCheck,
  Megaphone,
  RefreshCw,
  Send,
  Settings2,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import {
  getWorkspaceAccessToken,
  googleSignIn,
  subscribeWorkspaceToken,
} from '../lib/firebase';
import { formatRelativeTime, formatShortDate } from '../lib/format';
import { sendHtmlChapterEmail } from '../lib/workspace';
import type {
  AdminOverviewResponse,
  Domain,
  EmailLogEntry,
  MailAutomationSettings,
  MailCategory,
  MemberTitle,
  PreparedMailItem,
} from '../types';

interface AdminMailAutomationSectionProps {
  overview: AdminOverviewResponse | null;
  adminName: string;
  onRefresh: () => Promise<void>;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

type ComposerMode = 'information' | 'registration_confirmation' | 'certificate';
type AudienceType =
  | 'all_users'
  | 'by_domain'
  | 'by_title'
  | 'event_all'
  | 'event_approved'
  | 'custom';

interface PendingDispatchConfirmation {
  mode: 'batch' | 'queue';
  channel: 'smtp' | 'gmail';
  title: string;
  summaryLabel: string;
  items: PreparedMailItem[];
  payload?: Record<string, unknown>;
}

const CERTIFICATE_TYPES = [
  'Certificate of Participation',
  'Certificate of Completion',
  'Certificate of Appreciation',
  'Winner Certificate — GDG ON CAMPUS-SVREC',
];

const CATEGORY_LABELS: Record<MailCategory, string> = {
  registration_confirmation: 'Registration Confirmation',
  rsvp_status: 'RSVP Decision',
  welcome: 'Welcome Mail',
  information: 'Information Broadcast',
  certificate: 'Certificate Mail',
};

export function AdminMailAutomationSection({
  overview,
  adminName,
  onRefresh,
  onNotify,
}: AdminMailAutomationSectionProps) {
  const [gmailToken, setGmailToken] = useState<string | null>(() =>
    getWorkspaceAccessToken()
  );
  const [connectingGoogle, setConnectingGoogle] = useState(false);

  // Automation rule settings
  const [settings, setSettings] = useState<MailAutomationSettings>(
    overview?.mailSettings ?? {
      autoSendEventConfirmation: true,
      autoSendApprovalEmail: true,
      autoSendWelcomeEmail: true,
      organizationSignature: 'GDG ON CAMPUS-SVREC',
    }
  );
  const [savingSettings, setSavingSettings] = useState(false);

  // Composer state
  const [composerMode, setComposerMode] = useState<ComposerMode>('information');
  const [audience, setAudience] = useState<AudienceType>('all_users');
  const [selectedEventId, setSelectedEventId] = useState<string>(
    overview?.eventsSummary?.[0]?.id ?? ''
  );
  const [domainFilter, setDomainFilter] = useState<Domain>('Technical');
  const [titleFilter, setTitleFilter] = useState<MemberTitle>('Community Member');
  const [customEmails, setCustomEmails] = useState('');

  // Information fields
  const [subject, setSubject] = useState('');
  const [headline, setHeadline] = useState('');
  const [message, setMessage] = useState('');
  const [actionLabel, setActionLabel] = useState('');
  const [actionUrl, setActionUrl] = useState('');

  // Certificate fields
  const [certificateType, setCertificateType] = useState(CERTIFICATE_TYPES[0]);
  const [certificateEventTitle, setCertificateEventTitle] = useState('');
  const [certificateDate, setCertificateDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [issuerName, setIssuerName] = useState(adminName || 'GDG ON CAMPUS-SVREC Organizer');
  const [certificateUrl, setCertificateUrl] = useState('');

  // Delivery channel choice
  const [smtpActive, setSmtpActive] = useState(Boolean(overview?.smtpConfigured));
  const [smtpUser, setSmtpUser] = useState('lvprasaderva@gmail.com');
  const [smtpPass, setSmtpPass] = useState('');
  const [smtpHost, setSmtpHost] = useState('smtp.gmail.com');
  const [smtpPort, setSmtpPort] = useState(465);
  const [showAdvancedSmtp, setShowAdvancedSmtp] = useState(false);
  const [savingSmtp, setSavingSmtp] = useState(false);
  const [testingSmtp, setTestingSmtp] = useState(false);
  const [clearingMailLogs, setClearingMailLogs] = useState(false);
  const [smtpExpanded, setSmtpExpanded] = useState(false);
  const [deliveryChannel, setDeliveryChannel] = useState<'smtp' | 'gmail'>(
    overview?.smtpConfigured ? 'smtp' : 'gmail'
  );

  // Quick Send to All state (simple 1-step broadcast)
  const [quickTarget, setQuickTarget] = useState<string>('all_users');
  const [quickSubject, setQuickSubject] = useState('');
  const [quickMessage, setQuickMessage] = useState('');
  const [quickSending, setQuickSending] = useState(false);

  // Queue & History filters
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'sent' | 'queued' | 'failed'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | MailCategory>('ALL');
  const [previewLog, setPreviewLog] = useState<EmailLogEntry | null>(null);

  // Explicit confirmation dialog, draft preview modal & send progress
  const [preparing, setPreparing] = useState(false);
  const [previewingDraft, setPreviewingDraft] = useState(false);
  const [draftPreview, setDraftPreview] = useState<{
    summaryLabel: string;
    items: PreparedMailItem[];
    index: number;
    payload: Record<string, unknown>;
  } | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<PendingDispatchConfirmation | null>(null);
  const [sending, setSending] = useState(false);
  const [sendProgress, setSendProgress] = useState<{ sent: number; total: number } | null>(null);

  const smtpConfigured = smtpActive || Boolean(overview?.smtpConfigured);

  useEffect(() => {
    setSmtpActive(Boolean(overview?.smtpConfigured));
    if (overview?.smtpConfigured) {
      setDeliveryChannel('smtp');
    }
  }, [overview?.smtpConfigured]);

  useEffect(() => {
    let mounted = true;
    apiRequest<{ configured: boolean; host: string; port: number; user: string }>(
      '/api/admin/mail/smtp-config'
    )
      .then((res) => {
        if (!mounted) return;
        setSmtpActive(res.configured);
        if (res.host) setSmtpHost(res.host);
        if (res.port) setSmtpPort(res.port);
        if (res.user) setSmtpUser(res.user);
      })
      .catch(() => undefined);
    return () => {
      mounted = false;
    };
  }, []);

  async function handleSaveSmtpConfig(e: React.FormEvent) {
    e.preventDefault();
    if (!smtpUser.trim() || !smtpPass.trim()) {
      onNotify('Enter your Gmail address and 16-character App Password.', 'error');
      return;
    }
    setSavingSmtp(true);
    try {
      const res = await apiRequest<{
        ok: boolean;
        smtpConfigured: boolean;
        message: string;
      }>('/api/admin/mail/smtp-config', {
        method: 'POST',
        body: JSON.stringify({
          host: smtpHost.trim() || 'smtp.gmail.com',
          port: Number(smtpPort) || 465,
          user: smtpUser.trim(),
          pass: smtpPass.trim(),
        }),
      });
      setSmtpActive(res.smtpConfigured);
      setDeliveryChannel('smtp');
      setSmtpPass('');
      setSmtpExpanded(false);
      onNotify(res.message, 'success');
      await onRefresh();
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to verify SMTP settings.',
        'error'
      );
    } finally {
      setSavingSmtp(false);
    }
  }

  async function handleClearMailHistory() {
    if (!window.confirm('Clear all automated mail & certificate delivery history?')) return;
    setClearingMailLogs(true);
    try {
      const res = await apiRequest<{ cleared: number }>('/api/admin/history/emails', {
        method: 'DELETE',
      });
      onNotify(`Cleared ${res.cleared} email history record(s).`, 'success');
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to clear email history.', 'error');
    } finally {
      setClearingMailLogs(false);
    }
  }

  async function handleSendTestEmail() {
    setTestingSmtp(true);
    try {
      const res = await apiRequest<{ ok: boolean; message: string }>('/api/admin/mail/test', {
        method: 'POST',
        body: JSON.stringify({ to: smtpUser || 'lvprasaderva@gmail.com' }),
      });
      onNotify(res.message, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Test email failed.', 'error');
    } finally {
      setTestingSmtp(false);
    }
  }

  async function handleQuickSendToAll(e: React.FormEvent) {
    e.preventDefault();
    if (!quickSubject.trim() || !quickMessage.trim()) {
      onNotify('Please enter a subject and message.', 'error');
      return;
    }

    const isEventTarget = quickTarget.startsWith('event:');
    const payload = {
      mailType: 'information',
      audience: isEventTarget ? 'event_all' : 'all_users',
      eventId: isEventTarget ? quickTarget.slice('event:'.length) : undefined,
      subject: quickSubject.trim(),
      headline: quickSubject.trim(),
      message: quickMessage.trim(),
    };

    setQuickSending(true);
    try {
      if (smtpConfigured) {
        const res = await apiRequest<{
          totalRecipients: number;
          sentCount: number;
          queuedCount: number;
          failedCount: number;
        }>('/api/admin/mail/send', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onNotify(
          `Sent to ${res.sentCount}/${res.totalRecipients} user(s)${
            res.failedCount > 0 ? ` (${res.failedCount} failed)` : ''
          }.`,
          res.failedCount > 0 && res.sentCount === 0 ? 'error' : 'success'
        );
      } else {
        let token = gmailToken;
        if (!token) {
          const auth = await googleSignIn();
          token = auth.accessToken;
          if (!token) {
            onNotify(
              'Enable Auto-Send Email (above) or connect your Google account to send immediately.',
              'error'
            );
            return;
          }
          setGmailToken(token);
        }
        const batch = await apiRequest<{ items: PreparedMailItem[] }>(
          '/api/admin/mail/prepare-batch',
          { method: 'POST', body: JSON.stringify(payload) }
        );
        const results: Array<{
          recipientName: string;
          recipientEmail: string;
          subject: string;
          bodyText: string;
          category: MailCategory;
          status: 'sent' | 'failed';
          error?: string;
        }> = [];
        for (const item of batch.items) {
          try {
            await sendHtmlChapterEmail({
              to: item.recipientEmail,
              subject: item.subject,
              textBody: item.bodyText,
              htmlBody: item.bodyHtml,
            });
            results.push({
              recipientName: item.recipientName,
              recipientEmail: item.recipientEmail,
              subject: item.subject,
              bodyText: item.bodyText,
              category: item.category,
              status: 'sent',
            });
          } catch (err) {
            results.push({
              recipientName: item.recipientName,
              recipientEmail: item.recipientEmail,
              subject: item.subject,
              bodyText: item.bodyText,
              category: item.category,
              status: 'failed',
              error: err instanceof Error ? err.message : 'Gmail send failed',
            });
          }
        }
        await apiRequest('/api/admin/mail/log-client-dispatch', {
          method: 'POST',
          body: JSON.stringify({ entries: results }),
        });
        const sent = results.filter((r) => r.status === 'sent').length;
        onNotify(`Sent via Gmail to ${sent}/${results.length} user(s).`, 'success');
      }
      setQuickSubject('');
      setQuickMessage('');
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to send email.', 'error');
    } finally {
      setQuickSending(false);
    }
  }

  useEffect(() => {
    return subscribeWorkspaceToken((token) => setGmailToken(token));
  }, []);

  useEffect(() => {
    if (overview?.mailSettings) {
      setSettings(overview.mailSettings);
    }
    if (!selectedEventId && overview?.eventsSummary?.[0]?.id) {
      setSelectedEventId(overview.eventsSummary[0].id);
    }
  }, [overview?.mailSettings, overview?.eventsSummary, selectedEventId]);

  useEffect(() => {
    if (!pendingConfirm && !previewLog && !draftPreview) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !sending) {
        setPendingConfirm(null);
        setPreviewLog(null);
        setDraftPreview(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pendingConfirm, previewLog, draftPreview, sending]);

  // Adjust smart audience defaults when switching composer mode
  function handleSwitchMode(next: ComposerMode) {
    setComposerMode(next);
    if (next === 'registration_confirmation') {
      setAudience('event_all');
    } else if (next === 'certificate') {
      setAudience('event_approved');
    } else if (audience === 'event_all' || audience === 'event_approved') {
      setAudience('all_users');
    }
  }

  const emailLogs = overview?.emailLogs ?? [];
  const queuedOrFailedLogs = useMemo(
    () => emailLogs.filter((l) => l.status === 'queued' || l.status === 'failed'),
    [emailLogs]
  );

  const filteredLogs = useMemo(() => {
    return emailLogs.filter((l) => {
      if (statusFilter !== 'ALL' && l.status !== statusFilter) return false;
      if (categoryFilter !== 'ALL' && l.category !== categoryFilter) return false;
      return true;
    });
  }, [emailLogs, statusFilter, categoryFilter]);

  const estimatedRecipients = useMemo(() => {
    const accounts = overview?.registeredAccounts ?? [];
    const regs = overview?.eventRegistrations ?? [];
    if (audience === 'all_users') {
      return accounts.filter((a) => Boolean(a.email)).length;
    }
    if (audience === 'by_domain') {
      return accounts.filter((a) => a.domain === domainFilter).length;
    }
    if (audience === 'by_title') {
      return accounts.filter((a) => a.title === titleFilter).length;
    }
    if (audience === 'event_all') {
      return regs.filter((r) => r.eventId === selectedEventId).length;
    }
    if (audience === 'event_approved') {
      return regs.filter(
        (r) => r.eventId === selectedEventId && r.approvalStatus === 'approved'
      ).length;
    }
    if (audience === 'custom') {
      return customEmails
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .filter((s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/i.test(s)).length;
    }
    return 0;
  }, [
    overview?.registeredAccounts,
    overview?.eventRegistrations,
    audience,
    domainFilter,
    titleFilter,
    selectedEventId,
    customEmails,
  ]);

  async function handleConnectGoogle() {
    setConnectingGoogle(true);
    try {
      await googleSignIn();
      setDeliveryChannel('gmail');
      onNotify('Connected your @svrec.ac.in Google account for Gmail mail delivery.');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to connect Google Workspace.',
        'error'
      );
    } finally {
      setConnectingGoogle(false);
    }
  }

  async function handleSaveSettings(nextSettings: MailAutomationSettings) {
    setSavingSettings(true);
    try {
      await apiRequest('/api/admin/mail/settings', {
        method: 'PATCH',
        body: JSON.stringify(nextSettings),
      });
      setSettings(nextSettings);
      onNotify('Automated email settings saved.');
      await onRefresh();
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to update automation settings.',
        'error'
      );
    } finally {
      setSavingSettings(false);
    }
  }

  function buildComposerPayload(): Record<string, unknown> {
    return {
      mailType: composerMode,
      audience,
      eventId: selectedEventId,
      domain: domainFilter,
      title: titleFilter,
      customEmails,
      subject,
      headline,
      message,
      actionLabel,
      actionUrl,
      certificateType,
      certificateEventTitle,
      certificateDate,
      issuerName,
      certificateUrl,
    };
  }

  function validateComposerInputs(): string | null {
    if (composerMode !== 'certificate') {
      if (!subject.trim()) return 'Please enter an Email Subject first.';
      if (!message.trim()) return 'Please enter an Email Message first.';
    }
    if (audience === 'custom' && !customEmails.trim()) {
      return 'Please enter at least one recipient email address.';
    }
    return null;
  }

  async function handlePreviewDraft() {
    const validationError = validateComposerInputs();
    if (validationError) {
      onNotify(validationError, 'error');
      return;
    }
    setPreviewingDraft(true);
    try {
      const payload = buildComposerPayload();
      const res = await apiRequest<{
        totalRecipients: number;
        summaryLabel: string;
        items: PreparedMailItem[];
      }>('/api/admin/mail/prepare-batch', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setDraftPreview({
        summaryLabel: res.summaryLabel,
        items: res.items,
        index: 0,
        payload,
      });
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to generate email preview.',
        'error'
      );
    } finally {
      setPreviewingDraft(false);
    }
  }

  async function handlePrepareBatch(e: React.FormEvent) {
    e.preventDefault();
    const validationError = validateComposerInputs();
    if (validationError) {
      onNotify(validationError, 'error');
      return;
    }
    if (deliveryChannel === 'gmail' && !gmailToken) {
      onNotify(
        'Please click "Connect @svrec.ac.in Gmail" first to send directly from Gmail, or switch to Server SMTP.',
        'error'
      );
      return;
    }
    setPreparing(true);
    try {
      const payload = buildComposerPayload();
      const res = await apiRequest<{
        totalRecipients: number;
        summaryLabel: string;
        items: PreparedMailItem[];
      }>('/api/admin/mail/prepare-batch', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      setPendingConfirm({
        mode: 'batch',
        channel: deliveryChannel,
        title: `Confirm Sending ${res.totalRecipients} Email${res.totalRecipients === 1 ? '' : 's'}`,
        summaryLabel: res.summaryLabel,
        items: res.items,
        payload,
      });
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to prepare recipient list.',
        'error'
      );
    } finally {
      setPreparing(false);
    }
  }

  function handleOpenQueueConfirm(channel: 'smtp' | 'gmail') {
    if (queuedOrFailedLogs.length === 0) return;
    if (channel === 'gmail' && !gmailToken) {
      onNotify('Connect your @svrec.ac.in Google account first to dispatch via Gmail.', 'error');
      return;
    }
    const items: PreparedMailItem[] = queuedOrFailedLogs.map((l) => ({
      existingLogId: l.id,
      recipientName: l.recipientName,
      recipientEmail: l.recipientEmail,
      subject: l.subject,
      bodyText: l.bodyText,
      bodyHtml: l.bodyHtml || '',
      category: l.category,
      eventId: l.eventId,
      eventTitle: l.eventTitle,
      certificateId: l.certificateId,
    }));

    setPendingConfirm({
      mode: 'queue',
      channel,
      title: `Dispatch ${items.length} Queued / Failed Email${items.length === 1 ? '' : 's'}`,
      summaryLabel: `${items.length} pending automated confirmation / notice mail(s)`,
      items,
    });
  }

  async function executeConfirmedSend() {
    if (!pendingConfirm) return;
    setSending(true);
    setSendProgress({ sent: 0, total: pendingConfirm.items.length });

    try {
      if (pendingConfirm.channel === 'smtp') {
        if (pendingConfirm.mode === 'queue') {
          const res = await apiRequest<{
            sentCount: number;
            failedCount: number;
          }>('/api/admin/mail/retry-queued', {
            method: 'POST',
            body: JSON.stringify({
              logIds: pendingConfirm.items.map((i) => i.existingLogId).filter(Boolean),
            }),
          });
          onNotify(
            `SMTP queue processed: ${res.sentCount} sent${res.failedCount ? `, ${res.failedCount} failed` : ''}.`,
            res.failedCount > 0 && res.sentCount === 0 ? 'error' : 'success'
          );
        } else {
          const res = await apiRequest<{
            sentCount: number;
            queuedCount: number;
            failedCount: number;
          }>('/api/admin/mail/send', {
            method: 'POST',
            body: JSON.stringify(pendingConfirm.payload ?? {}),
          });
          if (res.sentCount > 0) {
            onNotify(
              `Sent ${res.sentCount} email(s) via Server SMTP${res.failedCount ? ` (${res.failedCount} failed)` : ''}.`
            );
          } else if (res.queuedCount > 0) {
            onNotify(
              `Queued ${res.queuedCount} email(s). Configure SMTP secrets or dispatch via Gmail to deliver immediately.`
            );
          } else {
            onNotify('Email delivery failed. Check the Delivery Log for details.', 'error');
          }
        }
      } else {
        // Dispatch via connected Admin Gmail API
        const results: Array<{
          existingLogId?: string;
          recipientName: string;
          recipientEmail: string;
          subject: string;
          bodyText: string;
          bodyHtml?: string;
          category: MailCategory;
          eventId?: string;
          eventTitle?: string;
          certificateId?: string;
          status: 'sent' | 'failed';
          error?: string;
        }> = [];

        let okCount = 0;
        let errCount = 0;

        for (let idx = 0; idx < pendingConfirm.items.length; idx += 1) {
          const item = pendingConfirm.items[idx];
          try {
            await sendHtmlChapterEmail({
              to: item.recipientEmail,
              subject: item.subject,
              textBody: item.bodyText,
              htmlBody: item.bodyHtml,
            });
            okCount += 1;
            results.push({ ...item, status: 'sent' });
          } catch (err) {
            errCount += 1;
            results.push({
              ...item,
              status: 'failed',
              error: err instanceof Error ? err.message : 'Gmail send failed',
            });
          }
          setSendProgress({ sent: idx + 1, total: pendingConfirm.items.length });
        }

        await apiRequest('/api/admin/mail/log-client-dispatch', {
          method: 'POST',
          body: JSON.stringify({
            summaryLabel: pendingConfirm.summaryLabel,
            entries: results,
          }),
        });

        onNotify(
          `Gmail dispatch finished: ${okCount} sent${errCount > 0 ? `, ${errCount} failed` : ''}.`,
          errCount > 0 && okCount === 0 ? 'error' : 'success'
        );
      }

      setPendingConfirm(null);
      if (pendingConfirm.mode === 'batch' && composerMode === 'information') {
        setSubject('');
        setHeadline('');
        setMessage('');
      }
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Email dispatch failed.', 'error');
    } finally {
      setSending(false);
      setSendProgress(null);
    }
  }

  return (
    <div className="p-5 sm:p-6 space-y-6">
      {/* QUICK 1-STEP SEND TO ALL + AUTO-SEND SETUP */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <form
          onSubmit={handleQuickSendToAll}
          className="lg:col-span-7 p-5 rounded-lg border border-[#1D5CE5]/30 bg-white dark:bg-[#0F1624] shadow-xs space-y-3.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Send className="w-4 h-4 text-[#1D5CE5]" />
              <h3 className="font-display text-sm font-semibold text-[#141824] dark:text-[#F5F3EB]">
                Quick Send Email to All
              </h3>
            </div>
            <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-[#1D5CE5]/10 text-[#1D5CE5]">
              1-Click Broadcast
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#9CA3AF] mb-1">
                Send To
              </label>
              <select
                value={quickTarget}
                onChange={(e) => setQuickTarget(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
              >
                <option value="all_users">
                  All Registered Users ({(overview?.registeredAccounts ?? []).filter((a) => Boolean(a.email)).length})
                </option>
                {(overview?.eventsSummary ?? []).map((evt) => (
                  <option key={evt.id} value={`event:${evt.id}`}>
                    Event: {evt.title} ({evt.rsvpCount} registered)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#9CA3AF] mb-1">
                Subject
              </label>
              <input
                type="text"
                required
                value={quickSubject}
                onChange={(e) => setQuickSubject(e.target.value)}
                placeholder="e.g. Tomorrow's Workshop Schedule & Venue"
                className="w-full px-3 py-2 text-xs rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#9CA3AF] mb-1">
              Message
            </label>
            <textarea
              rows={3}
              required
              value={quickMessage}
              onChange={(e) => setQuickMessage(e.target.value)}
              placeholder="Write your announcement or update here — it will be formatted cleanly with GDG ON CAMPUS-SVREC branding..."
              className="w-full px-3 py-2 text-xs rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-[11px] text-slate-500 dark:text-[#9CA3AF]">
              Sends from <strong>{smtpUser || 'lvprasaderva@gmail.com'}</strong> via{' '}
              {smtpConfigured ? 'Auto-Send SMTP' : 'Connected Gmail'}
            </span>
            <button
              type="submit"
              disabled={quickSending}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-xs font-semibold disabled:opacity-60"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{quickSending ? 'Sending...' : 'Send Email to All'}</span>
            </button>
          </div>
        </form>

        {/* AUTO-SEND EMAIL SETUP (FOR AUTOMATIC EVENT REGISTRATION EMAILS) */}
        <div className="lg:col-span-5 p-5 rounded-lg border border-[#DFDCD2] dark:border-[#1E2638] bg-[#F5F3EB] dark:bg-[#0B101B] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MailCheck className="w-4 h-4 text-[#34A853]" />
              <h3 className="font-display text-sm font-semibold text-[#141824] dark:text-[#F5F3EB]">
                Auto-Send Event Emails
              </h3>
            </div>
            <span
              className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                smtpConfigured
                  ? 'bg-[#34A853]/15 text-[#34A853]'
                  : 'bg-[#FABB05]/20 text-[#9A6700] dark:text-[#FABB05]'
              }`}
            >
              {smtpConfigured ? 'Active' : 'Setup Needed'}
            </span>
          </div>

          {smtpConfigured && !smtpExpanded ? (
            <div className="space-y-3">
              <p className="text-xs text-slate-600 dark:text-[#9CA3AF] leading-relaxed">
                Automatic email sending is <strong className="text-[#34A853]">enabled</strong> from{' '}
                <strong>{smtpUser || 'lvprasaderva@gmail.com'}</strong>. Every student who
                registers for an event receives their confirmation email automatically.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={testingSmtp}
                  onClick={handleSendTestEmail}
                  className="px-3 py-1.5 rounded-md bg-[#34A853] hover:bg-[#2B8A44] text-white text-xs font-medium disabled:opacity-60"
                >
                  {testingSmtp ? 'Sending Test...' : 'Send Test Email'}
                </button>
                <button
                  type="button"
                  onClick={() => setSmtpExpanded(true)}
                  className="px-3 py-1.5 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] bg-white dark:bg-[#0F1624] text-xs font-medium text-[#141824] dark:text-[#F5F3EB]"
                >
                  Update Password
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSaveSmtpConfig} className="space-y-2.5">
              <p className="text-[11px] text-slate-600 dark:text-[#9CA3AF] leading-relaxed">
                Pre-filled with <strong>{smtpUser || 'lvprasaderva@gmail.com'}</strong>. Paste your
                16-char{' '}
                <a
                  href="https://myaccount.google.com/apppasswords"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#1D5CE5] font-semibold underline"
                >
                  Google App Password
                </a>{' '}
                once to automate all event registration &amp; broadcast emails.
              </p>
              <input
                type="email"
                required
                value={smtpUser}
                onChange={(e) => setSmtpUser(e.target.value)}
                placeholder="Sender Gmail (e.g. gdgsvrec@gmail.com)"
                className="w-full px-3 py-1.5 text-xs rounded-md bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
              />
              <input
                type="password"
                required
                value={smtpPass}
                onChange={(e) => setSmtpPass(e.target.value)}
                placeholder="16-char Gmail App Password"
                className="w-full px-3 py-1.5 text-xs rounded-md bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
              />
              {showAdvancedSmtp && (
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={smtpHost}
                    onChange={(e) => setSmtpHost(e.target.value)}
                    placeholder="SMTP Host"
                    className="col-span-2 px-2.5 py-1.5 text-xs rounded-md bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638]"
                  />
                  <input
                    type="number"
                    value={smtpPort}
                    onChange={(e) => setSmtpPort(Number(e.target.value))}
                    placeholder="465"
                    className="px-2.5 py-1.5 text-xs rounded-md bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638]"
                  />
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowAdvancedSmtp((v) => !v)}
                  className="text-[11px] text-[#1D5CE5] hover:underline"
                >
                  {showAdvancedSmtp ? 'Hide SMTP Host/Port' : 'Custom SMTP Host/Port'}
                </button>
                <div className="flex items-center gap-2">
                  {smtpConfigured && (
                    <button
                      type="button"
                      onClick={() => setSmtpExpanded(false)}
                      className="px-2.5 py-1.5 rounded-md text-xs text-slate-500"
                    >
                      Cancel
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={savingSmtp}
                    className="px-3.5 py-1.5 rounded-md bg-[#34A853] hover:bg-[#2B8A44] text-white text-xs font-semibold disabled:opacity-60"
                  >
                    {savingSmtp ? 'Verifying...' : 'Save & Enable Auto-Send'}
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* SECTION 1: AUTO-MAIL RULES & CHANNEL STATUS */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 p-5 rounded-lg border border-[#DFDCD2] dark:border-[#1E2638] bg-[#F5F3EB] dark:bg-[#0B101B] space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Settings2 className="w-4 h-4 text-[#1D5CE5]" />
              <h3 className="font-display text-sm font-semibold text-[#141824] dark:text-[#F5F3EB]">
                Automatic Mail Triggers
              </h3>
            </div>
            <span className="text-[11px] font-medium text-slate-500 dark:text-[#9CA3AF]">
              Saved automatically on toggle
            </span>
          </div>

          <div className="space-y-2.5">
            {(
              [
                {
                  key: 'autoSendEventConfirmation' as const,
                  title: 'Automatic Event Registration Confirmation Mail',
                  desc: 'Instantly sends a "Successful Completed Registration" email with Check-In Pass ID, venue, and schedule whenever a student registers for an event.',
                },
                {
                  key: 'autoSendApprovalEmail' as const,
                  title: 'Automatic Registration Approval / Status Mail',
                  desc: 'Sends an approval or update email automatically when you approve or decline an event sign-up.',
                },
                {
                  key: 'autoSendWelcomeEmail' as const,
                  title: 'Automatic Welcome Mail on Account Sign-Up',
                  desc: 'Greets new @svrec.ac.in members with their role and chapter track details upon registration.',
                },
              ] as const
            ).map((rule) => (
              <label
                key={rule.key}
                className="flex items-start justify-between gap-4 p-3 rounded-md bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] cursor-pointer"
              >
                <div className="space-y-0.5">
                  <div className="text-xs font-semibold text-[#141824] dark:text-[#F5F3EB]">
                    {rule.title}
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-[#9CA3AF] leading-relaxed">
                    {rule.desc}
                  </div>
                </div>
                <input
                  type="checkbox"
                  disabled={savingSettings}
                  checked={settings[rule.key]}
                  onChange={(e) => {
                    const updated = { ...settings, [rule.key]: e.target.checked };
                    setSettings(updated);
                    void handleSaveSettings(updated);
                  }}
                  className="mt-1 h-4 w-4 accent-[#1D5CE5] rounded shrink-0"
                />
              </label>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            <input
              type="text"
              value={settings.organizationSignature}
              onChange={(e) =>
                setSettings((prev) => ({ ...prev, organizationSignature: e.target.value }))
              }
              placeholder="Official email footer signature"
              aria-label="Official email footer signature"
              className="flex-1 px-3 py-2 rounded-md bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] text-xs text-[#141824] dark:text-[#F5F3EB]"
            />
            <button
              type="button"
              disabled={savingSettings}
              onClick={() => handleSaveSettings(settings)}
              className="px-3.5 py-2 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] bg-white dark:bg-[#0F1624] hover:bg-slate-50 dark:hover:bg-[#1E1E26] text-xs font-medium text-[#141824] dark:text-[#F5F3EB] whitespace-nowrap"
            >
              {savingSettings ? 'Saving...' : 'Save Signature'}
            </button>
          </div>
        </div>

        {/* Delivery Channels Card */}
        <div className="lg:col-span-5 p-5 rounded-lg border border-[#DFDCD2] dark:border-[#1E2638] bg-[#F5F3EB] dark:bg-[#0B101B] flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <MailCheck className="w-4 h-4 text-[#34A853]" />
              <h3 className="font-display text-sm font-semibold text-[#141824] dark:text-[#F5F3EB]">
                Mail Delivery Channels
              </h3>
            </div>

            <div className="p-3 rounded-md bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#141824] dark:text-[#F5F3EB]">
                  Server Background SMTP
                </span>
                <span
                  className={`font-semibold ${
                    smtpConfigured ? 'text-[#34A853]' : 'text-[#FABB05]'
                  }`}
                >
                  {smtpConfigured ? 'Active' : 'Queue Mode'}
                </span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-[#9CA3AF] leading-relaxed">
                {smtpConfigured
                  ? 'Automatic registration confirmations and bulk emails dispatch directly from the server in the background.'
                  : 'SMTP secrets are not set yet. Automatic event confirmations are safely queued below so you can dispatch them in one click via Gmail or enable SMTP secrets for 24/7 background sending.'}
              </p>
            </div>

            <div className="p-3 rounded-md bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#141824] dark:text-[#F5F3EB]">
                  Admin Gmail (@svrec.ac.in)
                </span>
                <span
                  className={`font-semibold ${gmailToken ? 'text-[#34A853]' : 'text-slate-500'}`}
                >
                  {gmailToken ? 'Connected' : 'Not Connected'}
                </span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-[#9CA3AF] leading-relaxed">
                Send branded broadcasts, certificates, and queued RSVP confirmations directly from
                your verified @svrec.ac.in Google Workspace account.
              </p>
              {!gmailToken && (
                <button
                  type="button"
                  disabled={connectingGoogle}
                  onClick={handleConnectGoogle}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-xs font-medium"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>
                    {connectingGoogle ? 'Connecting...' : 'Connect @svrec.ac.in Gmail'}
                  </span>
                </button>
              )}
            </div>
          </div>

          {queuedOrFailedLogs.length > 0 && (
            <div className="p-3.5 rounded-md bg-[#FABB05]/10 border border-[#FABB05]/40 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#141824] dark:text-[#F5F3EB]">
                  {queuedOrFailedLogs.length} Queued / Pending Mail
                  {queuedOrFailedLogs.length === 1 ? '' : 's'}
                </span>
                <Clock className="w-4 h-4 text-[#FABB05]" />
              </div>
              <div className="flex flex-wrap gap-2">
                {smtpConfigured && (
                  <button
                    type="button"
                    onClick={() => handleOpenQueueConfirm('smtp')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#34A853] hover:bg-[#2B8A44] text-white text-xs font-medium"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Send Queue via SMTP</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleOpenQueueConfirm('gmail')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-xs font-medium"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Dispatch Queue via Gmail</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* SECTION 2: COMPOSER — INFORMATION / CONFIRMATION / CERTIFICATES */}
      <form
        onSubmit={handlePrepareBatch}
        className="rounded-lg border border-[#DFDCD2] dark:border-[#1E2638] bg-white dark:bg-[#0F1624] overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-[#DFDCD2] dark:border-[#1E2638] bg-[#F5F3EB] dark:bg-[#0B101B] flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                {
                  id: 'information' as const,
                  label: 'Information / Broadcast',
                  icon: Megaphone,
                  accent: 'text-[#1D5CE5]',
                },
                {
                  id: 'registration_confirmation' as const,
                  label: 'Registration Confirmation',
                  icon: MailCheck,
                  accent: 'text-[#34A853]',
                },
                {
                  id: 'certificate' as const,
                  label: 'Certificate Mail',
                  icon: Award,
                  accent: 'text-[#FABB05]',
                },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleSwitchMode(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                    composerMode === tab.id
                      ? 'bg-white dark:bg-[#1E1E26] text-[#141824] dark:text-[#F5F3EB] border border-[#DFDCD2] dark:border-[#1E2638] shadow-xs'
                      : 'text-slate-600 dark:text-[#9CA3AF] hover:text-[#141824] dark:hover:text-[#F5F3EB]'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${tab.accent}`} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="font-mono tabular-nums text-xs text-slate-600 dark:text-[#9CA3AF]">
            Target Audience:{' '}
            <strong className="text-[#141824] dark:text-[#F5F3EB]">
              {estimatedRecipients} @svrec.ac.in user{estimatedRecipients === 1 ? '' : 's'}
            </strong>
          </div>
        </div>

        <div className="p-5 space-y-4">
          {/* Recipient Selector Row */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Recipient Group (@svrec.ac.in)
              </label>
              <select
                value={audience}
                onChange={(e) => setAudience(e.target.value as AudienceType)}
                className="w-full px-3 py-2 text-xs rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
              >
                <option value="all_users">All Registered Users</option>
                <option value="by_domain">Users by Track / Domain</option>
                <option value="by_title">Users by Role</option>
                <option value="event_all">Event Attendees (All Registered)</option>
                <option value="event_approved">Event Attendees (Approved Only)</option>
                <option value="custom">Specific @svrec.ac.in Email(s)</option>
              </select>
            </div>

            {(audience === 'event_all' ||
              audience === 'event_approved' ||
              composerMode === 'registration_confirmation' ||
              composerMode === 'certificate') && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Campus Event
                </label>
                <select
                  value={selectedEventId}
                  onChange={(e) => setSelectedEventId(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                >
                  {(overview?.eventsSummary ?? []).map((evt) => (
                    <option key={evt.id} value={evt.id}>
                      {evt.title} ({formatShortDate(evt.date)} · {evt.rsvpCount} RSVPs)
                    </option>
                  ))}
                </select>
              </div>
            )}

            {audience === 'by_domain' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Select Track / Domain
                </label>
                <select
                  value={domainFilter}
                  onChange={(e) => setDomainFilter(e.target.value as Domain)}
                  className="w-full px-3 py-2 text-xs rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                >
                  <option value="Organizers">Organizers</option>
                  <option value="Technical">Technical</option>
                  <option value="Social Media">Social Media</option>
                </select>
              </div>
            )}

            {audience === 'by_title' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Select Role
                </label>
                <select
                  value={titleFilter}
                  onChange={(e) => setTitleFilter(e.target.value as MemberTitle)}
                  className="w-full px-3 py-2 text-xs rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                >
                  <option value="Organizer">Organizer</option>
                  <option value="Core Member">Core Member</option>
                  <option value="Associate Team">Associate Team</option>
                  <option value="Community Member">Community Member</option>
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Send Channel
              </label>
              <select
                value={deliveryChannel}
                onChange={(e) => setDeliveryChannel(e.target.value as 'smtp' | 'gmail')}
                className="w-full px-3 py-2 text-xs rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
              >
                <option value="gmail">
                  Connected Gmail (@svrec.ac.in){gmailToken ? ' — Ready' : ' — Sign in required'}
                </option>
                <option value="smtp">
                  Server SMTP{smtpConfigured ? ' — Ready' : ' — Queues until SMTP secrets set'}
                </option>
              </select>
            </div>
          </div>

          {audience === 'custom' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Recipient @svrec.ac.in Emails (comma or newline separated)
              </label>
              <textarea
                rows={2}
                required
                value={customEmails}
                onChange={(e) => setCustomEmails(e.target.value)}
                placeholder="student1@svrec.ac.in, student2@svrec.ac.in"
                className="w-full px-3 py-2 text-xs font-mono rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
              />
            </div>
          )}

          {/* MODE 1: INFORMATION BROADCAST */}
          {composerMode === 'information' && (
            <div className="space-y-3.5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Email Subject
                  </label>
                  <input
                    type="text"
                    required
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="e.g. Important Update: Gemini Campus Summit Check-In Timings"
                    className="w-full px-3 py-2 text-xs rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Banner Headline (optional)
                  </label>
                  <input
                    type="text"
                    value={headline}
                    onChange={(e) => setHeadline(e.target.value)}
                    placeholder="Defaults to Email Subject"
                    className="w-full px-3 py-2 text-xs rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Information Message Body
                </label>
                <textarea
                  rows={4}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Write the chapter announcement, schedule reminder, venue instruction, or resource links..."
                  className="w-full px-3 py-2 text-xs rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Action Button Label (optional)
                  </label>
                  <input
                    type="text"
                    value={actionLabel}
                    onChange={(e) => setActionLabel(e.target.value)}
                    placeholder="e.g. View Event Schedule"
                    className="w-full px-3 py-2 text-xs rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Action Button Link https://... (optional)
                  </label>
                  <input
                    type="url"
                    value={actionUrl}
                    onChange={(e) => setActionUrl(e.target.value)}
                    placeholder="https://gdg.community.dev/..."
                    className="w-full px-3 py-2 text-xs rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                  />
                </div>
              </div>
            </div>
          )}

          {/* MODE 2: REGISTRATION CONFIRMATION */}
          {composerMode === 'registration_confirmation' && (
            <div className="p-4 rounded-md bg-[#34A853]/8 border border-[#34A853]/30 text-xs text-slate-700 dark:text-slate-300 space-y-1.5">
              <div className="font-semibold text-[#1E8E3E] dark:text-[#34A853]">
                Personalized "Successful Completed Registration" Confirmation Mail
              </div>
              <p className="leading-relaxed">
                Each selected student receives an official branded GDG ON CAMPUS-SVREC confirmation email
                automatically populated with their unique <strong>Check-In Pass Registration ID</strong>,
                <strong> Roll Number</strong>, <strong>Academic Program</strong>,{' '}
                <strong>Event Date &amp; Time</strong>, and <strong>Campus Venue</strong>.
              </p>
            </div>
          )}

          {/* MODE 3: CERTIFICATE MAIL */}
          {composerMode === 'certificate' && (
            <div className="space-y-3.5">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Certificate Type
                  </label>
                  <select
                    value={certificateType}
                    onChange={(e) => setCertificateType(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                  >
                    {CERTIFICATE_TYPES.map((ct) => (
                      <option key={ct} value={ct}>
                        {ct}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Authorized By / Issuer Name
                  </label>
                  <input
                    type="text"
                    required
                    value={issuerName}
                    onChange={(e) => setIssuerName(e.target.value)}
                    placeholder="GDG ON CAMPUS-SVREC Organizer"
                    className="w-full px-3 py-2 text-xs rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Certificate Download / Drive Link (optional)
                  </label>
                  <input
                    type="url"
                    value={certificateUrl}
                    onChange={(e) => setCertificateUrl(e.target.value)}
                    placeholder="https://drive.google.com/..."
                    className="w-full px-3 py-2 text-xs rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                  />
                </div>
              </div>

              {!selectedEventId && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Custom Event / Program Title
                    </label>
                    <input
                      type="text"
                      value={certificateEventTitle}
                      onChange={(e) => setCertificateEventTitle(e.target.value)}
                      placeholder="e.g. Google Cloud Study Jam — SVREC"
                      className="w-full px-3 py-2 text-xs rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Event Date
                    </label>
                    <input
                      type="date"
                      value={certificateDate}
                      onChange={(e) => setCertificateDate(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Congratulatory Note (optional)
                </label>
                <textarea
                  rows={2}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Each student automatically receives a unique GDG-SVREC-CERT-XXXXXX certificate ID."
                  className="w-full px-3 py-2 text-xs rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#DFDCD2] dark:border-[#1E2638]">
            <p className="text-[11px] text-slate-500 dark:text-[#9CA3AF]">
              Use <strong>View / Preview Mail</strong> to review personalized recipient details
              before sending. Only <span className="font-mono">@svrec.ac.in</span> recipients are accepted.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={previewingDraft || preparing || estimatedRecipients === 0}
                onClick={handlePreviewDraft}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] bg-white dark:bg-[#0F1624] hover:bg-slate-50 dark:hover:bg-[#1E1E26] disabled:opacity-50 text-xs font-medium text-[#141824] dark:text-[#F5F3EB]"
              >
                <Eye className="w-3.5 h-3.5 text-[#1D5CE5]" />
                <span>{previewingDraft ? 'Loading Preview...' : 'View / Preview Mail'}</span>
              </button>
              <button
                type="submit"
                disabled={preparing || previewingDraft || estimatedRecipients === 0}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#1D5CE5] hover:bg-[#174BB8] disabled:opacity-50 text-white text-xs font-semibold"
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {preparing
                    ? 'Preparing Batch...'
                    : composerMode === 'certificate'
                      ? `Review & Send Certificates (${estimatedRecipients})`
                      : composerMode === 'registration_confirmation'
                        ? `Review & Send Confirmations (${estimatedRecipients})`
                        : `Review & Send Broadcast (${estimatedRecipients})`}
                </span>
              </button>
            </div>
          </div>
        </div>
      </form>

      {/* SECTION 3: PERSISTENT EMAIL DELIVERY LOG & QUEUE */}
      <div className="rounded-lg border border-[#DFDCD2] dark:border-[#1E2638] bg-white dark:bg-[#0F1624] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#DFDCD2] dark:border-[#1E2638] bg-[#F5F3EB] dark:bg-[#0B101B] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Mail className="w-4 h-4 text-[#1D5CE5]" />
            <h3 className="font-display text-sm font-semibold text-[#141824] dark:text-[#F5F3EB]">
              Automated Mail Queue &amp; Delivery History ({emailLogs.length})
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'ALL' | 'sent' | 'queued' | 'failed')
              }
              aria-label="Filter email logs by status"
              className="px-2.5 py-1.5 rounded-md bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] text-xs text-[#141824] dark:text-[#F5F3EB]"
            >
              <option value="ALL">All Statuses</option>
              <option value="sent">Sent</option>
              <option value="queued">Queued</option>
              <option value="failed">Failed</option>
            </select>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | MailCategory)}
              aria-label="Filter email logs by category"
              className="px-2.5 py-1.5 rounded-md bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] text-xs text-[#141824] dark:text-[#F5F3EB]"
            >
              <option value="ALL">All Types</option>
              <option value="registration_confirmation">Registration Confirmations</option>
              <option value="certificate">Certificates</option>
              <option value="information">Information Broadcasts</option>
              <option value="rsvp_status">RSVP Decisions</option>
              <option value="welcome">Welcome Mails</option>
            </select>
            {emailLogs.length > 0 && (
              <button
                type="button"
                disabled={clearingMailLogs}
                onClick={handleClearMailHistory}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#EA4335]/40 text-xs font-medium text-[#EA4335] hover:bg-[#EA4335]/10 whitespace-nowrap disabled:opacity-60"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{clearingMailLogs ? 'Clearing...' : 'Clear Mail History'}</span>
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          {filteredLogs.length === 0 ? (
            <p className="p-8 text-center text-xs text-slate-500 dark:text-[#9CA3AF]">
              No email deliveries recorded yet. Student event registrations, broadcasts, and
              certificates will appear here automatically.
            </p>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#DFDCD2] dark:border-[#1E2638] text-[11px] uppercase tracking-wider text-slate-500 dark:text-[#9CA3AF] bg-[#F5F3EB] dark:bg-[#0B101B]">
                  <th className="py-2.5 px-4 font-semibold">Recipient</th>
                  <th className="py-2.5 px-3 font-semibold">Type &amp; Subject</th>
                  <th className="py-2.5 px-3 font-semibold">Channel &amp; Status</th>
                  <th className="py-2.5 px-3 font-semibold">Triggered By</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DFDCD2] dark:divide-[#1E2638] text-xs">
                {filteredLogs.slice(0, 60).map((log) => (
                  <tr
                    key={log.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-[#1A1A22] transition-colors"
                  >
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[#141824] dark:text-[#F5F3EB]">
                        {log.recipientName}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                        {log.recipientEmail}
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-medium text-[#141824] dark:text-[#F5F3EB] line-clamp-1">
                        {log.subject}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-[#9CA3AF] flex flex-wrap items-center gap-x-2">
                        <span>{CATEGORY_LABELS[log.category]}</span>
                        {log.certificateId && (
                          <span className="font-mono text-[#1D5CE5]">{log.certificateId}</span>
                        )}
                      </div>
                      {log.error && (
                        <div className="text-[11px] text-[#EA4335] mt-0.5">{log.error}</div>
                      )}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span
                        className={`font-semibold uppercase text-[11px] ${
                          log.status === 'sent'
                            ? 'text-[#34A853]'
                            : log.status === 'queued'
                              ? 'text-[#FABB05]'
                              : 'text-[#EA4335]'
                        }`}
                      >
                        {log.status}
                      </span>
                      <span className="text-slate-400 mx-1">·</span>
                      <span className="uppercase text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                        {log.channel}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-slate-600 dark:text-slate-300">
                      {log.triggeredBy}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                          {formatRelativeTime(log.sentAt || log.createdAt)}
                        </span>
                        <button
                          type="button"
                          onClick={() => setPreviewLog(log)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1E1E26]"
                          title="View email content"
                          aria-label={`View email to ${log.recipientName}`}
                        >
                          <Eye className="w-3 h-3 text-[#1D5CE5]" />
                          <span>View</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* MANDATORY EXPLICIT CONFIRMATION MODAL BEFORE SENDING */}
      {pendingConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => {
            if (!sending) setPendingConfirm(null);
          }}
        >
          <div
            className="w-full max-w-lg bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-lg shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[#DFDCD2] dark:border-[#1E2638] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-[#1D5CE5]" />
                <h3 className="font-display text-base font-bold text-[#141824] dark:text-[#F5F3EB]">
                  {pendingConfirm.title}
                </h3>
              </div>
              <button
                type="button"
                disabled={sending}
                onClick={() => setPendingConfirm(null)}
                aria-label="Close confirmation dialog"
                className="p-1 rounded-md text-slate-500 hover:text-[#141824] dark:hover:text-[#F5F3EB]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="p-3.5 rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] space-y-1.5">
                <div>
                  <span className="text-slate-500 dark:text-[#9CA3AF]">Summary:</span>{' '}
                  <strong className="text-[#141824] dark:text-[#F5F3EB]">
                    {pendingConfirm.summaryLabel}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-[#9CA3AF]">Recipients:</span>{' '}
                  <strong className="font-mono text-[#1D5CE5]">
                    {pendingConfirm.items.length} @svrec.ac.in address
                    {pendingConfirm.items.length === 1 ? '' : 'es'}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-[#9CA3AF]">Delivery Channel:</span>{' '}
                  <strong className="uppercase text-[#141824] dark:text-[#F5F3EB]">
                    {pendingConfirm.channel === 'gmail'
                      ? 'Connected Gmail Account'
                      : smtpConfigured
                        ? 'Server SMTP'
                        : 'Server Queue (SMTP not configured)'}
                  </strong>
                </div>
              </div>

              {pendingConfirm.items[0] && (
                <div className="space-y-1.5">
                  <div className="font-semibold text-slate-700 dark:text-slate-300">
                    Sample Preview ({pendingConfirm.items[0].recipientEmail}):
                  </div>
                  <div className="p-3 rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] space-y-1 max-h-40 overflow-y-auto">
                    <div className="font-semibold text-[#141824] dark:text-[#F5F3EB]">
                      {pendingConfirm.items[0].subject}
                    </div>
                    <pre className="whitespace-pre-wrap font-sans text-[11px] text-slate-600 dark:text-[#9CA3AF] leading-relaxed">
                      {pendingConfirm.items[0].bodyText}
                    </pre>
                  </div>
                </div>
              )}

              {sendProgress && sending && (
                <div className="space-y-1">
                  <div className="flex justify-between font-mono text-[11px] text-[#1D5CE5]">
                    <span>Sending emails...</span>
                    <span>
                      {sendProgress.sent} / {sendProgress.total}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-200 dark:bg-[#1E1E26] overflow-hidden">
                    <div
                      className="h-full bg-[#1D5CE5] transition-all"
                      style={{
                        width: `${Math.round(
                          (sendProgress.sent / Math.max(1, sendProgress.total)) * 100
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => setPendingConfirm(null)}
                  className="px-3.5 py-2 rounded-md text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1E1E26]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={sending}
                  onClick={executeConfirmedSend}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#34A853] hover:bg-[#2B8A44] disabled:opacity-60 text-white text-xs font-semibold"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>
                    {sending
                      ? 'Dispatching...'
                      : `Confirm & Send (${pendingConfirm.items.length})`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DRAFT EMAIL REVIEW / PREVIEW MODAL (SAFE REACT PREVIEW WITH RECIPIENT STEPPER) */}
      {draftPreview && draftPreview.items[draftPreview.index] && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setDraftPreview(null)}
        >
          <div
            className="w-full max-w-2xl bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-lg shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[#DFDCD2] dark:border-[#1E2638] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <Eye className="w-4 h-4 text-[#1D5CE5] shrink-0" />
                <div className="min-w-0">
                  <h3 className="font-display text-sm font-bold text-[#141824] dark:text-[#F5F3EB] truncate">
                    Email Review Preview — {draftPreview.summaryLabel}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                    Viewing recipient {draftPreview.index + 1} of {draftPreview.items.length}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {draftPreview.items.length > 1 && (
                  <>
                    <button
                      type="button"
                      disabled={draftPreview.index === 0}
                      onClick={() =>
                        setDraftPreview((prev) =>
                          prev ? { ...prev, index: Math.max(0, prev.index - 1) } : null
                        )
                      }
                      aria-label="Previous recipient"
                      className="p-1.5 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] disabled:opacity-40 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1E1E26]"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={draftPreview.index >= draftPreview.items.length - 1}
                      onClick={() =>
                        setDraftPreview((prev) =>
                          prev
                            ? {
                                ...prev,
                                index: Math.min(prev.items.length - 1, prev.index + 1),
                              }
                            : null
                        )
                      }
                      aria-label="Next recipient"
                      className="p-1.5 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] disabled:opacity-40 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1E1E26]"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setDraftPreview(null)}
                  aria-label="Close email preview"
                  className="p-1.5 rounded-md text-slate-500 hover:text-[#141824] dark:hover:text-[#F5F3EB]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {(() => {
              const currentItem = draftPreview.items[draftPreview.index];
              return (
                <div className="p-5 overflow-y-auto space-y-4 text-xs">
                  <div className="p-3.5 rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] space-y-1.5">
                    <div>
                      <span className="text-slate-500 dark:text-[#9CA3AF]">To:</span>{' '}
                      <strong className="text-[#141824] dark:text-[#F5F3EB]">
                        {currentItem.recipientName}
                      </strong>{' '}
                      <span className="font-mono text-[#1D5CE5]">
                        &lt;{currentItem.recipientEmail}&gt;
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-[#9CA3AF]">Subject:</span>{' '}
                      <strong className="text-[#141824] dark:text-[#F5F3EB]">
                        {currentItem.subject}
                      </strong>
                    </div>
                    {currentItem.certificateId && (
                      <div>
                        <span className="text-slate-500 dark:text-[#9CA3AF]">
                          Unique Certificate ID:
                        </span>{' '}
                        <span className="font-mono font-semibold text-[#34A853]">
                          {currentItem.certificateId}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Branded Visual Preview Card (safe React rendering) */}
                  <div className="rounded-lg border border-[#DFDCD2] dark:border-[#1E2638] overflow-hidden bg-white dark:bg-[#0B101B]">
                    <div
                      className="h-1.5 w-full"
                      style={{
                        background:
                          'linear-gradient(90deg, #1D5CE5 0%, #EA4335 33%, #FABB05 66%, #34A853 100%)',
                      }}
                    />
                    <div className="p-5 space-y-3">
                      <div className="border-b border-[#DFDCD2] dark:border-[#1E2638] pb-3">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[#1D5CE5]">
                          {CATEGORY_LABELS[currentItem.category]}
                        </div>
                        <div className="font-display text-base font-bold text-[#141824] dark:text-[#F5F3EB] mt-0.5">
                          {currentItem.subject}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-[#9CA3AF] mt-0.5">
                          GDG ON CAMPUS-SVREC — SVR Engineering College, Nandyal
                        </div>
                      </div>
                      <pre className="whitespace-pre-wrap font-sans text-xs text-slate-800 dark:text-slate-200 leading-relaxed">
                        {currentItem.bodyText}
                      </pre>
                    </div>
                  </div>
                </div>
              );
            })()}

            <div className="px-5 py-3.5 border-t border-[#DFDCD2] dark:border-[#1E2638] bg-[#F5F3EB] dark:bg-[#0B101B] flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setDraftPreview(null)}
                className="px-3.5 py-2 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] bg-white dark:bg-[#0F1624] text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1E1E26]"
              >
                Back to Edit
              </button>
              <button
                type="button"
                onClick={() => {
                  const snap = draftPreview;
                  if (deliveryChannel === 'gmail' && !gmailToken) {
                    onNotify(
                      'Connect your @svrec.ac.in Gmail account first or switch to Server SMTP.',
                      'error'
                    );
                    return;
                  }
                  setDraftPreview(null);
                  setPendingConfirm({
                    mode: 'batch',
                    channel: deliveryChannel,
                    title: `Confirm Sending ${snap.items.length} Email${snap.items.length === 1 ? '' : 's'}`,
                    summaryLabel: snap.summaryLabel,
                    items: snap.items,
                    payload: snap.payload,
                  });
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-xs font-semibold"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Proceed to Send ({draftPreview.items.length})</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MESSAGE INSPECTOR MODAL (SAFE PLAIN TEXT — NO RAW HTML INJECTION) */}
      {previewLog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewLog(null)}
        >
          <div
            className="w-full max-w-lg bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-lg shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-[#DFDCD2] dark:border-[#1E2638] flex items-center justify-between">
              <div className="min-w-0 pr-3">
                <div className="text-xs font-semibold text-[#141824] dark:text-[#F5F3EB] truncate">
                  {previewLog.subject}
                </div>
                <div className="font-mono text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                  To: {previewLog.recipientName} &lt;{previewLog.recipientEmail}&gt;
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewLog(null)}
                aria-label="Close message preview"
                className="p-1 rounded-md text-slate-500 hover:text-[#141824] dark:hover:text-[#F5F3EB]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 max-h-[70vh] overflow-y-auto space-y-3 text-xs">
              {previewLog.certificateId && (
                <div className="px-3 py-2 rounded-md bg-[#1D5CE5]/10 text-[#1D5CE5] font-mono font-semibold">
                  Certificate ID: {previewLog.certificateId}
                </div>
              )}
              <pre className="whitespace-pre-wrap font-sans text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                {previewLog.bodyText}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
