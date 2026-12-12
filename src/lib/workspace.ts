import { getWorkspaceAccessToken } from './firebase';

function requireAccessToken(): string {
  const token = getWorkspaceAccessToken();
  if (!token) {
    throw new Error(
      'Please click "Sign in with Google" to authorize Google Forms, Google Sheets, and Gmail for this session.'
    );
  }
  return token;
}

async function googleApiFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const token = requireAccessToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, { ...init, headers });
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!res.ok) {
    const apiErr =
      typeof data === 'object' &&
      data !== null &&
      'error' in data &&
      typeof (data as { error?: { message?: string } }).error?.message === 'string'
        ? (data as { error: { message: string } }).error.message
        : `Google API request failed (${res.status})`;
    if (res.status === 401) {
      throw new Error(
        'Your Google session token expired. Please click "Sign in with Google" again to reconnect.'
      );
    }
    throw new Error(apiErr);
  }

  return data as T;
}

// ---------------------------------------------------------------------------
// GOOGLE FORMS API
// ---------------------------------------------------------------------------

export interface CreatedGoogleForm {
  formId: string;
  title: string;
  responderUri: string;
  editUrl: string;
}

export interface GoogleFormSummary {
  formId: string;
  title: string;
  description: string;
  responderUri: string;
  questionCount: number;
  responseCount: number;
  recentResponses: Array<{
    responseId: string;
    submittedAt: string;
    respondentEmail?: string;
    answersPreview: string[];
  }>;
}

export function extractGoogleFormId(input: string): string {
  const trimmed = input.trim();
  const match = trimmed.match(/\/forms\/d\/(?:e\/)?([a-zA-Z0-9_-]+)/);
  if (match && match[1]) return match[1];
  return trimmed;
}

export async function createEventRegistrationForm(params: {
  title: string;
  date: string;
  venue: string;
  domain: string;
}): Promise<CreatedGoogleForm> {
  const formTitle = `${params.title} — GDG ON CAMPUS-SVREC Registration`;
  const created = await googleApiFetch<{
    formId: string;
    responderUri?: string;
    info?: { title?: string };
  }>('https://forms.googleapis.com/v1/forms', {
    method: 'POST',
    body: JSON.stringify({
      info: {
        title: formTitle,
        documentTitle: formTitle,
      },
    }),
  });

  const safeFormId = encodeURIComponent(created.formId.trim());

  await googleApiFetch(`https://forms.googleapis.com/v1/forms/${safeFormId}:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({
      requests: [
        {
          updateFormInfo: {
            info: {
              description: `Official registration form for ${params.title} (${params.domain} Track) hosted by GDG ON CAMPUS-SVREC (SVR Engineering College, Nandyal) on ${params.date} at ${params.venue}.`,
            },
            updateMask: 'description',
          },
        },
        {
          createItem: {
            item: {
              title: 'Full Name',
              questionItem: {
                question: { required: true, textQuestion: { paragraph: false } },
              },
            },
            location: { index: 0 },
          },
        },
        {
          createItem: {
            item: {
              title: 'College Roll Number (e.g. 22AM1A0542)',
              questionItem: {
                question: { required: true, textQuestion: { paragraph: false } },
              },
            },
            location: { index: 1 },
          },
        },
        {
          createItem: {
            item: {
              title: '10-Digit Mobile Number (WhatsApp updates only)',
              questionItem: {
                question: { required: true, textQuestion: { paragraph: false } },
              },
            },
            location: { index: 2 },
          },
        },
        {
          createItem: {
            item: {
              title: 'Academic Program',
              questionItem: {
                question: {
                  required: true,
                  choiceQuestion: {
                    type: 'DROP_DOWN',
                    options: [
                      { value: 'Computer Science & Engineering' },
                      { value: 'Artificial Intelligence & ML' },
                      { value: 'Electronics & Communication' },
                      { value: 'Electrical & Electronics' },
                      { value: 'Mechanical Engineering' },
                      { value: 'Civil Engineering' },
                      { value: 'Other Program' },
                    ],
                  },
                },
              },
            },
            location: { index: 3 },
          },
        },
      ],
    }),
  });

  return {
    formId: created.formId,
    title: created.info?.title || formTitle,
    responderUri:
      created.responderUri || `https://docs.google.com/forms/d/${safeFormId}/viewform`,
    editUrl: `https://docs.google.com/forms/d/${safeFormId}/edit`,
  };
}

