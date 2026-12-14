import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import type { MailDeliveryChannel, MailDeliveryStatus } from '../src/types.ts';

export interface SmtpRuntimeConfig {
  host: string;
  port: number;
  user: string;
  pass: string;
  from?: string;
}

const SMTP_CONFIG_FILE = path.resolve(process.cwd(), 'data', '.smtp-config.json');

function loadSavedSmtpConfig(): SmtpRuntimeConfig | null {
  try {
    if (!fs.existsSync(SMTP_CONFIG_FILE)) return null;
    const raw = JSON.parse(fs.readFileSync(SMTP_CONFIG_FILE, 'utf8')) as Partial<SmtpRuntimeConfig>;
    if (raw.host && raw.user && raw.pass) {
      return {
        host: String(raw.host).trim(),
        port: Number(raw.port) || 465,
        user: String(raw.user).trim(),
        pass: String(raw.pass).trim(),
        from: raw.from ? String(raw.from).trim() : undefined,
      };
    }
  } catch {
    // ignore malformed file
  }
  return null;
}

export function getActiveSmtpConfig(): SmtpRuntimeConfig | null {
  const envHost = (process.env.SMTP_HOST || '').trim();
  const envUser = (process.env.SMTP_USER || '').trim();
  const envPass = (process.env.SMTP_PASS || '').trim();
  if (envHost && envUser && envPass) {
    return {
      host: envHost,
      port: Number(process.env.SMTP_PORT) || 587,
      user: envUser,
      pass: envPass,
      from: (process.env.SMTP_FROM || '').trim() || undefined,
    };
  }
  return loadSavedSmtpConfig();
}

export const DEFAULT_SENDER_EMAIL = 'lvprasaderva@gmail.com';

export function getSmtpPublicStatus(): {
  configured: boolean;
  host: string;
  port: number;
  user: string;
} {
  const cfg = getActiveSmtpConfig();
  if (!cfg) {
    return { configured: false, host: 'smtp.gmail.com', port: 465, user: DEFAULT_SENDER_EMAIL };
  }
  return {
    configured: true,
    host: cfg.host,
    port: cfg.port,
    user: cfg.user,
  };
}

export async function verifyAndSaveSmtpConfig(config: SmtpRuntimeConfig): Promise<void> {
  const clean: SmtpRuntimeConfig = {
    host: config.host.trim() || 'smtp.gmail.com',
    port: Number(config.port) || 465,
    user: config.user.trim(),
    pass: config.pass.replace(/\s+/g, '').trim(),
    from: config.from?.trim() || undefined,
  };

  const testTransporter = nodemailer.createTransport({
    host: clean.host,
    port: clean.port,
    secure: clean.port === 465,
    auth: { user: clean.user, pass: clean.pass },
  });
  await testTransporter.verify();
  testTransporter.close();

  const dir = path.dirname(SMTP_CONFIG_FILE);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(SMTP_CONFIG_FILE, JSON.stringify(clean), 'utf8');
  if (cachedTransporter) {
    cachedTransporter.close();
    cachedTransporter = null;
    cachedTransportKey = '';
  }
}

export function clearSavedSmtpConfig(): void {
  try {
    if (fs.existsSync(SMTP_CONFIG_FILE)) {
      fs.unlinkSync(SMTP_CONFIG_FILE);
    }
  } catch {
    // ignore
  }
  if (cachedTransporter) {
    cachedTransporter.close();
    cachedTransporter = null;
    cachedTransportKey = '';
  }
}

export interface RenderedEmailTemplate {
  subject: string;
  text: string;
  html: string;
  certificateId?: string;
}

export interface EmailDispatchResult {
  status: MailDeliveryStatus;
  channel: MailDeliveryChannel;
  sentAt?: string;
  error?: string;
}

export function isSmtpConfigured(): boolean {
  return getActiveSmtpConfig() !== null;
}