export async function fetchGoogleFormSummary(
  rawFormIdOrUrl: string
): Promise<GoogleFormSummary> {
  const formId = extractGoogleFormId(rawFormIdOrUrl);
  if (!formId) {
    throw new Error('Please enter a Google Form ID or link.');
  }
  const safeFormId = encodeURIComponent(formId.trim());

  const [formMeta, responsesRes] = await Promise.all([
    googleApiFetch<{
      formId: string;
      responderUri?: string;
      info?: { title?: string; description?: string };
      items?: unknown[];
    }>(`https://forms.googleapis.com/v1/forms/${safeFormId}`),
    googleApiFetch<{
      responses?: Array<{
        responseId: string;
        lastSubmittedTime?: string;
        respondentEmail?: string;
        answers?: Record<
          string,
          { textAnswers?: { answers?: Array<{ value?: string }> } }
        >;
      }>;
    }>(`https://forms.googleapis.com/v1/forms/${safeFormId}/responses`),
  ]);

  const responses = responsesRes.responses ?? [];
  return {
    formId: formMeta.formId,
    title: formMeta.info?.title || 'Untitled Form',
    description: formMeta.info?.description || '',
    responderUri:
      formMeta.responderUri || `https://docs.google.com/forms/d/${safeFormId}/viewform`,
    questionCount: Array.isArray(formMeta.items) ? formMeta.items.length : 0,
    responseCount: responses.length,
    recentResponses: responses.slice(0, 10).map((r) => {
      const values: string[] = [];
      if (r.answers) {
        for (const ans of Object.values(r.answers)) {
          const textVals = ans.textAnswers?.answers
            ?.map((a) => a.value)
            .filter((v): v is string => Boolean(v));
          if (textVals && textVals.length > 0) {
            values.push(textVals.join(', '));
          }
        }
      }
      return {
        responseId: r.responseId,
        submittedAt: r.lastSubmittedTime || '',
        respondentEmail: r.respondentEmail,
        answersPreview: values.slice(0, 4),
      };
    }),
  };
}

// ---------------------------------------------------------------------------
// GOOGLE SHEETS API
// ---------------------------------------------------------------------------

export interface CreatedGoogleSheet {
  spreadsheetId: string;
  spreadsheetUrl: string;
  title: string;
  sheetName: string;
  rowsWritten: number;
}

export interface GoogleSheetPreview {
  spreadsheetId: string;
  title: string;
  sheetName: string;
  rows: string[][];
}

export function extractSpreadsheetId(input: string): string {
  const trimmed = input.trim();
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (match && match[1]) return match[1];
  return trimmed;
}