export function sanitizeHeaderValue(raw: string): string {
  return String(raw ?? '')
    .replace(/[\r\n]+/g, ' ')
    .trim();
}

export function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatReadableDate(dateIso: string): string {
  if (!dateIso) return 'TBA';
  const parsed = new Date(`${dateIso}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return dateIso;
  return parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function wrapBrandedHtml(params: {
  eyebrow: string;
  accentColor: string;
  heading: string;
  bodyHtml: string;
  signature: string;
}): string {
  const eyebrow = escapeHtml(params.eyebrow);
  const heading = escapeHtml(params.heading);
  const signature = escapeHtml(params.signature).replace(/\n/g, '<br />');
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${heading}</title>
</head>
<body style="margin:0;padding:0;background-color:#F4F6F9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111827;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F4F6F9;padding:28px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background-color:#FFFFFF;border:1px solid #E5E7EB;border-radius:10px;overflow:hidden;">
          <tr>
            <td style="height:5px;background:linear-gradient(90deg,#4285F4 0%,#EA4335 33%,#FBBC04 66%,#34A853 100%);font-size:0;line-height:0;">&nbsp;</td>
          </tr>
          <tr>
            <td style="padding:24px 28px 16px 28px;border-bottom:1px solid #E5E7EB;">
              <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:${params.accentColor};margin-bottom:6px;">
                ${eyebrow}
              </div>
              <div style="font-size:20px;font-weight:700;color:#111827;line-height:1.3;">
                ${heading}
              </div>
              <div style="font-size:12px;color:#6B7280;margin-top:4px;">
                GDG ON CAMPUS-SVREC — SVR Engineering College, Nandyal
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 28px;font-size:14px;line-height:1.65;color:#1F2937;">
              ${params.bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px;background-color:#FAF9F6;border-top:1px solid #E5E7EB;font-size:12px;line-height:1.6;color:#4B5563;">
              <div style="font-weight:600;color:#111827;margin-bottom:4px;">${signature}</div>
              <div>Career Development Centre (CDC) &amp; GDG ON CAMPUS-SVREC · SVR Engineering College, Nandyal</div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildEventRegistrationEmail(params: {
  attendeeName: string;
  attendeeEmail: string;
  registrationId: string;
  rollNumber: string;
  department: string;
  eventTitle: string;
  eventDate: string;
  eventTime: string;
  eventVenue: string;
  signature: string;
}): RenderedEmailTemplate {
  const readableDate = formatReadableDate(params.eventDate);
  const subject = sanitizeHeaderValue(
    `Registration Confirmed: ${params.eventTitle} [${params.registrationId}]`
  );

  const text = [
    `Hello ${params.attendeeName},`,
    '',
    `Your registration for "${params.eventTitle}" with GDG ON CAMPUS-SVREC has been successfully completed!`,
    '',
    'REGISTRATION CONFIRMATION DETAILS',
    `Registration ID : ${params.registrationId}`,
    `Event           : ${params.eventTitle}`,
    `Date            : ${readableDate}`,
    `Time            : ${params.eventTime}`,
    `Venue           : ${params.eventVenue}`,
    `Student Name    : ${params.attendeeName}`,
    `Roll Number     : ${params.rollNumber || 'N/A'}`,
    `Academic Program: ${params.department}`,
    `Official Email  : ${params.attendeeEmail}`,
    '',
    'Please carry your SVREC College ID card and show this Registration ID at the event check-in desk.',
    '',
    params.signature,
  ].join('\n');

  const bodyHtml = `
    <p style="margin:0 0 14px 0;">Hello <strong>${escapeHtml(params.attendeeName)}</strong>,</p>
    <p style="margin:0 0 18px 0;">
      Your registration for <strong>${escapeHtml(params.eventTitle)}</strong> has been
      <strong style="color:#1E8E3E;">successfully completed</strong>. Your seat is reserved—please save the check-in pass details below.
    </p>
    <div style="background-color:#F0FDF4;border:1px solid #BBF7D0;border-radius:8px;padding:14px 16px;margin-bottom:18px;">
      <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#15803D;">
        Official Check-In Pass ID
      </div>
      <div style="font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:18px;font-weight:700;color:#111827;margin-top:4px;">
        ${escapeHtml(params.registrationId)}
      </div>
    </div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #E5E7EB;border-radius:8px;overflow:hidden;margin-bottom:18px;font-size:13px;">
      <tr>
        <td style="padding:10px 14px;background-color:#F9FAFB;color:#6B7280;border-bottom:1px solid #E5E7EB;width:36%;">Event</td>
        <td style="padding:10px 14px;font-weight:600;color:#111827;border-bottom:1px solid #E5E7EB;">${escapeHtml(params.eventTitle)}</td>
      </tr>
      <tr>
        <td style="padding:10px 14px;background-color:#F9FAFB;color:#6B7280;border-bottom:1px solid #E5E7EB;">Date &amp; Time</td>
        <td style="padding:10px 14px;color:#111827;border-bottom:1px solid #E5E7EB;">${escapeHtml(readableDate)} · ${escapeHtml(params.eventTime)}</td>
      </tr>
      <tr>
        <td style="padding:10px 14px;background-color:#F9FAFB;color:#6B7280;border-bottom:1px solid #E5E7EB;">Venue</td>
        <td style="padding:10px 14px;color:#111827;border-bottom:1px solid #E5E7EB;">${escapeHtml(params.eventVenue)}</td>
      </tr>
      <tr>
        <td style="padding:10px 14px;background-color:#F9FAFB;color:#6B7280;border-bottom:1px solid #E5E7EB;">Roll Number</td>
        <td style="padding:10px 14px;font-family:ui-monospace,monospace;color:#111827;border-bottom:1px solid #E5E7EB;">${escapeHtml(params.rollNumber || 'N/A')}</td>
      </tr>
      <tr>
        <td style="padding:10px 14px;background-color:#F9FAFB;color:#6B7280;">Academic Program</td>
        <td style="padding:10px 14px;color:#111827;">${escapeHtml(params.department)}</td>
      </tr>
    </table>
    <p style="margin:0;font-size:13px;color:#4B5563;">
      Please arrive 15 minutes early with your SVREC ID card and present your Check-In Pass ID at the registration desk.
    </p>
  `;

  return {
    subject,
    text,
    html: wrapBrandedHtml({
      eyebrow: 'Registration Confirmed',
      accentColor: '#34A853',
      heading: 'Successful Completed Registration',
      bodyHtml,
      signature: params.signature,
    }),
  };
}

export function buildRsvpDecisionEmail(params: {
  attendeeName: string;
  registrationId: string;
  eventTitle: string;
  eventDate: string;
  eventVenue: string;
  decision: 'approved' | 'declined';
  signature: string;
}): RenderedEmailTemplate {
  const readableDate = formatReadableDate(params.eventDate);
  const approved = params.decision === 'approved';
  const subject = sanitizeHeaderValue(
    approved
      ? `Registration Approved: ${params.eventTitle} [${params.registrationId}]`
      : `Registration Update: ${params.eventTitle} [${params.registrationId}]`
  );

  const text = approved
    ? [
        `Hello ${params.attendeeName},`,
        '',
        `Great news! Your registration (${params.registrationId}) for "${params.eventTitle}" on ${readableDate} at ${params.eventVenue} has been APPROVED by the GDG ON CAMPUS-SVREC Organizers.`,
        '',
        'We look forward to seeing you at the venue. Please bring your college ID card.',
        '',
        params.signature,
      ].join('\n')
    : [
        `Hello ${params.attendeeName},`,
        '',
        `Your registration (${params.registrationId}) for "${params.eventTitle}" on ${readableDate} could not be confirmed at this time.`,
        '',
        'If you believe this was in error or have questions, please contact the GDG ON CAMPUS-SVREC Organizers at the CDC office.',
        '',
        params.signature,
      ].join('\n');

  const bodyHtml = approved
    ? `
      <p style="margin:0 0 14px 0;">Hello <strong>${escapeHtml(params.attendeeName)}</strong>,</p>
      <p style="margin:0 0 16px 0;">
        Great news! Your event sign-up (<strong>${escapeHtml(params.registrationId)}</strong>) for
        <strong>${escapeHtml(params.eventTitle)}</strong> has been <strong style="color:#1E8E3E;">approved</strong> by the GDG ON CAMPUS-SVREC team.
      </p>
      <div style="padding:14px 16px;border-radius:8px;background-color:#F0FDF4;border:1px solid #BBF7D0;font-size:13px;color:#14532D;">
        <strong>Date:</strong> ${escapeHtml(readableDate)}<br />
        <strong>Venue:</strong> ${escapeHtml(params.eventVenue)}
      </div>
    `
    : `
      <p style="margin:0 0 14px 0;">Hello <strong>${escapeHtml(params.attendeeName)}</strong>,</p>
      <p style="margin:0 0 16px 0;">
        Your registration (<strong>${escapeHtml(params.registrationId)}</strong>) for
        <strong>${escapeHtml(params.eventTitle)}</strong> on ${escapeHtml(readableDate)} was marked as <strong>declined</strong>.
      </p>
      <p style="margin:0;font-size:13px;color:#4B5563;">
        Please reach out to the GDG ON CAMPUS-SVREC Organizers or CDC desk if you have any questions.
      </p>
    `;

  return {
    subject,
    text,
    html: wrapBrandedHtml({
      eyebrow: approved ? 'Seat Approved' : 'Registration Update',
      accentColor: approved ? '#34A853' : '#EA4335',
      heading: approved ? 'Your Event Seat Is Approved' : 'Event Registration Status Update',
      bodyHtml,
      signature: params.signature,
    }),
  };
}

export function buildWelcomeEmail(params: {
  memberName: string;
  memberEmail: string;
  title: string;
  domain: string;
  signature: string;
}): RenderedEmailTemplate {
  const subject = sanitizeHeaderValue(
    `Welcome to GDG ON CAMPUS-SVREC`
  );

  const text = [
    `Hello ${params.memberName},`,
    '',
    'Welcome to GDG ON CAMPUS-SVREC (SVR Engineering College, Nandyal)!',
    '',
    `Your official @svrec.ac.in account (${params.memberEmail}) is now active.`,
    `Role  : ${params.title}`,
    `Track : ${params.domain}`,
    '',
    'You can now explore upcoming campus workshops, study jams, hackathons, and reserve seats directly from the GDG ON CAMPUS-SVREC portal.',
    '',
    params.signature,
  ].join('\n');

  const bodyHtml = `
    <p style="margin:0 0 14px 0;">Hello <strong>${escapeHtml(params.memberName)}</strong>,</p>
    <p style="margin:0 0 16px 0;">
      Welcome to <strong>GDG ON CAMPUS-SVREC</strong>! Your official
      <span style="font-family:ui-monospace,monospace;">${escapeHtml(params.memberEmail)}</span> account is now active.
    </p>
    <div style="padding:14px 16px;border-radius:8px;background-color:#EFF6FF;border:1px solid #BFDBFE;font-size:13px;color:#1E3A8A;margin-bottom:16px;">
      <strong>Role:</strong> ${escapeHtml(params.title)}<br />
      <strong>Track:</strong> ${escapeHtml(params.domain)}
    </div>
    <p style="margin:0;font-size:13px;color:#4B5563;">
      Watch for upcoming AI, Android, Cloud, and Web hands-on workshops co-hosted with CDC Nandyal.
    </p>
  `;

  return {
    subject,
    text,
    html: wrapBrandedHtml({
      eyebrow: 'Account Activated',
      accentColor: '#4285F4',
      heading: 'Welcome to GDG ON CAMPUS-SVREC',
      bodyHtml,
      signature: params.signature,
    }),
  };
}

export function buildInformationBroadcastEmail(params: {
  recipientName: string;
  subject: string;
  headline: string;
  messageBody: string;
  actionLabel?: string;
  actionUrl?: string;
  signature: string;
}): RenderedEmailTemplate {
  const cleanSubject = sanitizeHeaderValue(params.subject);
  const safeUrl =
    params.actionUrl && /^https?:\/\//i.test(params.actionUrl.trim())
      ? params.actionUrl.trim()
      : '';

  const textLines = [
    `Hello ${params.recipientName},`,
    '',
    params.messageBody.trim(),
  ];
  if (safeUrl) {
    textLines.push('', `${params.actionLabel || 'More details'}: ${safeUrl}`);
  }
  textLines.push('', params.signature);

  const paragraphsHtml = params.messageBody
    .trim()
    .split(/\n{2,}/)
    .map(
      (block) =>
        `<p style="margin:0 0 14px 0;">${escapeHtml(block).replace(/\n/g, '<br />')}</p>`
    )
    .join('');

  const ctaHtml = safeUrl
    ? `<div style="margin-top:20px;">
         <a href="${escapeHtml(safeUrl)}" style="display:inline-block;padding:10px 18px;background-color:#4285F4;color:#FFFFFF;text-decoration:none;border-radius:6px;font-weight:600;font-size:13px;">
           ${escapeHtml(params.actionLabel || 'View Details')}
         </a>
       </div>`
    : '';

  return {
    subject: cleanSubject,
    text: textLines.join('\n'),
    html: wrapBrandedHtml({
      eyebrow: 'Official Chapter Information',
      accentColor: '#4285F4',
      heading: params.headline || cleanSubject,
      bodyHtml: `<p style="margin:0 0 14px 0;">Hello <strong>${escapeHtml(params.recipientName)}</strong>,</p>${paragraphsHtml}${ctaHtml}`,
      signature: params.signature,
    }),
  };
}

export function buildCertificateEmail(params: {
  recipientName: string;
  recipientEmail: string;
  certificateType: string;
  eventTitle: string;
  eventDate: string;
  issuerName: string;
  customNote?: string;
  certificateUrl?: string;
  certificateId?: string;
  signature: string;
}): RenderedEmailTemplate {
  const certId =
    params.certificateId ||
    `GDG-SVREC-CERT-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
  const readableDate = formatReadableDate(params.eventDate);
  const safeUrl =
    params.certificateUrl && /^https?:\/\//i.test(params.certificateUrl.trim())
      ? params.certificateUrl.trim()
      : '';

  const subject = sanitizeHeaderValue(
    `${params.certificateType} — ${params.eventTitle} [${certId}]`
  );

  const textLines = [
    `Congratulations ${params.recipientName}!`,
    '',
    `GDG ON CAMPUS-SVREC (SVR Engineering College, Nandyal) is proud to present this ${params.certificateType} for your active involvement in:`,
    '',
    `Event          : ${params.eventTitle}`,
    `Date           : ${readableDate}`,
    `Recipient      : ${params.recipientName} (${params.recipientEmail})`,
    `Certificate ID : ${certId}`,
    `Issued By      : ${params.issuerName}`,
  ];
  if (params.customNote?.trim()) {
    textLines.push('', params.customNote.trim());
  }
  if (safeUrl) {
    textLines.push('', `Download / Verify Certificate: ${safeUrl}`);
  }
  textLines.push('', params.signature);

  const customNoteHtml = params.customNote?.trim()
    ? `<p style="margin:0 0 16px 0;font-size:13px;color:#374151;">${escapeHtml(params.customNote.trim()).replace(/\n/g, '<br />')}</p>`
    : '';

  const linkHtml = safeUrl
    ? `<div style="margin:18px 0 6px 0;text-align:center;">
         <a href="${escapeHtml(safeUrl)}" style="display:inline-block;padding:11px 22px;background-color:#34A853;color:#FFFFFF;text-decoration:none;border-radius:6px;font-weight:600;font-size:13px;">
           Download / View Certificate
         </a>
       </div>`
    : '';

  const bodyHtml = `
    <div style="border:2px solid #4285F4;border-radius:10px;padding:24px 20px;background-color:#FAF9F6;text-align:center;margin-bottom:18px;">
      <div style="font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#4285F4;margin-bottom:8px;">
        ${escapeHtml(params.certificateType)}
      </div>
      <div style="font-size:12px;color:#6B7280;margin-bottom:6px;">This is proudly presented to</div>
      <div style="font-size:24px;font-weight:700;color:#111827;margin-bottom:10px;">
        ${escapeHtml(params.recipientName)}
      </div>
      <div style="font-size:13px;color:#374151;line-height:1.6;margin-bottom:14px;">
        for successfully participating in <strong>${escapeHtml(params.eventTitle)}</strong><br />
        hosted on <strong>${escapeHtml(readableDate)}</strong> by GDG ON CAMPUS-SVREC.
      </div>
      <div style="display:inline-block;padding:6px 14px;border-radius:6px;background-color:#FFFFFF;border:1px solid #E5E7EB;font-family:ui-monospace,monospace;font-size:12px;font-weight:700;color:#111827;">
        Certificate ID: ${escapeHtml(certId)}
      </div>
      <div style="font-size:12px;color:#6B7280;margin-top:12px;">
        Authorized by <strong style="color:#111827;">${escapeHtml(params.issuerName)}</strong>
      </div>
    </div>
    ${customNoteHtml}
    ${linkHtml}
  `;

  return {
    subject,
    text: textLines.join('\n'),
    html: wrapBrandedHtml({
      eyebrow: 'Official Digital Certificate',
      accentColor: '#FBBC04',
      heading: params.certificateType,
      bodyHtml,
      signature: params.signature,
    }),
    certificateId: certId,
  };
}

let cachedTransporter: Transporter | null = null;
let cachedTransportKey = '';

function getSmtpTransporter(): { transporter: Transporter; from: string } | null {
  const cfg = getActiveSmtpConfig();
  if (!cfg) return null;
  const key = `${cfg.host}:${cfg.port}:${cfg.user}:${cfg.pass.length}`;
  if (!cachedTransporter || cachedTransportKey !== key) {
    if (cachedTransporter) {
      cachedTransporter.close();
    }
    cachedTransporter = nodemailer.createTransport({
      pool: true,
      maxConnections: 5,
      maxMessages: 100,
      host: cfg.host,
      port: cfg.port,
      secure: cfg.port === 465,
      auth: { user: cfg.user, pass: cfg.pass },
    });
    cachedTransportKey = key;
  }
  const from =
    sanitizeHeaderValue(cfg.from || '') ||
    `GDG ON CAMPUS-SVREC <${sanitizeHeaderValue(cfg.user)}>`;
  return { transporter: cachedTransporter, from };
}

export async function dispatchEmailOrQueue(params: {
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<EmailDispatchResult> {
  const resolved = getSmtpTransporter();
  if (!resolved) {
    return {
      status: 'queued',
      channel: 'queued',
    };
  }

  try {
    await resolved.transporter.sendMail({
      from: resolved.from,
      to: sanitizeHeaderValue(params.to),
      subject: sanitizeHeaderValue(params.subject),
      text: params.text,
      html: params.html,
    });
    return {
      status: 'sent',
      channel: 'smtp',
      sentAt: new Date().toISOString(),
    };
  } catch (err) {
    return {
      status: 'failed',
      channel: 'smtp',
      error: err instanceof Error ? err.message : 'SMTP delivery failed.',
    };
  }
}