export async function exportRowsToGoogleSheet(params: {
  title: string;
  headers: string[];
  rows: Array<Array<string | number>>;
}): Promise<CreatedGoogleSheet> {
  const created = await googleApiFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { title?: string } }>;
  }>('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    body: JSON.stringify({
      properties: { title: params.title },
    }),
  });

  const safeId = encodeURIComponent(created.spreadsheetId.trim());
  // Always derive the first sheet tab title from spreadsheet metadata rather than hardcoding "Sheet1"
  const actualSheetTitle =
    created.sheets?.[0]?.properties?.title?.trim() || 'Sheet1';
  const escapedTab = actualSheetTitle.replace(/'/g, "''");
  const range = encodeURIComponent(`'${escapedTab}'!A1`);

  const values = [params.headers, ...params.rows];

  await googleApiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${safeId}/values/${range}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      body: JSON.stringify({
        majorDimension: 'ROWS',
        values,
      }),
    }
  );

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl:
      created.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${safeId}/edit`,
    title: created.properties?.title || params.title,
    sheetName: actualSheetTitle,
    rowsWritten: params.rows.length,
  };
}

export async function readGoogleSheetPreview(
  rawIdOrUrl: string
): Promise<GoogleSheetPreview> {
  const spreadsheetId = extractSpreadsheetId(rawIdOrUrl);
  if (!spreadsheetId) {
    throw new Error('Please enter a Google Sheet ID or link.');
  }
  const safeId = encodeURIComponent(spreadsheetId.trim());

  const meta = await googleApiFetch<{
    properties?: { title?: string };
    sheets?: Array<{ properties?: { title?: string } }>;
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${safeId}?fields=properties.title,sheets.properties.title`
  );

  const firstSheetTitle = meta.sheets?.[0]?.properties?.title?.trim();
  if (!firstSheetTitle) {
    throw new Error('No worksheets were found in this Google Sheet.');
  }
  const escapedTab = firstSheetTitle.replace(/'/g, "''");
  const range = encodeURIComponent(`'${escapedTab}'!A1:H20`);

  const valuesRes = await googleApiFetch<{ values?: string[][] }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${safeId}/values/${range}`
  );

  return {
    spreadsheetId,
    title: meta.properties?.title || 'Google Sheet',
    sheetName: firstSheetTitle,
    rows: valuesRes.values ?? [],
  };
}

// ---------------------------------------------------------------------------
// GMAIL API
// ---------------------------------------------------------------------------

export interface GmailMessagePreview {
  id: string;
  subject: string;
  from: string;
  date: string;
  snippet: string;
}

function toBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function sendChapterEmail(params: {
  to: string;
  subject: string;
  body: string;
}): Promise<{ id: string }> {
  const cleanTo = params.to.replace(/[\r\n]+/g, '').trim();
  const cleanSubject = params.subject.replace(/[\r\n]+/g, ' ').trim();
  const cleanBody = params.body.trim();

  if (!cleanTo || !cleanSubject || !cleanBody) {
    throw new Error('Recipient email, subject, and message body are required.');
  }

  const rfc2822 = [
    `To: ${cleanTo}`,
    `Subject: ${cleanSubject}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'MIME-Version: 1.0',
    '',
    cleanBody,
  ].join('\r\n');

  const raw = toBase64Url(rfc2822);
  return googleApiFetch<{ id: string }>(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    {
      method: 'POST',
      body: JSON.stringify({ raw }),
    }
  );
}

export async function sendHtmlChapterEmail(params: {
  to: string;
  subject: string;
  textBody: string;
  htmlBody?: string;
}): Promise<{ id: string }> {
  const cleanTo = params.to.replace(/[\r\n]+/g, '').trim();
  const cleanSubject = params.subject.replace(/[\r\n]+/g, ' ').trim();
  const cleanText = params.textBody.trim();
  const cleanHtml = params.htmlBody?.trim();

  if (!cleanTo || !cleanSubject || (!cleanText && !cleanHtml)) {
    throw new Error('Recipient email, subject, and message body are required.');
  }

  if (!cleanHtml) {
    return sendChapterEmail({ to: cleanTo, subject: cleanSubject, body: cleanText });
  }

  const boundary = `gdg_svrec_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const rfc2822 = [
    `To: ${cleanTo}`,
    `Subject: ${cleanSubject}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    cleanText || cleanSubject,
    '',
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    cleanHtml,
    '',
    `--${boundary}--`,
  ].join('\r\n');

  const raw = toBase64Url(rfc2822);
  return googleApiFetch<{ id: string }>(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    {
      method: 'POST',
      body: JSON.stringify({ raw }),
    }
  );
}

export async function listRecentGmailMessages(
  maxResults = 6
): Promise<GmailMessagePreview[]> {
  const listRes = await googleApiFetch<{
    messages?: Array<{ id: string }>;
  }>(`https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${maxResults}`);

  const ids = (listRes.messages ?? []).slice(0, maxResults);
  if (ids.length === 0) return [];

  const details = await Promise.all(
    ids.map((m) =>
      googleApiFetch<{
        id: string;
        snippet?: string;
        payload?: { headers?: Array<{ name: string; value: string }> };
      }>(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(m.id)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`
      )
    )
  );

  return details.map((d) => {
    const headers = d.payload?.headers ?? [];
    const getHeader = (name: string) =>
      headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';
    return {
      id: d.id,
      subject: getHeader('Subject') || '(No subject)',
      from: getHeader('From') || 'Unknown sender',
      date: getHeader('Date') || '',
      snippet: d.snippet || '',
    };
  });
}
