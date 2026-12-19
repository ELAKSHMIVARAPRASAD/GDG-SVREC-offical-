import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import dotenv from 'dotenv';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import {
  DEFAULT_GALLERY_ITEMS,
  DEFAULT_TEAM_SPOTLIGHTS,
  escapeCsvCell,
  hashPassword,
  hashPasswordAsync,
  sanitizeHttpUrl,
  store,
  verifyPassword,
  verifyPasswordAsync,
} from './server/store.ts';
import type { StoredMember } from './server/store.ts';
import {
  buildCertificateEmail,
  buildEventRegistrationEmail,
  buildInformationBroadcastEmail,
  buildRsvpDecisionEmail,
  buildWelcomeEmail,
  clearSavedSmtpConfig,
  dispatchEmailOrQueue,
  getSmtpPublicStatus,
  isSmtpConfigured,
  sanitizeHeaderValue,
  verifyAndSaveSmtpConfig,
} from './server/mailer.ts';
import type {
  AdminAnalytics,
  AuthUser,
  CalendarCategory,
  Domain,
  GalleryItem,
  LaunchState,
  MailCategory,
  Member,
  MemberTitle,
  OverviewResponse,
  PreparedMailItem,
  ResourceCategory,
  ReviewStatus,
  RsvpEmailNotification,
  TaskPriority,
  TaskStatus,
} from './src/types.ts';

dotenv.config();

interface AuthedRequest extends Request {
  user?: StoredMember;
  authToken?: string;
}

const VALID_DOMAINS: Domain[] = ['Organizers', 'Technical', 'Social Media'];
const VALID_TITLES: MemberTitle[] = [
  'Organizer',
  'Core Member',
  'Associate Team',
  'Community Member',
];
const VALID_TASK_STATUSES: TaskStatus[] = ['Pending', 'In Progress', 'In Review', 'Completed'];
const VALID_PRIORITIES: TaskPriority[] = ['High', 'Medium', 'Low'];
const VALID_REVIEWS: ReviewStatus[] = ['Pending Review', 'Approved', 'Needs Revision'];
const VALID_CAL_CATEGORIES: CalendarCategory[] = [
  'Workshops/Events',
  'Core Meetings',
  'Project Deadlines',
  'Hackathons/Milestones',
];
const VALID_RES_CATEGORIES: ResourceCategory[] = [
  'Brand Logos',
  'Slide Decks',
  'GitHub Repos',
  'Event Templates',
];

function trimStr(value: unknown, maxLen = 500): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function isEligibleWorkRole(title: MemberTitle): boolean {
  return title === 'Organizer' || title === 'Core Member' || title === 'Associate Team';
}

function hasWorkHubAccess(member: StoredMember | undefined): boolean {
  if (!member || member.status !== 'active') return false;
  if (member.role === 'admin') return true;
  return isEligibleWorkRole(member.title) && member.workHubAccess === true;
}

function hasMeetingsAccess(member: StoredMember | undefined): boolean {
  if (!member || member.status !== 'active') return false;
  if (member.role === 'admin') return true;
  return isEligibleWorkRole(member.title) && member.meetingsAccess === true;
}

function toAuthUser(member: StoredMember): AuthUser {
  return {
    id: member.id,
    name: member.name,
    email: member.email ?? '',
    role: member.role,
    title: member.title,
    domain: member.domain,
    department: member.department,
    year: member.year,
    workHubAccess: hasWorkHubAccess(member),
    meetingsAccess: hasMeetingsAccess(member),
  };
}

function toPublicMember(
  member: StoredMember,
  includeEmail: boolean,
  taskStats?: Map<string, { assigned: number; completed: number }>
): Member {
  let assigned = 0;
  let completedTasks = 0;
  if (taskStats) {
    const entry = taskStats.get(member.id);
    if (entry) {
      assigned = entry.assigned;
      completedTasks = entry.completed;
    }
  } else {
    const state = store.getState();
    for (const t of state.tasks) {
      if (t.assigneeId === member.id) {
        assigned += 1;
        if (t.status === 'Completed') completedTasks += 1;
      }
    }
  }
  const completionRate =
    assigned > 0 ? Math.round((completedTasks / assigned) * 100) : 100;

  return {
    id: member.id,
    name: member.name,
    ...(includeEmail ? { email: member.email } : {}),
    role: member.role,
    title: member.title,
    domain: member.domain,
    department: member.department,
    year: member.year,
    linkedinUrl: member.linkedinUrl,
    githubUrl: member.githubUrl,
    bio: member.bio,
    status: member.status,
    joinedAt: member.joinedAt,
    workHubAccess: hasWorkHubAccess(member),
    meetingsAccess: hasMeetingsAccess(member),
    tasksAssigned: assigned,
    tasksCompleted: completedTasks,
    completionRate,
  };
}

const SESSION_COOKIE_NAME = 'gdg_session';

function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) result[key] = decodeURIComponent(val);
  }
  return result;
}

function isSecureRequest(req: Request): boolean {
  const forwardedProto = req.headers['x-forwarded-proto'];
  if (typeof forwardedProto === 'string') {
    return forwardedProto.split(',')[0].trim() === 'https';
  }
  return req.secure;
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  const secure = isSecureRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'Max-Age=604800',
    secure ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (secure) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response): void {
  const secure = isSecureRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    secure ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (secure) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const token = header.slice('Bearer '.length).trim();
    if (token.length > 0) return token;
  }
  const cookies = parseCookieHeader(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  return cookieToken && cookieToken.length > 0 ? cookieToken : null;
}

function optionalAuth(req: AuthedRequest, _res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (token) {
    const member = store.resolveSession(token);
    if (member) {
      req.user = member;
      req.authToken = token;
    }
  }
  next();
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const member = store.resolveSession(token);
  if (!member) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  req.user = member;
  req.authToken = token;
  next();
}

function isVerifiedTeamMember(user: StoredMember | undefined): boolean {
  if (!user) return false;
  return user.role === 'admin' || user.title !== 'Community Member';
}

function requireTeamMember(req: AuthedRequest, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    if (!isVerifiedTeamMember(req.user)) {
      res.status(403).json({
        error:
          'Internal team workspace access is reserved for verified Organizers, Core Team, and Associate Team members.',
      });
      return;
    }
    next();
  });
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    if (req.user?.role !== 'admin') {
      res.status(403).json({ error: 'Administrator privileges are required for this action.' });
      return;
    }
    next();
  });
}

function requireWorkHubAccess(req: AuthedRequest, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    if (!hasWorkHubAccess(req.user)) {
      res.status(403).json({
        error:
          'Work Allotment & Progress access is restricted to Admin-selected Organizers, Core Team, and Associate Team members.',
      });
      return;
    }
    next();
  });
}

function requireMeetingsAccess(req: AuthedRequest, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    if (!hasMeetingsAccess(req.user)) {
      res.status(403).json({
        error:
          'Meeting Minutes access is restricted to Admin-enabled Organizers, Core Team, and Associate Team members.',
      });
      return;
    }
    next();
  });
}

function getFirebaseApiKey(): string | null {
  try {
    const fbConfigPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const fbConfig = JSON.parse(fs.readFileSync(fbConfigPath, 'utf8')) as { apiKey?: string };
    return fbConfig.apiKey || null;
  } catch {
    return null;
  }
}

async function syncUserToFirebaseAuth(
  email: string,
  password: string,
  displayName: string
): Promise<void> {
  const apiKey = getFirebaseApiKey();
  if (!apiKey || !email || password.length < 6) return;
  try {
    await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          password,
          displayName,
          returnSecureToken: false,
        }),
      }
    );
  } catch {
    // Non-blocking: local DB registration still succeeds even if offline
  }
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Lightweight gzip compression for JSON & text payloads >= 1 KB
  app.use((req, res, next) => {
    const acceptEncoding = String(req.headers['accept-encoding'] || '');
    if (!acceptEncoding.includes('gzip') || req.method === 'HEAD') {
      next();
      return;
    }
    const origJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      const jsonStr = JSON.stringify(body);
      if (jsonStr.length < 1024 || res.headersSent) {
        return origJson(body);
      }
      zlib.gzip(Buffer.from(jsonStr, 'utf8'), { level: 1 }, (err, compressed) => {
        if (err || res.headersSent) {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.send(jsonStr);
          return;
        }
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        res.setHeader('Content-Length', String(compressed.length));
        res.end(compressed);
      });
      return res;
    }) as Response['json'];
    next();
  });

  app.use(express.json({ limit: '10mb' }));

  // Basic security headers (iframe-safe)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Cache static assets so 5,000 concurrent browsers reuse cached images/videos
  app.use('/assets', (_req, res, next) => {
    res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
    next();
  });

  // Per-IP sliding-window rate limiter to protect under heavy load bursts
  const apiRateBuckets = new Map<string, { count: number; resetAt: number }>();
  app.use('/api', (req, res, next) => {
    if (req.path === '/health') {
      next();
      return;
    }
    const now = Date.now();
    const isWrite = req.method !== 'GET' && req.method !== 'HEAD';
    // Generous per-IP limits so 5,000+ students sharing campus Wi-Fi NAT are never throttled
    const limit = isWrite ? 3000 : 15000; // per minute per IP
    const ip = getClientIp(req);
    const key = `${ip}:${isWrite ? 'w' : 'r'}`;
    const bucket = apiRateBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      apiRateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
      next();
      return;
    }
    bucket.count += 1;
    if (bucket.count > limit) {
      const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfter));
      res.status(429).json({
        error: 'Server is experiencing high traffic from this network. Please wait a moment and try again.',
      });
      return;
    }
    next();
  });

  // Micro-cache for heavy public GET responses, keyed by store.getMutationVersion()
  const publicReadCache = new Map<string, { version: number; expiresAt: number; data: unknown }>();
  function getOrComputeCached<T>(key: string, ttlMs: number, compute: () => T): T {
    const version = store.getMutationVersion();
    const now = Date.now();
    const hit = publicReadCache.get(key);
    if (hit && hit.version === version && hit.expiresAt > now) {
      return hit.data as T;
    }
    const data = compute();
    publicReadCache.set(key, { version, expiresAt: now + ttlMs, data });
    if (publicReadCache.size > 500) {
      publicReadCache.clear();
    }
    return data;
  }

  // Health & load diagnostics endpoint
  let lastLoopCheck = Date.now();
  let eventLoopLagMs = 0;
  const loopMonitor = setInterval(() => {
    const now = Date.now();
    eventLoopLagMs = Math.max(0, now - lastLoopCheck - 2000);
    lastLoopCheck = now;
  }, 2000);
  if (typeof loopMonitor.unref === 'function') loopMonitor.unref();

  app.get('/api/health', (_req, res) => {
    const state = store.getState();
    const mem = process.memoryUsage();
    res.json({
      ok: true,
      uptimeSeconds: Math.round(process.uptime()),
      memoryMb: Math.round(mem.rss / (1024 * 1024)),
      heapUsedMb: Math.round(mem.heapUsed / (1024 * 1024)),
      totalMembers: state.members.length,
      activeSessions: state.sessions.length,
      eventLoopLagMs,
    });
  });

  // =========================================================================
  // WEBSITE LAUNCH COUNTDOWN & CELEBRATION ROUTES
  // =========================================================================

  function getNormalizedLaunchState(): LaunchState {
    const state = store.getState();
    const fallback: LaunchState = {
      status: 'idle',
      title: 'GDG ON CAMPUS-SVREC Official Launch',
      subtitle: 'Empowering SVREC Developers · Nandyal',
      targetAt: null,
      launchedAt: null,
      updatedAt: new Date().toISOString(),
    };
    const current = state.launchState ?? fallback;
    if (
      current.status === 'counting' &&
      current.targetAt &&
      Date.now() >= new Date(current.targetAt).getTime()
    ) {
      current.status = 'launched';
      current.launchedAt = current.targetAt;
      current.updatedAt = new Date().toISOString();
      state.launchState = current;
      store.commit();
    }
    return current;
  }

  app.get('/api/launch', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    const launchState = getNormalizedLaunchState();
    res.json({
      launchState,
      serverTime: new Date().toISOString(),
    });
  });

  app.post('/api/admin/launch', requireAdmin, (req: AuthedRequest, res) => {
    const action = req.body?.action;
    const state = store.getState();
    const prev = state.launchState;
    const title =
      trimStr(req.body?.title, 140) ||
      prev?.title ||
      'GDG ON CAMPUS-SVREC Official Launch';
    const subtitle =
      trimStr(req.body?.subtitle, 180) ||
      prev?.subtitle ||
      'Welcome to the SVREC Developer Community';
    const now = Date.now();

    if (action === 'start') {
      let targetMs = 0;
      const rawTargetAt = typeof req.body?.targetAt === 'string' ? req.body.targetAt.trim() : '';
      const durationSec = Number(req.body?.durationSeconds);
      if (rawTargetAt) {
        const parsed = new Date(rawTargetAt).getTime();
        if (!Number.isFinite(parsed) || parsed <= now + 1000) {
          res.status(400).json({ error: 'Please choose a future target date/time.' });
          return;
        }
        targetMs = parsed;
      } else if (Number.isFinite(durationSec) && durationSec >= 3 && durationSec <= 30 * 24 * 3600) {
        targetMs = now + Math.round(durationSec * 1000);
      } else {
        res.status(400).json({ error: 'Countdown duration must be between 3 seconds and 30 days.' });
        return;
      }

      const nextState: LaunchState = {
        status: 'counting',
        title,
        subtitle,
        targetAt: new Date(targetMs).toISOString(),
        launchedAt: null,
        durationSeconds: Math.max(3, Math.round((targetMs - now) / 1000)),
        updatedAt: new Date(now).toISOString(),
      };
      state.launchState = nextState;
      store.logAudit({
        actorName: req.user!.name,
        actorRole: 'admin',
        action: `Started website launch countdown (${nextState.durationSeconds}s) — "${title}"`,
        target: 'website-launch',
        category: 'System',
      });
      store.commit();
      res.json({ launchState: nextState, serverTime: new Date(now).toISOString() });
      return;
    }

    if (action === 'launch_now') {
      const isoNow = new Date(now).toISOString();
      const nextState: LaunchState = {
        status: 'launched',
        title,
        subtitle,
        targetAt: isoNow,
        launchedAt: isoNow,
        durationSeconds: 0,
        updatedAt: isoNow,
      };
      state.launchState = nextState;
      store.logAudit({
        actorName: req.user!.name,
        actorRole: 'admin',
        action: `Launched website immediately with celebration — "${title}"`,
        target: 'website-launch',
        category: 'System',
      });
      store.commit();
      res.json({ launchState: nextState, serverTime: isoNow });
      return;
    }

    if (action === 'reset') {
      const isoNow = new Date(now).toISOString();
      const nextState: LaunchState = {
        status: 'idle',
        title,
        subtitle,
        targetAt: null,
        launchedAt: null,
        updatedAt: isoNow,
      };
      state.launchState = nextState;
      store.logAudit({
        actorName: req.user!.name,
        actorRole: 'admin',
        action: 'Reset website launch timer',
        target: 'website-launch',
        category: 'System',
      });
      store.commit();
      res.json({ launchState: nextState, serverTime: isoNow });
      return;
    }

    res.status(400).json({ error: 'Invalid launch action. Use start, launch_now, or reset.' });
  });

  // =========================================================================
  // AUTHENTICATION & ROLE SWITCHING ROUTES
  // =========================================================================

  app.get('/api/auth/me', optionalAuth, (req: AuthedRequest, res) => {
    if (!req.user) {
      res.json({ user: null, role: 'guest' });
      return;
    }
    res.json({ user: toAuthUser(req.user), role: req.user.role });
  });

  const SVREC_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/i;
  const PHONE_10_RE = /^[0-9]{10}$/;
  const ROLL_NO_RE = /^[A-Z0-9-]{4,24}$/;

  // Brute-force login lockout: block after 5 wrong tries for 15 minutes
  const LOGIN_LOCKOUT_MAX = 5;
  const LOGIN_LOCKOUT_WINDOW_MS = 15 * 60 * 1000;
  const loginAttempts = new Map<string, { count: number; resetAt: number }>();

  function getClientIp(req: Request): string {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.trim()) {
      return forwarded.split(',')[0].trim();
    }
    return req.ip || req.socket.remoteAddress || 'unknown';
  }

  function checkLoginLockout(key: string): number | null {
    const now = Date.now();
    const record = loginAttempts.get(key);
    if (!record) return null;
    if (now >= record.resetAt) {
      loginAttempts.delete(key);
      return null;
    }
    if (record.count >= LOGIN_LOCKOUT_MAX) {
      return Math.max(1, Math.ceil((record.resetAt - now) / 60000));
    }
    return null;
  }

  function recordFailedLogin(key: string): number {
    const now = Date.now();
    const existing = loginAttempts.get(key);
    if (!existing || now >= existing.resetAt) {
      loginAttempts.set(key, { count: 1, resetAt: now + LOGIN_LOCKOUT_WINDOW_MS });
      return 1;
    }
    existing.count += 1;
    return existing.count;
  }

  app.post('/api/auth/login', async (req, res) => {
    const email = trimStr(req.body?.email, 160).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const clientIp = getClientIp(req);
    const attemptKey = `${clientIp}::${email || 'unknown'}`;

    const lockedMinutes = checkLoginLockout(attemptKey);
    if (lockedMinutes !== null) {
      res.status(429).json({
        error: `Too many failed sign-in attempts. Please wait ${lockedMinutes} minute(s) before trying again.`,
      });
      return;
    }

    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const isAdminAccount =
      email === '25am1a3134@svrec.ac.in' ||
      email === 'lvprasad@gmail.com' ||
      email === 'lvprasaderva@gmail.com';
    if (!isAdminAccount && getNormalizedLaunchState().status === 'counting') {
      res.status(423).json({
        error: 'Website launch countdown is in progress. Login will open automatically after launch!',
      });
      return;
    }

    if (
      !SVREC_EMAIL_RE.test(email) &&
      email !== 'lvprasad@gmail.com' &&
      email !== 'lvprasaderva@gmail.com'
    ) {
      res.status(400).json({
        error: 'Only official @svrec.ac.in email addresses are accepted.',
      });
      return;
    }

    const state = store.getState();
    const member = state.members.find((m) => (m.email ?? '').toLowerCase() === email);
    if (!member) {
      const tries = recordFailedLogin(attemptKey);
      const remaining = Math.max(0, LOGIN_LOCKOUT_MAX - tries);
      store.logLoginEvent({
        email,
        memberName: 'Unregistered Email',
        eventType: 'login_failed',
        detail: 'Sign-in attempt for unregistered @svrec.ac.in email',
      });
      store.commit();
      res.status(404).json({
        error:
          remaining === 0
            ? 'No account found for this email. Sign-in is temporarily locked for 15 minutes.'
            : 'No account found for this email yet. Please create an account on the Register tab first.',
      });
      return;
    }

    if (!(await verifyPasswordAsync(password, member.passwordHash))) {
      const tries = recordFailedLogin(attemptKey);
      const remaining = Math.max(0, LOGIN_LOCKOUT_MAX - tries);
      store.logLoginEvent({
        email,
        memberName: member.name,
        eventType: 'login_failed',
        detail:
          remaining === 0
            ? 'Incorrect password — account temporarily locked (5 failed tries)'
            : `Incorrect password (${remaining} attempt(s) remaining)`,
      });
      store.commit();
      res.status(remaining === 0 ? 429 : 401).json({
        error:
          remaining === 0
            ? 'Too many incorrect password attempts. Sign-in is locked for 15 minutes.'
            : `Incorrect password. ${remaining} attempt(s) remaining before a 15-minute lockout.`,
      });
      return;
    }

    loginAttempts.delete(attemptKey);

    // No approval/permission gate required for sign-in: ensure verified account is active
    if (member.status !== 'active') {
      member.status = 'active';
    }
    member.lastLoginAt = new Date().toISOString();
    member.loginCount = (member.loginCount ?? 0) + 1;

    const token = store.createSession(member.id);
    setSessionCookie(req, res, token);
    void syncUserToFirebaseAuth(member.email ?? email, password, member.name);
    store.logLoginEvent({
      email: member.email ?? email,
      memberName: member.name,
      eventType: 'login_success',
      detail: `Signed in as ${member.role === 'admin' ? 'Admin (Organizer)' : member.title}`,
    });
    store.logAudit({
      actorName: member.name,
      actorRole: member.role,
      action: 'Signed into GDG ON CAMPUS-SVREC workspace',
      target: member.id,
      category: 'System',
    });
    store.commit();

    res.json({ token, user: toAuthUser(member) });
  });

  app.post('/api/auth/firebase-login', async (req, res) => {
    const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
    if (!idToken) {
      res.status(400).json({ error: 'Firebase ID token is required.' });
      return;
    }

    try {
      const fbConfigPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
      const fbConfig = JSON.parse(fs.readFileSync(fbConfigPath, 'utf8')) as { apiKey?: string };
      if (!fbConfig.apiKey) {
        res.status(500).json({ error: 'Firebase API key not configured.' });
        return;
      }

      const verifyRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(fbConfig.apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
        }
      );
      if (!verifyRes.ok) {
        res.status(401).json({ error: 'Invalid or expired Firebase Google sign-in token.' });
        return;
      }

      const verifyJson = (await verifyRes.json()) as {
        users?: Array<{ email?: string; emailVerified?: boolean; displayName?: string }>;
      };
      const fbUser = verifyJson.users?.[0];
      const email = (fbUser?.email || '').trim().toLowerCase();
      const isPrimaryAdmin =
        email === '25am1a3134@svrec.ac.in' ||
        email === 'lvprasad@gmail.com' ||
        email === 'lvprasaderva@gmail.com';
      if (!email || !fbUser?.emailVerified || (!SVREC_EMAIL_RE.test(email) && !isPrimaryAdmin)) {
        res.status(403).json({
          error: 'Only verified @svrec.ac.in or authorized Admin Google accounts are permitted.',
        });
        return;
      }

      if (!isPrimaryAdmin && getNormalizedLaunchState().status === 'counting') {
        res.status(423).json({
          error: 'Website launch countdown is in progress. Sign-in will open automatically after launch!',
        });
        return;
      }

      const state = store.getState();
      let member = state.members.find((m) => (m.email ?? '').toLowerCase() === email);

      if (!member) {
        const created: StoredMember = {
          id: `mem-${crypto.randomUUID().slice(0, 8)}`,
          name: trimStr(fbUser.displayName, 100) || email.split('@')[0],
          email,
          role: isPrimaryAdmin ? 'admin' : 'member',
          title: isPrimaryAdmin ? 'Organizer' : 'Community Member',
          domain: isPrimaryAdmin ? 'Organizers' : 'Technical',
          department: 'SVREC Campus',
          year: '2nd Year',
          linkedinUrl: '',
          githubUrl: '',
          bio: '',
          joinedAt: new Date().toISOString().slice(0, 10),
          status: 'active',
          passwordHash: await hashPasswordAsync(crypto.randomBytes(16).toString('hex')),
          workHubAccess: isPrimaryAdmin,
          meetingsAccess: isPrimaryAdmin,
          roadmapAccess: isPrimaryAdmin,
        };
        state.members.push(created);
        member = created;
      } else if (isPrimaryAdmin) {
        member.role = 'admin';
        member.title = 'Organizer';
        member.domain = 'Organizers';
        member.status = 'active';
        member.workHubAccess = true;
        member.meetingsAccess = true;
        member.roadmapAccess = true;
      }

      member.lastLoginAt = new Date().toISOString();
      member.loginCount = (member.loginCount ?? 0) + 1;

      const token = store.createSession(member.id);
      setSessionCookie(req, res, token);
      store.logLoginEvent({
        email,
        memberName: member.name,
        eventType: 'login_success',
        detail: `Signed in via Google (${member.role === 'admin' ? 'Admin' : member.title})`,
      });
      store.commit();

      res.json({ token, user: toAuthUser(member) });
    } catch {
      res.status(500).json({ error: 'Unable to verify Google sign-in.' });
    }
  });

  app.post('/api/auth/admin-login', async (req, res) => {
    const email = trimStr(req.body?.email, 160).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!email || !password) {
      res.status(400).json({ error: 'Admin @svrec.ac.in email and password are required.' });
      return;
    }
    if (!SVREC_EMAIL_RE.test(email)) {
      res.status(400).json({
        error: 'Only official @svrec.ac.in email addresses are accepted for Admin Login.',
      });
      return;
    }

    const clientIp = getClientIp(req);
    const attemptKey = `${clientIp}::${email || 'unknown'}`;
    const lockedMinutes = checkLoginLockout(attemptKey);
    if (lockedMinutes !== null) {
      res.status(429).json({
        error: `Too many failed admin sign-in attempts. Please try again in ${lockedMinutes} minute(s).`,
      });
      return;
    }

    const state = store.getState();
    const member = state.members.find((m) => (m.email ?? '').toLowerCase() === email);

    // Verify credentials before checking admin role to prevent unauthenticated role enumeration
    if (!member || !(await verifyPasswordAsync(password, member.passwordHash))) {
      const tries = recordFailedLogin(attemptKey);
      const remaining = Math.max(0, LOGIN_LOCKOUT_MAX - tries);
      store.logLoginEvent({
        email,
        memberName: member?.name ?? 'Unknown Admin Attempt',
        eventType: 'login_failed',
        detail:
          remaining === 0
            ? 'Failed Admin Login — locked for 15 minutes (5 failed tries)'
            : `Failed Admin Login (${remaining} attempt(s) remaining)`,
      });
      store.commit();
      res.status(remaining === 0 ? 429 : 401).json({
        error:
          remaining === 0
            ? 'Too many failed Admin Login attempts. Sign-in is locked for 15 minutes.'
            : `Invalid Admin email or password. ${remaining} attempt(s) remaining before a 15-minute lockout.`,
      });
      return;
    }

    if (member.role !== 'admin') {
      store.logLoginEvent({
        email,
        memberName: member.name,
        eventType: 'login_failed',
        detail: `Non-admin account (${member.title}) attempted Admin Login`,
      });
      store.commit();
      res.status(403).json({
        error:
          'This account does not have Administrator access. Please use the standard Sign In tab or sign in with the Chapter Admin account.',
      });
      return;
    }

    loginAttempts.delete(attemptKey);

    if (member.status !== 'active') {
      member.status = 'active';
    }
    member.lastLoginAt = new Date().toISOString();
    member.loginCount = (member.loginCount ?? 0) + 1;

    const token = store.createSession(member.id);
    setSessionCookie(req, res, token);
    void syncUserToFirebaseAuth(member.email ?? email, password, member.name);
    store.logLoginEvent({
      email: member.email ?? email,
      memberName: member.name,
      eventType: 'login_success',
      detail: 'Signed in via Admin Login (Admin Control)',
    });
    store.logAudit({
      actorName: member.name,
      actorRole: 'admin',
      action: 'Signed into GDG ON CAMPUS-SVREC Admin Control',
      target: member.id,
      category: 'System',
    });
    store.commit();

    res.json({ token, user: toAuthUser(member) });
  });

  app.post('/api/auth/claim-admin', requireAuth, async (req: AuthedRequest, res) => {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password) {
      res.status(400).json({ error: 'Please confirm your current password to claim the Admin seat.' });
      return;
    }

    const member = req.user!;
    if (!(await verifyPasswordAsync(password, member.passwordHash))) {
      res.status(401).json({ error: 'Your current password is incorrect.' });
      return;
    }

    const state = store.getState();
    const existingRealAdmin = state.members.find(
      (m) => m.role === 'admin' && m.status === 'active' && !m.placeholderAdmin
    );
    if (existingRealAdmin) {
      res.status(409).json({
        error: 'The single Chapter Admin seat is already claimed. Please sign in with the Admin account.',
      });
      return;
    }

    for (const m of state.members) {
      if (m.role === 'admin') {
        m.role = 'member';
        m.placeholderAdmin = false;
      }
    }

    member.role = 'admin';
    member.title = 'Organizer';
    member.domain = 'Organizers';
    member.status = 'active';
    member.placeholderAdmin = false;

    store.logLoginEvent({
      email: member.email ?? '',
      memberName: member.name,
      eventType: 'login_success',
      detail: 'Claimed first-time Chapter Admin seat',
    });
    store.logAudit({
      actorName: member.name,
      actorRole: 'admin',
      action: `Claimed Chapter Admin seat (${member.email})`,
      target: member.id,
      category: 'Member',
    });
    store.commit();

    res.json({
      user: toAuthUser(member),
      message: `Admin access granted! Welcome to Admin Control, ${member.name}.`,
    });
  });

  app.get('/api/auth/admin-slot', (_req, res) => {
    const state = store.getState();
    const realAdmin = state.members.find(
      (m) => m.role === 'admin' && m.status === 'active' && !m.placeholderAdmin
    );
    res.json({
      adminSlotAvailable: !realAdmin,
    });
  });

  app.post('/api/auth/register', async (req, res) => {
    const name = trimStr(req.body?.name, 100);
    const email = trimStr(req.body?.email, 160).toLowerCase();
    const isAdminAccount =
      email === '25am1a3134@svrec.ac.in' ||
      email === 'lvprasad@gmail.com' ||
      email === 'lvprasaderva@gmail.com';
    if (!isAdminAccount && getNormalizedLaunchState().status === 'counting') {
      res.status(423).json({
        error: 'Website launch countdown is in progress. Registration will open automatically after launch!',
      });
      return;
    }
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const requestedAdmin = req.body?.role === 'admin';
    const rawDomain = req.body?.domain as Domain | undefined;
    const domain: Domain = requestedAdmin
      ? 'Organizers'
      : rawDomain && VALID_DOMAINS.includes(rawDomain)
        ? rawDomain
        : 'Technical';
    // Security rule: public self-registration is strictly locked to 'Community Member'
    // (Admins can promote verified students to Core Member / Associate Team / Organizer in Admin Control).
    const title: MemberTitle = requestedAdmin ? 'Organizer' : 'Community Member';
    const profileKind =
      req.body?.profileKind === 'outsider'
        ? 'outsider'
        : req.body?.profileKind === 'other_college'
          ? 'other_college'
          : 'svrec';
    const rollNumber = trimStr(req.body?.rollNumber, 24).toUpperCase().replace(/\s+/g, '');
    const collegeName = trimStr(req.body?.collegeName, 120);
    const companyName = trimStr(req.body?.companyName, 120);
    const department = trimStr(req.body?.department, 100) || 'SVREC Campus';
    const year = trimStr(req.body?.year, 24) || '2nd Year';
    const githubUrl = sanitizeHttpUrl(req.body?.githubUrl);
    const linkedinUrl = sanitizeHttpUrl(req.body?.linkedinUrl);
    const rawBio = trimStr(req.body?.bio, 400);
    const bio =
      rawBio ||
      (profileKind === 'svrec' && rollNumber
        ? `SVREC Roll No: ${rollNumber}`
        : profileKind === 'other_college' && collegeName
          ? `Student at ${collegeName}`
          : profileKind === 'outsider' && companyName
            ? `Organization: ${companyName}`
            : '');

    if (!name || !email) {
      res.status(400).json({ error: 'Please provide your name and email address.' });
      return;
    }
    if (req.body?.profileKind === 'outsider' && companyName.length < 2) {
      res.status(400).json({ error: 'Company / Organization Name is compulsory for outsiders.' });
      return;
    }
    if (req.body?.profileKind === 'other_college' && collegeName.length < 2) {
      res.status(400).json({ error: 'Please enter your College Name.' });
      return;
    }
    if (req.body?.profileKind === 'svrec' && !ROLL_NO_RE.test(rollNumber)) {
      res.status(400).json({ error: 'Please enter a valid SVREC Roll Number (e.g. 22AM1A0542).' });
      return;
    }
    if (
      !SVREC_EMAIL_RE.test(email) &&
      email !== 'lvprasad@gmail.com' &&
      email !== 'lvprasaderva@gmail.com'
    ) {
      res.status(400).json({
        error: 'Only official @svrec.ac.in email addresses are accepted.',
      });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }

    const state = store.getState();
    let assignedRole: 'admin' | 'member' = 'member';
    if (requestedAdmin) {
      const existingRealAdmin = state.members.find(
        (m) => m.role === 'admin' && m.status === 'active' && !m.placeholderAdmin
      );
      if (existingRealAdmin) {
        res.status(409).json({
          error: 'Only 1 member can be joined as Admin. An Admin account is already registered.',
        });
        return;
      }
      // Transfer the single Admin seat from any unconfigured placeholder seeded admin
      for (const m of state.members) {
        if (m.role === 'admin') {
          m.role = 'member';
          m.placeholderAdmin = false;
        }
      }
      assignedRole = 'admin';
    }

    if (state.members.some((m) => (m.email ?? '').toLowerCase() === email)) {
      res.status(409).json({
        error: 'An account with this email already exists. Please sign in instead.',
      });
      return;
    }

    const newMember: StoredMember = {
      id: `mem-${crypto.randomUUID().slice(0, 8)}`,
      name,
      email,
      role: assignedRole,
      title,
      domain: assignedRole === 'admin' ? 'Organizers' : domain,
      department,
      year,
      linkedinUrl,
      githubUrl,
      bio:
        bio ||
        (assignedRole === 'admin'
          ? 'Chapter Organizer & Administrator at GDG ON CAMPUS-SVREC.'
          : `Community Member in the ${domain} track at GDG ON CAMPUS-SVREC.`),
      status: 'active',
      joinedAt: new Date().toISOString().slice(0, 10),
      lastLoginAt: new Date().toISOString(),
      loginCount: 1,
      passwordHash: await hashPasswordAsync(password),
      placeholderAdmin: false,
    };

    state.members.push(newMember);
    const token = store.createSession(newMember.id);
    setSessionCookie(req, res, token);
    await syncUserToFirebaseAuth(email, password, name);
    store.logLoginEvent({
      email,
      memberName: name,
      eventType: 'registered',
      detail: `Registered new account as ${assignedRole === 'admin' ? 'Admin (Organizer)' : title}`,
    });
    store.logAudit({
      actorName: name,
      actorRole: assignedRole,
      action: `Registered account (${email}) as ${assignedRole === 'admin' ? 'Admin (Organizer)' : title} · ${newMember.domain} · ${department} (${year})`,
      target: newMember.id,
      category: 'Member',
    });

    if (state.mailSettings?.autoSendWelcomeEmail) {
      const tpl = buildWelcomeEmail({
        memberName: name,
        memberEmail: email,
        title: assignedRole === 'admin' ? 'Organizer (Admin)' : title,
        domain: newMember.domain,
        signature: state.mailSettings.organizationSignature,
      });
      const result = await dispatchEmailOrQueue({
        to: email,
        subject: tpl.subject,
        text: tpl.text,
        html: tpl.html,
      });
      store.recordEmailLog({
        category: 'welcome',
        recipientName: name,
        recipientEmail: email,
        subject: tpl.subject,
        bodyText: tpl.text,
        bodyHtml: tpl.html,
        status: result.status,
        channel: result.channel,
        error: result.error,
        triggeredBy: 'Auto-Welcome Trigger',
        sentAt: result.sentAt,
      });
    }

    store.commit();

    res.status(201).json({
      token,
      user: toAuthUser(newMember),
      message: `Welcome to GDG ON CAMPUS-SVREC, ${name}! Your account is active and signed in.`,
    });
  });

  app.post('/api/auth/logout', optionalAuth, (req: AuthedRequest, res) => {
    if (req.authToken) {
      store.revokeSession(req.authToken);
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.post('/api/auth/change-password', requireAuth, async (req: AuthedRequest, res) => {
    const currentPassword =
      typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (!currentPassword || !newPassword) {
      res.status(400).json({ error: 'Current password and new password are required.' });
      return;
    }
    if (newPassword.length < 6) {
      res.status(400).json({ error: 'New password must be at least 6 characters.' });
      return;
    }
    if (currentPassword === newPassword) {
      res.status(400).json({
        error: 'New password must be different from your current password.',
      });
      return;
    }

    const member = req.user!;
    if (!(await verifyPasswordAsync(currentPassword, member.passwordHash))) {
      res.status(401).json({ error: 'Your current password is incorrect.' });
      return;
    }

    member.passwordHash = await hashPasswordAsync(newPassword);
    member.passwordCustomized = true;
    store.revokeAllSessionsForMember(member.id);
    const freshToken = store.createSession(member.id);
    setSessionCookie(req, res, freshToken);

    store.logLoginEvent({
      email: member.email ?? '',
      memberName: member.name,
      eventType: 'password_reset',
      detail: 'User changed their account password (other sessions signed out)',
    });
    store.logAudit({
      actorName: member.name,
      actorRole: member.role,
      action: `Changed account password (${member.email})`,
      target: member.id,
      category: 'System',
    });
    store.commit();

    res.json({
      ok: true,
      token: freshToken,
      message: 'Your password has been updated and other sessions have been signed out.',
    });
  });

  const passwordResetCodes = new Map<string, { code: string; expiresAt: number }>();

  app.post('/api/auth/forgot-password', async (req, res) => {
    const email = trimStr(req.body?.email, 160).toLowerCase();
    if (!email || !SVREC_EMAIL_RE.test(email)) {
      res.status(400).json({ error: 'Please enter a valid @svrec.ac.in email address.' });
      return;
    }

    const state = store.getState();
    const member = state.members.find((m) => (m.email ?? '').toLowerCase() === email);
    if (!member) {
      res.status(404).json({
        error: 'No registered account found for this @svrec.ac.in email. Please Register first.',
      });
      return;
    }

    const code = String(crypto.randomInt(100000, 999999));
    passwordResetCodes.set(email, {
      code,
      expiresAt: Date.now() + 15 * 60 * 1000,
    });

    if (isSmtpConfigured()) {
      await dispatchEmailOrQueue({
        to: email,
        subject: 'GDG ON CAMPUS-SVREC — Password Reset Code',
        text: `Hello ${member.name},\n\nYour password reset verification code is: ${code}\n\nThis code expires in 15 minutes.\n\n— GDG ON CAMPUS-SVREC`,
        html: `<p>Hello ${member.name},</p><p>Your password reset verification code is: <strong style="font-size:18px;letter-spacing:2px;">${code}</strong></p><p>This code expires in 15 minutes.</p>`,
      });
      res.json({
        ok: true,
        sentViaEmail: true,
        message: `A 6-digit verification code has been sent to ${email}.`,
      });
      return;
    }

    res.json({
      ok: true,
      sentViaEmail: false,
      devCode: code,
      message: `Verification code generated for ${email}: ${code} (valid for 15 minutes).`,
    });
  });

  app.post('/api/auth/reset-password', async (req, res) => {
    const email = trimStr(req.body?.email, 160).toLowerCase();
    const code = trimStr(req.body?.code, 12);
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (!email || !SVREC_EMAIL_RE.test(email)) {
      res.status(400).json({ error: 'Valid @svrec.ac.in email is required.' });
      return;
    }
    if (!code) {
      res.status(400).json({ error: 'Verification code is required.' });
      return;
    }
    if (newPassword.length < 6) {
      res.status(400).json({ error: 'New password must be at least 6 characters.' });
      return;
    }

    const record = passwordResetCodes.get(email);
    if (!record || record.expiresAt < Date.now() || record.code !== code) {
      res.status(400).json({ error: 'Invalid or expired verification code. Please request a new one.' });
      return;
    }

    const state = store.getState();
    const member = state.members.find((m) => (m.email ?? '').toLowerCase() === email);
    if (!member) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }

    passwordResetCodes.delete(email);
    const clientIp = getClientIp(req);
    loginAttempts.delete(`${clientIp}::${email}`);

    member.passwordHash = await hashPasswordAsync(newPassword);
    member.passwordCustomized = true;
    member.status = 'active';
    store.revokeAllSessionsForMember(member.id);
    const freshToken = store.createSession(member.id);
    setSessionCookie(req, res, freshToken);

    store.logLoginEvent({
      email,
      memberName: member.name,
      eventType: 'password_reset',
      detail: 'Password reset via Forgot Password verification code',
    });
    store.logAudit({
      actorName: member.name,
      actorRole: member.role,
      action: `Reset password via Forgot Password (${email})`,
      target: member.id,
      category: 'System',
    });
    store.commit();

    res.json({
      ok: true,
      token: freshToken,
      user: toAuthUser(member),
      message: `Password updated! Welcome back, ${member.name}.`,
    });
  });

  // =========================================================================
  // EXECUTIVE OVERVIEW & ANNOUNCEMENTS
  // =========================================================================

  app.get('/api/overview', optionalAuth, (req: AuthedRequest, res) => {
    const state = store.getState();
    const activeMembers = state.members.filter((m) => m.status === 'active');
    const pendingApprovals = state.members.filter((m) => m.status === 'pending').length;

    const totalTasks = state.tasks.length;
    const completedTasks = state.tasks.filter((t) => t.status === 'Completed').length;
    const activeTasks = state.tasks.filter((t) => t.status !== 'Completed').length;
    const completionRate = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

    const todayIso = new Date().toISOString().slice(0, 10);
    const upcomingEventsList = [...state.events]
      .filter((e) => e.date >= todayIso)
      .sort((a, b) => a.date.localeCompare(b.date));
    const nextRawEvent = upcomingEventsList[0] ?? state.events[0] ?? null;

    const nextEvent = nextRawEvent
      ? {
          id: nextRawEvent.id,
          title: nextRawEvent.title,
          tagline: nextRawEvent.tagline,
          date: nextRawEvent.date,
          startTime: nextRawEvent.startTime,
          endTime: nextRawEvent.endTime,
          venue: nextRawEvent.venue,
          domain: nextRawEvent.domain,
          speakerName: nextRawEvent.speakerName,
          speakerRole: nextRawEvent.speakerRole,
          description: nextRawEvent.description,
          coverImage: nextRawEvent.coverImage,
          capacity: nextRawEvent.capacity,
          rsvpCount: nextRawEvent.rsvpCount,
          registrationClosed: Boolean(nextRawEvent.registrationClosed),
          isPast: nextRawEvent.date < todayIso,
          hasRsvped: req.user
            ? nextRawEvent.rsvps.some(
                (r) => r.memberId === req.user?.id || r.email === req.user?.email
              )
            : false,
          schedule: nextRawEvent.schedule,
        }
      : null;

    const upcomingMeetings = state.calendar.filter(
      (c) => c.category === 'Core Meetings' && c.date >= todayIso
    ).length;

    const upcomingCalendar = [...state.calendar]
      .filter((c) => c.date >= todayIso)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 5);

    const recentMeetings = [...state.meetings]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 2);

    const workAccess = hasWorkHubAccess(req.user);
    const meetingsAccess = hasMeetingsAccess(req.user);
    const payload: OverviewResponse = {
      stats: {
        totalMembers: activeMembers.length,
        activeTasks: workAccess ? activeTasks : 0,
        completionRate: workAccess ? completionRate : 0,
        upcomingMeetings: meetingsAccess ? upcomingMeetings : 0,
        upcomingEvents: upcomingEventsList.length,
        pendingApprovals: req.user?.role === 'admin' ? pendingApprovals : 0,
      },
      nextEvent,
      announcements: state.announcements,
      upcomingCalendar,
      recentMeetings: meetingsAccess ? recentMeetings : [],
    };

    res.json(payload);
  });

  app.post('/api/announcements', requireAdmin, (req: AuthedRequest, res) => {
    const title = trimStr(req.body?.title, 120);
    const message = trimStr(req.body?.message, 400);
    const priority = req.body?.priority === 'Important' ? 'Important' : 'General';

    if (!title || !message) {
      res.status(400).json({ error: 'Announcement title and message are required.' });
      return;
    }

    const item = {
      id: `ann-${crypto.randomUUID().slice(0, 8)}`,
      title,
      message,
      priority,
      pinnedBy: req.user!.name,
      createdAt: new Date().toISOString(),
    } as const;

    store.getState().announcements.unshift(item);
    store.logAudit({
      actorName: req.user!.name,
      actorRole: 'admin',
      action: `Pinned announcement '${title}'`,
      target: item.id,
      category: 'System',
    });
    store.commit();
    res.status(201).json(item);
  });

  app.put('/api/announcements/:id', requireAdmin, (req: AuthedRequest, res) => {
    const ann = store.getState().announcements.find((a) => a.id === req.params.id);
    if (!ann) {
      res.status(404).json({ error: 'Announcement not found.' });
      return;
    }
    const title = trimStr(req.body?.title, 120);
    const message = trimStr(req.body?.message, 400);
    if (title) ann.title = title;
    if (message) ann.message = message;
    if (req.body?.priority === 'Important' || req.body?.priority === 'General') {
      ann.priority = req.body.priority;
    }
    store.logAudit({
      actorName: req.user!.name,
      actorRole: 'admin',
      action: `Updated announcement '${ann.title}'`,
      target: ann.id,
      category: 'System',
    });
    store.commit();
    res.json(ann);
  });

  app.delete('/api/announcements/:id', requireAdmin, (req: AuthedRequest, res) => {
    const state = store.getState();
    const index = state.announcements.findIndex((a) => a.id === req.params.id);
    if (index === -1) {
      res.status(404).json({ error: 'Announcement not found.' });
      return;
    }
    const [removed] = state.announcements.splice(index, 1);
    store.logAudit({
      actorName: req.user!.name,
      actorRole: 'admin',
      action: `Removed announcement '${removed.title}'`,
      target: removed.id,
      category: 'System',
    });
    store.commit();
    res.json({ ok: true });
  });

  // =========================================================================
  // MEMBERS DIRECTORY (Public Read Active / Admin Full CRUD)
  // =========================================================================

  app.get('/api/members', optionalAuth, (req: AuthedRequest, res) => {
    const isAdmin = req.user?.role === 'admin';
    const cacheKey = isAdmin ? null : `members:${req.user?.id || 'guest'}`;

    const payload = cacheKey
      ? getOrComputeCached(cacheKey, 5000, () => {
          const state = store.getState();
          const taskStats = store.getTaskStatsByMember();
          return {
            members: state.members
              .filter((m) => m.status === 'active')
              .map((m) => toPublicMember(m, m.id === req.user?.id, taskStats)),
          };
        })
      : (() => {
          const state = store.getState();
          const taskStats = store.getTaskStatsByMember();
          return {
            members: state.members.map((m) => toPublicMember(m, true, taskStats)),
          };
        })();

    res.json(payload);
  });

  app.post('/api/members', requireAdmin, async (req: AuthedRequest, res) => {
    const name = trimStr(req.body?.name, 100);
    const email = trimStr(req.body?.email, 160).toLowerCase();
    const role = req.body?.role === 'admin' ? 'admin' : 'member';
    const title = VALID_TITLES.includes(req.body?.title)
      ? (req.body.title as MemberTitle)
      : 'Core Member';
    const domain = VALID_DOMAINS.includes(req.body?.domain)
      ? (req.body.domain as Domain)
      : 'Technical';
    const department = trimStr(req.body?.department, 60) || 'SVREC Campus';
    const year = trimStr(req.body?.year, 24) || '3rd Year';
    const linkedinUrl = sanitizeHttpUrl(req.body?.linkedinUrl);
    const githubUrl = sanitizeHttpUrl(req.body?.githubUrl);
    const bio = trimStr(req.body?.bio, 400);
    const initialPassword =
      typeof req.body?.password === 'string' && req.body.password.length >= 8
        ? req.body.password
        : process.env.MEMBER_DEMO_PASSWORD?.trim() || crypto.randomBytes(24).toString('hex');

    if (!name || !email || !SVREC_EMAIL_RE.test(email)) {
      res.status(400).json({ error: 'Member name and a valid @svrec.ac.in email are required.' });
      return;
    }

    const state = store.getState();
    if (role === 'admin') {
      const existingAdmin = state.members.find((m) => m.role === 'admin' && m.status === 'active');
      if (existingAdmin) {
        res.status(409).json({
          error: `Only 1 member can be joined as Admin. ${existingAdmin.name} is already the active Admin.`,
        });
        return;
      }
    }
    if (state.members.some((m) => (m.email ?? '').toLowerCase() === email)) {
      res.status(409).json({ error: 'A member with this email already exists.' });
      return;
    }

    const created: StoredMember = {
      id: `mem-${crypto.randomUUID().slice(0, 8)}`,
      name,
      email,
      role,
      title,
      domain,
      department,
      year,
      linkedinUrl,
      githubUrl,
      bio: bio || `${title} contributing to ${domain} initiatives at GDG ON CAMPUS-SVREC.`,
      status: 'active',
      joinedAt: new Date().toISOString().slice(0, 10),
      passwordHash: await hashPasswordAsync(initialPassword),
    };

    state.members.push(created);
    store.logAudit({
      actorName: req.user!.name,
      actorRole: 'admin',
      action: `Added member ${name} (${title}, ${domain})`,
      target: created.id,
      category: 'Member',
    });
    store.commit();

    res.status(201).json({ member: toPublicMember(created, true) });
  });

  app.put('/api/members/:id', requireAdmin, (req: AuthedRequest, res) => {
    const state = store.getState();
    const member = state.members.find((m) => m.id === req.params.id);
    if (!member) {
      res.status(404).json({ error: 'Member not found.' });
      return;
    }

    const name = trimStr(req.body?.name, 100);
    if (name) member.name = name;

    if (typeof req.body?.email === 'string' && req.body.email.trim()) {
      const nextEmail = trimStr(req.body.email, 160).toLowerCase();
      if (!SVREC_EMAIL_RE.test(nextEmail)) {
        res.status(400).json({ error: 'Only official @svrec.ac.in email addresses are accepted.' });
        return;
      }
      if (
        state.members.some(
          (m) => m.id !== member.id && (m.email ?? '').toLowerCase() === nextEmail
        )
      ) {
        res.status(409).json({ error: 'Another member already uses this email address.' });
        return;
      }
      member.email = nextEmail;
    }

    if (req.body?.status === 'active' || req.body?.status === 'pending') {
      member.status = req.body.status;
    }

    if (req.body?.role === 'admin' || req.body?.role === 'member') {
      if ((member.email ?? '').toLowerCase() === '25am1a3134@svrec.ac.in' && req.body.role !== 'admin') {
        res.status(403).json({ error: 'Primary Admin (25am1a3134@svrec.ac.in) cannot be demoted.' });
        return;
      }
      member.role = req.body.role;
      if (member.role === 'admin') {
        member.workHubAccess = true;
        member.meetingsAccess = true;
        member.roadmapAccess = true;
      }
    }
    if (VALID_TITLES.includes(req.body?.title)) {
      member.title = req.body.title;
      if (member.title === 'Community Member' && member.role !== 'admin') {
        member.workHubAccess = false;
        member.meetingsAccess = false;
      }
    }
    if (typeof req.body?.workHubAccess === 'boolean') {
      member.workHubAccess =
        member.role === 'admin'
          ? true
          : isEligibleWorkRole(member.title)
            ? req.body.workHubAccess
            : false;
    }
    if (typeof req.body?.meetingsAccess === 'boolean') {
      member.meetingsAccess =
        member.role === 'admin'
          ? true
          : isEligibleWorkRole(member.title)
            ? req.body.meetingsAccess
            : false;
    }
    if (VALID_DOMAINS.includes(req.body?.domain)) {
      member.domain = req.body.domain;
    }
    if (typeof req.body?.department === 'string' && req.body.department.trim()) {
      member.department = trimStr(req.body.department, 60);
    }
    if (typeof req.body?.year === 'string' && req.body.year.trim()) {
      member.year = trimStr(req.body.year, 24);
    }
    if (typeof req.body?.linkedinUrl === 'string') {
      member.linkedinUrl = sanitizeHttpUrl(req.body.linkedinUrl);
    }
    if (typeof req.body?.githubUrl === 'string') {
      member.githubUrl = sanitizeHttpUrl(req.body.githubUrl);
    }
    if (typeof req.body?.bio === 'string') {
      member.bio = trimStr(req.body.bio, 400);
    }

    store.logAudit({
      actorName: req.user!.name,
      actorRole: 'admin',
      action: `Updated full profile & access for ${member.name} (${member.email} · ${member.title} · ${member.domain})`,
      target: member.id,
      category: 'Member',
    });
    store.commit();

    res.json({ member: toPublicMember(member, true) });
  });

  app.post('/api/admin/members/:id/reset-password', requireAdmin, async (req: AuthedRequest, res) => {
    const member = store.getMemberById(req.params.id);
    if (!member) {
      res.status(404).json({ error: 'Member not found.' });
      return;
    }
    const newPassword = typeof req.body?.password === 'string' ? req.body.password : '';
    if (newPassword.length < 6) {
      res.status(400).json({ error: 'New password must be at least 6 characters.' });
      return;
    }
    member.passwordHash = await hashPasswordAsync(newPassword);
    if (member.id !== req.user!.id) {
      store.revokeAllSessionsForMember(member.id);
    }
    store.logLoginEvent({
      email: member.email ?? '',
      memberName: member.name,
      eventType: 'password_reset',
      detail: `Password reset by Admin (${req.user!.name})`,
    });
    store.logAudit({
      actorName: req.user!.name,
      actorRole: 'admin',
      action: `Reset login password for ${member.name} (${member.email})`,
      target: member.id,
      category: 'Member',
    });
    store.commit();
    res.json({ ok: true, message: `Password updated for ${member.name}.` });
  });

  app.post('/api/admin/members/:id/revoke-sessions', requireAdmin, (req: AuthedRequest, res) => {
    const member = store.getState().members.find((m) => m.id === req.params.id);
    if (!member) {
      res.status(404).json({ error: 'Member not found.' });
      return;
    }
    if (member.id === req.user!.id) {
      res.status(400).json({ error: 'Use Sign Out to end your own active Admin session.' });
      return;
    }
    const revokedCount = store.revokeAllSessionsForMember(member.id);
    store.logLoginEvent({
      email: member.email ?? '',
      memberName: member.name,
      eventType: 'sessions_revoked',
      detail: `Admin revoked ${revokedCount} active session(s)`,
    });
    store.logAudit({
      actorName: req.user!.name,
      actorRole: 'admin',
      action: `Revoked ${revokedCount} active login session(s) for ${member.name}`,
      target: member.id,
      category: 'System',
    });
    store.commit();
    res.json({ ok: true, revokedCount });
  });

  app.post('/api/admin/unlock-login', requireAdmin, (req: AuthedRequest, res) => {
    const targetEmail = trimStr(req.body?.email, 160).toLowerCase();
    let cleared = 0;
    if (targetEmail) {
      for (const key of Array.from(loginAttempts.keys())) {
        if (key.endsWith(`::${targetEmail}`)) {
          loginAttempts.delete(key);
          cleared += 1;
        }
      }
    } else {
      cleared = loginAttempts.size;
      loginAttempts.clear();
    }
    store.logAudit({
      actorName: req.user!.name,
      actorRole: 'admin',
      action: targetEmail
        ? `Cleared login lockout for ${targetEmail}`
        : `Cleared all temporary login lockouts (${cleared})`,
      target: targetEmail || 'all-lockouts',
      category: 'System',
    });
    store.commit();
    res.json({ ok: true, cleared });
  });

  app.patch('/api/members/:id/role', requireAdmin, (req: AuthedRequest, res) => {
    const state = store.getState();
    const member = state.members.find((m) => m.id === req.params.id);
    if (!member) {
      res.status(404).json({ error: 'Member not found.' });
      return;
    }

    const nextTitle = req.body?.title as MemberTitle | undefined;
    const nextRole = req.body?.role as 'admin' | 'member' | undefined;

    if (nextTitle !== undefined && !VALID_TITLES.includes(nextTitle)) {
      res.status(400).json({
        error: 'Role must be Organizer, Core Member, Associate Team, or Community Member.',
      });
      return;
    }
    if (nextRole !== undefined && nextRole !== 'admin' && nextRole !== 'member') {
      res.status(400).json({ error: 'Access role must be admin or member.' });
      return;
    }
    if ((member.email ?? '').toLowerCase() === '25am1a3134@svrec.ac.in' && nextRole === 'member') {
      res.status(403).json({ error: 'Primary Admin (25am1a3134@svrec.ac.in) cannot be demoted.' });
      return;
    }

    const previousTitle = member.title;
    if (nextTitle) {
      member.title = nextTitle;
    }
    if (nextRole) {
      member.role = nextRole;
      if (nextRole === 'admin') {
        member.workHubAccess = true;
        member.meetingsAccess = true;
        member.roadmapAccess = true;
      }
    }
    if (member.title === 'Community Member' && member.role !== 'admin') {
      member.workHubAccess = false;
      member.meetingsAccess = false;
    }
    store.logAudit({
      actorName: req.user!.name,
      actorRole: 'admin',
      action: `Updated access for ${member.name}: ${previousTitle} → ${member.title} (${member.role})`,
      target: member.id,
      category: 'Member',
    });
    store.commit();

    res.json({ member: toPublicMember(member, true) });
  });

  app.patch('/api/members/:id/approve', requireAdmin, (req: AuthedRequest, res) => {
    const state = store.getState();
    const member = state.members.find((m) => m.id === req.params.id);
    if (!member) {
      res.status(404).json({ error: 'Member request not found.' });
      return;
    }

    const approve = req.body?.approve !== false;
    if (approve) {
      if (
        member.role === 'admin' &&
        state.members.some((m) => m.role === 'admin' && m.status === 'active' && m.id !== member.id)
      ) {
        member.role = 'member';
      }
      member.status = 'active';
      store.logAudit({
        actorName: req.user!.name,
        actorRole: 'admin',
        action: `Approved membership registration for ${member.name}`,
        target: member.id,
        category: 'Member',
      });
      store.commit();
      res.json({ member: toPublicMember(member, true) });
      return;
    }

    state.members = state.members.filter((m) => m.id !== member.id);
    store.logAudit({
      actorName: req.user!.name,
      actorRole: 'admin',
      action: `Declined membership registration for ${member.name}`,
      target: member.id,
      category: 'Member',
    });
    store.commit();
    res.json({ ok: true });
  });

  app.delete('/api/members/:id', requireAdmin, (req: AuthedRequest, res) => {
    const state = store.getState();
    if (req.user?.id === req.params.id) {
      res.status(400).json({ error: 'You cannot remove your own active Admin account.' });
      return;
    }
    const index = state.members.findIndex((m) => m.id === req.params.id);
    if (index === -1) {
      res.status(404).json({ error: 'Member not found.' });
      return;
    }
    const [removed] = state.members.splice(index, 1);
    state.sessions = state.sessions.filter((s) => s.memberId !== removed.id);
    store.logAudit({
      actorName: req.user!.name,
      actorRole: 'admin',
      action: `Removed member ${removed.name} from directory`,
      target: removed.id,
      category: 'Member',
    });
    store.commit();
    res.json({ ok: true });
  });

  // =========================================================================
  // WORK ALLOTMENT & PROGRESS HUB (Strict Per-Member Permission + Admin Allotment)
  // =========================================================================

  app.get('/api/work-permissions', requireAdmin, (_req: AuthedRequest, res) => {
    const state = store.getState();
    const eligible = state.members
      .filter((m) => m.status === 'active' && (m.role === 'admin' || isEligibleWorkRole(m.title)))
      .map((m) => {
        const assigned = state.tasks.filter((t) => t.assigneeId === m.id);
        const completed = assigned.filter((t) => t.status === 'Completed').length;
        const avgProgress =
          assigned.length > 0
            ? Math.round(assigned.reduce((acc, t) => acc + t.progress, 0) / assigned.length)
            : 0;
        return {
          id: m.id,
          name: m.name,
          email: m.email ?? '',
          role: m.role,
          title: (isEligibleWorkRole(m.title) ? m.title : 'Organizer') as
            | 'Organizer'
            | 'Core Member'
            | 'Associate Team',
          domain: m.domain,
          workHubAccess: hasWorkHubAccess(m),
          meetingsAccess: hasMeetingsAccess(m),
          tasksAssigned: assigned.length,
          tasksCompleted: completed,
          avgProgress,
        };
      });

    res.json({ members: eligible });
  });

  app.patch('/api/work-permissions/:memberId', requireAdmin, (req: AuthedRequest, res) => {
    const state = store.getState();
    const member = state.members.find((m) => m.id === req.params.memberId && m.status === 'active');
    if (!member) {
      res.status(404).json({ error: 'Active team member not found.' });
      return;
    }

    if (member.role === 'admin') {
      res.status(400).json({
        error: 'The Chapter Admin always retains Work and Meetings access.',
      });
      return;
    }

    if (!isEligibleWorkRole(member.title)) {
      res.status(400).json({
        error:
          'Only Organizers, Core Team, and Associate Team members can be granted Work or Meetings permissions.',
      });
      return;
    }

    const changes: string[] = [];
    if (typeof req.body?.workHubAccess === 'boolean') {
      member.workHubAccess = req.body.workHubAccess;
      changes.push(`Work & Progress: ${req.body.workHubAccess ? 'ON' : 'OFF'}`);
    }
    if (typeof req.body?.meetingsAccess === 'boolean') {
      member.meetingsAccess = req.body.meetingsAccess;
      changes.push(`Meetings: ${req.body.meetingsAccess ? 'ON' : 'OFF'}`);
    }

    if (changes.length === 0) {
      res.status(400).json({
        error: 'Specify at least one permission toggle (workHubAccess or meetingsAccess).',
      });
      return;
    }

    store.logAudit({
      actorName: req.user!.name,
      actorRole: 'admin',
      action: `Updated team permissions for ${member.name} (${member.title}) — ${changes.join(', ')}`,
      target: member.id,
      category: 'Task',
    });
    store.commit();

    const assigned = state.tasks.filter((t) => t.assigneeId === member.id);
    const completed = assigned.filter((t) => t.status === 'Completed').length;
    const avgProgress =
      assigned.length > 0
        ? Math.round(assigned.reduce((acc, t) => acc + t.progress, 0) / assigned.length)
        : 0;

    res.json({
      member: {
        id: member.id,
        name: member.name,
        email: member.email ?? '',
        role: member.role,
        title: member.title,
        domain: member.domain,
        workHubAccess: hasWorkHubAccess(member),
        meetingsAccess: hasMeetingsAccess(member),
        tasksAssigned: assigned.length,
        tasksCompleted: completed,
        avgProgress,
      },
      message: `Updated permissions for ${member.name} (${changes.join(' · ')}).`,
    });
  });

  app.get('/api/tasks', requireWorkHubAccess, (req: AuthedRequest, res) => {
    const state = store.getState();
    const isAdmin = req.user!.role === 'admin';

    const list = state.tasks
      .filter((t) => (isAdmin ? true : t.assigneeId === req.user!.id))
      .map((t) => {
        const assignee = state.members.find((m) => m.id === t.assigneeId);
        return {
          ...t,
          assigneeName: assignee?.name ?? 'Unassigned',
          assigneeEmail: assignee?.email ?? '',
          assigneeTitle: assignee?.title ?? 'Core Member',
          assigneeDomain: assignee?.domain ?? t.domain,
        };
      });

    res.json({ tasks: list });
  });

  // Strictly Admin-Only Work Allotment to Permitted Organizers, Core Team & Associate Team
  app.post('/api/tasks', requireAdmin, (req: AuthedRequest, res) => {
    const title = trimStr(req.body?.title, 160);
    const description = trimStr(req.body?.description, 1000);
    const domain = VALID_DOMAINS.includes(req.body?.domain)
      ? (req.body.domain as Domain)
      : 'Technical';
    const assigneeId = trimStr(req.body?.assigneeId, 64);
    const priority = VALID_PRIORITIES.includes(req.body?.priority)
      ? (req.body.priority as TaskPriority)
      : 'Medium';
    const deadline = trimStr(req.body?.deadline, 20);

    if (!title || !assigneeId || !deadline) {
      res.status(400).json({ error: 'Work title, assignee, and deadline are required.' });
      return;
    }

    const state = store.getState();
    const assignee = state.members.find((m) => m.id === assigneeId && m.status === 'active');
    if (!assignee) {
      res.status(400).json({ error: 'Selected assignee must be an active GDG ON CAMPUS-SVREC team member.' });
      return;
    }

    if (assignee.role !== 'admin' && !isEligibleWorkRole(assignee.title)) {
      res.status(400).json({
        error:
          'Work can only be allotted to Organizers, Core Team, and Associate Team members.',
      });
      return;
    }

    if (!hasWorkHubAccess(assignee)) {
      res.status(400).json({
        error: `${assignee.name} does not have Work & Progress permission yet. Enable their permission in Team Permissions first.`,
      });
      return;
    }

    const now = new Date().toISOString();
    const created = {
      id: `task-${crypto.randomUUID().slice(0, 8)}`,
      title,
      description,
      domain,
      assigneeId,
      priority,
      status: 'Pending' as TaskStatus,
      progress: 0,
      deadline,
      submissionUrl: '',
      progressNote: '',
      reviewStatus: 'Pending Review' as ReviewStatus,
      reviewFeedback: '',
      createdBy: req.user!.name,
      createdAt: now,
      updatedAt: now,
    };

    state.tasks.unshift(created);
    store.logAudit({
      actorName: req.user!.name,
      actorRole: 'admin',
      action: `Allotted work '${title}' to ${assignee.name} (${assignee.title} · ${domain})`,
      target: created.id,
      category: 'Task',
    });
    store.commit();

    res.status(201).json({
      task: {
        ...created,
        assigneeName: assignee.name,
        assigneeEmail: assignee.email ?? '',
        assigneeTitle: assignee.title,
        assigneeDomain: assignee.domain,
      },
    });
  });

  app.patch('/api/tasks/:id', requireWorkHubAccess, (req: AuthedRequest, res) => {
    const state = store.getState();
    const task = state.tasks.find((t) => t.id === req.params.id);
    if (!task) {
      res.status(404).json({ error: 'Allotted work item not found.' });
      return;
    }

    const isAdmin = req.user!.role === 'admin';
    const isOwner = task.assigneeId === req.user!.id;

    // Strict ownership boundary: permitted members can ONLY update work allotted directly to them
    if (!isAdmin && !isOwner) {
      res.status(403).json({
        error: 'Access denied. You can only update progress on work allotted directly to you.',
      });
      return;
    }

    // Terminal state lock: once approved by Admin, non-admin assignees cannot modify unless Admin unlocks
    if (!isAdmin && task.reviewStatus === 'Approved') {
      res.status(403).json({
        error: 'This deliverable has already been approved by Admin and is locked from further edits.',
      });
      return;
    }

    // Fields both permitted assignee & admin can update
    if (VALID_TASK_STATUSES.includes(req.body?.status)) {
      task.status = req.body.status;
      if (task.status === 'Completed' && typeof req.body?.progress !== 'number') {
        task.progress = 100;
      }
      if (task.status === 'Pending' && typeof req.body?.progress !== 'number') {
        task.progress = 0;
      }
    }

    if (typeof req.body?.progress === 'number' && Number.isFinite(req.body.progress)) {
      task.progress = Math.max(0, Math.min(100, Math.round(req.body.progress)));
    }

    if (typeof req.body?.progressNote === 'string') {
      task.progressNote = trimStr(req.body.progressNote, 800);
    }

    if (typeof req.body?.submissionUrl === 'string') {
      const rawUrl = req.body.submissionUrl.trim();
      if (rawUrl === '') {
        task.submissionUrl = '';
      } else {
        const cleanUrl = sanitizeHttpUrl(rawUrl);
        if (!cleanUrl) {
          res.status(400).json({ error: 'Submission link must be a valid http:// or https:// URL.' });
          return;
        }
        task.submissionUrl = cleanUrl;
      }
    }

    // Admin-only editable fields
    if (isAdmin) {
      if (typeof req.body?.title === 'string' && req.body.title.trim()) {
        task.title = trimStr(req.body.title, 160);
      }
      if (typeof req.body?.description === 'string') {
        task.description = trimStr(req.body.description, 1000);
      }
      if (VALID_DOMAINS.includes(req.body?.domain)) {
        task.domain = req.body.domain;
      }
      if (VALID_PRIORITIES.includes(req.body?.priority)) {
        task.priority = req.body.priority;
      }
      if (typeof req.body?.deadline === 'string' && req.body.deadline.trim()) {
        task.deadline = trimStr(req.body.deadline, 20);
      }
      if (typeof req.body?.assigneeId === 'string' && req.body.assigneeId.trim()) {
        const validMember = state.members.find(
          (m) => m.id === req.body.assigneeId && m.status === 'active' && hasWorkHubAccess(m)
        );
        if (validMember) {
          task.assigneeId = validMember.id;
        }
      }
    }

    task.updatedAt = new Date().toISOString();

    store.logAudit({
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: `Updated '${task.title}' to ${task.status} (${task.progress}%)`,
      target: task.id,
      category: 'Task',
    });
    store.commit();

    const assignee = state.members.find((m) => m.id === task.assigneeId);
    res.json({
      task: {
        ...task,
        assigneeName: assignee?.name ?? 'Unassigned',
        assigneeEmail: assignee?.email ?? '',
        assigneeTitle: assignee?.title ?? 'Core Member',
        assigneeDomain: assignee?.domain ?? task.domain,
      },
    });
  });

  app.patch('/api/tasks/:id/review', requireAdmin, (req: AuthedRequest, res) => {
    const state = store.getState();
    const task = state.tasks.find((t) => t.id === req.params.id);
    if (!task) {
      res.status(404).json({ error: 'Allotted work item not found.' });
      return;
    }

    const reviewStatus = req.body?.reviewStatus as ReviewStatus;
    if (!VALID_REVIEWS.includes(reviewStatus)) {
      res.status(400).json({ error: 'Invalid review status.' });
      return;
    }

    task.reviewStatus = reviewStatus;
    task.reviewFeedback = trimStr(req.body?.reviewFeedback, 500);
    if (reviewStatus === 'Approved') {
      task.status = 'Completed';
      task.progress = 100;
    } else if (reviewStatus === 'Needs Revision' && task.status === 'Completed') {
      task.status = 'In Progress';
    }
    task.updatedAt = new Date().toISOString();

    store.logAudit({
      actorName: req.user!.name,
      actorRole: 'admin',
      action: `Marked '${task.title}' as ${reviewStatus}`,
      target: task.id,
      category: 'Task',
    });
    store.commit();

    const assignee = state.members.find((m) => m.id === task.assigneeId);
    res.json({
      task: {
        ...task,
        assigneeName: assignee?.name ?? 'Unassigned',
        assigneeEmail: assignee?.email ?? '',
        assigneeTitle: assignee?.title ?? 'Core Member',
        assigneeDomain: assignee?.domain ?? task.domain,
      },
    });
  });

  app.delete('/api/tasks/:id', requireAdmin, (req: AuthedRequest, res) => {
    const state = store.getState();
    const index = state.tasks.findIndex((t) => t.id === req.params.id);
    if (index === -1) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }
    const [removed] = state.tasks.splice(index, 1);
    store.logAudit({
      actorName: req.user!.name,
      actorRole: 'admin',
      action: `Deleted task '${removed.title}'`,
      target: removed.id,
      category: 'Task',
    });
    store.commit();
    res.json({ ok: true });
  });

  // =========================================================================
  // MEETING SUMMARIES & MINUTES (Members Read-Only / Admins CRUD)
  // =========================================================================

  app.get('/api/meetings', requireMeetingsAccess, (_req, res) => {
    const meetings = [...store.getState().meetings].sort((a, b) =>
      b.date.localeCompare(a.date)
    );
    res.json({ meetings });
  });

  app.post('/api/meetings', requireAdmin, (req: AuthedRequest, res) => {
    const title = trimStr(req.body?.title, 180);
    const date = trimStr(req.body?.date, 20);
    const time = trimStr(req.body?.time, 30) || '16:00 IST';
    const location = trimStr(req.body?.location, 140) || 'SVREC Innovation Lab';
    const toList = (val: unknown): string[] =>
      Array.isArray(val)
        ? val.map((x) => trimStr(x, 300)).filter(Boolean)
        : [];

    if (!title || !date) {
      res.status(400).json({ error: 'Meeting title and date are required.' });
      return;
    }

    const created = {
      id: `mtg-${crypto.randomUUID().slice(0, 8)}`,
      title,
      date,
      time,
      location,
      attendees: toList(req.body?.attendees),
      discussionPoints: toList(req.body?.discussionPoints),
      decisionsMade: toList(req.body?.decisionsMade),
      actionItems: toList(req.body?.actionItems),
      createdBy: req.user!.name,
      updatedAt: new Date().toISOString(),
    };

    store.getState().meetings.unshift(created);
    store.logAudit({
      actorName: req.user!.name,
      actorRole: 'admin',
      action: `Published meeting summary '${title}'`,
      target: created.id,
      category: 'Meeting',
    });
    store.commit();
    res.status(201).json({ meeting: created });
  });

  app.put('/api/meetings/:id', requireAdmin, (req: AuthedRequest, res) => {
    const meeting = store.getState().meetings.find((m) => m.id === req.params.id);
    if (!meeting) {
      res.status(404).json({ error: 'Meeting summary not found.' });
      return;
    }

    const toList = (val: unknown): string[] =>
      Array.isArray(val)
        ? val.map((x) => trimStr(x, 300)).filter(Boolean)
        : [];

    if (typeof req.body?.title === 'string' && req.body.title.trim()) {
      meeting.title = trimStr(req.body.title, 180);
    }
    if (typeof req.body?.date === 'string' && req.body.date.trim()) {
      meeting.date = trimStr(req.body.date, 20);
    }
    if (typeof req.body?.time === 'string') {
      meeting.time = trimStr(req.body.time, 30);
    }
    if (typeof req.body?.location === 'string') {
      meeting.location = trimStr(req.body.location, 140);
    }
    if (Array.isArray(req.body?.attendees)) meeting.attendees = toList(req.body.attendees);
    if (Array.isArray(req.body?.discussionPoints))
      meeting.discussionPoints = toList(req.body.discussionPoints);
    if (Array.isArray(req.body?.decisionsMade))
      meeting.decisionsMade = toList(req.body.decisionsMade);
    if (Array.isArray(req.body?.actionItems))
      meeting.actionItems = toList(req.body.actionItems);
    meeting.updatedAt = new Date().toISOString();

    store.logAudit({
      actorName: req.user!.name,
      actorRole: 'admin',
      action: `Updated meeting summary '${meeting.title}'`,
      target: meeting.id,
      category: 'Meeting',
    });
    store.commit();
    res.json({ meeting });
  });

  app.delete('/api/meetings/:id', requireAdmin, (req: AuthedRequest, res) => {
    const state = store.getState();
    const index = state.meetings.findIndex((m) => m.id === req.params.id);
    if (index === -1) {
      res.status(404).json({ error: 'Meeting summary not found.' });
      return;
    }
    const [removed] = state.meetings.splice(index, 1);
    store.logAudit({
      actorName: req.user!.name,
      actorRole: 'admin',
      action: `Deleted meeting summary '${removed.title}'`,
      target: removed.id,
      category: 'Meeting',
    });
    store.commit();
    res.json({ ok: true });
  });

  // =========================================================================
  // CHAPTER CALENDAR (Public Read-Only / Admins CRUD)
  // =========================================================================

  app.get('/api/calendar', (_req, res) => {
    const items = [...store.getState().calendar].sort((a, b) =>
      a.date.localeCompare(b.date)
    );
    res.json({ items });
  });

  app.post('/api/calendar', requireAdmin, (req: AuthedRequest, res) => {
    const title = trimStr(req.body?.title, 160);
    const date = trimStr(req.body?.date, 20);
    const time = trimStr(req.body?.time, 30) || '10:00 IST';
    const category = VALID_CAL_CATEGORIES.includes(req.body?.category)
      ? (req.body.category as CalendarCategory)
      : 'Workshops/Events';
    const location = trimStr(req.body?.location, 140) || 'SVREC Campus, Nandyal';
    const description = trimStr(req.body?.description, 600);
    const lead = trimStr(req.body?.lead, 100) || req.user!.name;

    if (!title || !date) {
      res.status(400).json({ error: 'Title and date are required.' });
      return;
    }

    const item = {
      id: `cal-${crypto.randomUUID().slice(0, 8)}`,
      title,
      date,
      time,
      category,
      location,
      description,
      lead,
    };

    store.getState().calendar.push(item);
    store.logAudit({
      actorName: req.user!.name,
      actorRole: 'admin',
      action: `Added calendar milestone '${title}' on ${date}`,
      target: item.id,
      category: 'Calendar',
    });
    store.commit();
    res.status(201).json({ item });
  });

  app.put('/api/calendar/:id', requireAdmin, (req: AuthedRequest, res) => {
    const item = store.getState().calendar.find((c) => c.id === req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Calendar entry not found.' });
      return;
    }
    if (typeof req.body?.title === 'string' && req.body.title.trim()) {
      item.title = trimStr(req.body.title, 160);
    }
    if (typeof req.body?.date === 'string' && req.body.date.trim()) {
      item.date = trimStr(req.body.date, 20);
    }
    if (typeof req.body?.time === 'string') item.time = trimStr(req.body.time, 30);
    if (VALID_CAL_CATEGORIES.includes(req.body?.category)) item.category = req.body.category;
    if (typeof req.body?.location === 'string') item.location = trimStr(req.body.location, 140);
    if (typeof req.body?.description === 'string')
      item.description = trimStr(req.body.description, 600);
    if (typeof req.body?.lead === 'string') item.lead = trimStr(req.body.lead, 100);

    store.logAudit({
      actorName: req.user!.name,
      actorRole: 'admin',
      action: `Updated calendar entry '${item.title}' (${item.date})`,
      target: item.id,
      category: 'Calendar',
    });
    store.commit();
    res.json({ item });
  });

  app.delete('/api/calendar/:id', requireAdmin, (req: AuthedRequest, res) => {
    const state = store.getState();
    const index = state.calendar.findIndex((c) => c.id === req.params.id);
    if (index === -1) {
      res.status(404).json({ error: 'Calendar entry not found.' });
      return;
    }
    const [removed] = state.calendar.splice(index, 1);
    store.logAudit({
      actorName: req.user!.name,
      actorRole: 'admin',
      action: `Removed calendar entry '${removed.title}'`,
      target: removed.id,
      category: 'Calendar',
    });
    store.commit();
    res.json({ ok: true });
  });

  // =========================================================================
  // UPCOMING EVENTS & RSVP (Public Read + RSVP / Admin CRUD)
  // =========================================================================

  app.get('/api/events', optionalAuth, (req: AuthedRequest, res) => {
    const todayIso = new Date().toISOString().slice(0, 10);
    const events = [...store.getState().events]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((e) => ({
        id: e.id,
        title: e.title,
        tagline: e.tagline,
        date: e.date,
        startTime: e.startTime,
        endTime: e.endTime,
        venue: e.venue,
        domain: e.domain,
        speakerName: e.speakerName,
        speakerRole: e.speakerRole,
        description: e.description,
        coverImage: e.coverImage,
        capacity: e.capacity,
        rsvpCount: e.rsvpCount,
        registrationClosed: Boolean(e.registrationClosed),
        isPast: e.date < todayIso,
        hasRsvped: req.user
          ? e.rsvps.some((r) => r.memberId === req.user?.id || r.email === req.user?.email)
          : false,
        schedule: e.schedule,
      }));
    res.json({ events });
  });

  app.post('/api/events', requireAdmin, (req: AuthedRequest, res) => {
    const title = trimStr(req.body?.title, 160);
    const tagline = trimStr(req.body?.tagline, 240);
    const date = trimStr(req.body?.date, 20);
    const startTime = trimStr(req.body?.startTime, 30) || '10:00 IST';
    const endTime = trimStr(req.body?.endTime, 30) || '16:00 IST';
    const venue = trimStr(req.body?.venue, 160) || 'SVR Innovation Auditorium, SVREC, Nandyal';
    const domain = VALID_DOMAINS.includes(req.body?.domain)
      ? (req.body.domain as Domain)
      : 'Technical';
    const speakerName = trimStr(req.body?.speakerName, 120) || req.user!.name;
    const speakerRole = trimStr(req.body?.speakerRole, 140) || 'GDG ON CAMPUS-SVREC';
    const description = trimStr(req.body?.description, 1200);
    const capacity = Math.max(10, Math.min(2000, Number(req.body?.capacity) || 120));
    const schedule = Array.isArray(req.body?.schedule)
      ? req.body.schedule
          .map((s: Record<string, unknown>) => ({
            time: trimStr(s?.time, 40),
            title: trimStr(s?.title, 140),
            speaker: trimStr(s?.speaker, 100),
          }))
          .filter((s: { time: string; title: string }) => s.time && s.title)
      : [];

    if (!title || !date) {
      res.status(400).json({ error: 'Event title and date are required.' });
      return;
    }

    const customCover =
      typeof req.body?.coverImage === 'string' ? req.body.coverImage.trim() : '';
    const isValidCustomCover =
      customCover.startsWith('/assets/') ||
      customCover.startsWith('/src/assets/') ||
      customCover.startsWith('data:image/') ||
      Boolean(sanitizeHttpUrl(customCover));

    const coverImage = isValidCustomCover
      ? customCover
      : domain === 'Technical'
        ? '/src/assets/images/event_ai_summit_1795709098132.jpg'
        : domain === 'Social Media'
          ? '/src/assets/images/event_android_jam_1795709098132.jpg'
          : '/src/assets/images/event_hackathon_night_1795709098217.jpg';

    const created = {
      id: `evt-${crypto.randomUUID().slice(0, 8)}`,
      title,
      tagline: tagline || `Campus developer session hosted by GDG ON CAMPUS-SVREC ${domain} track.`,
      date,
      startTime,
      endTime,
      venue,
      domain,
      speakerName,
      speakerRole,
      description,
      coverImage,
      capacity,
      rsvpCount: 1,
      schedule,
      rsvps: [
        {
          id: `rsvp-${crypto.randomUUID().slice(0, 8)}`,
          name: req.user!.name,
          email: req.user!.email ?? '',
          department: req.user!.department,
          memberId: req.user!.id,
          registeredAt: new Date().toISOString(),
        },
      ],
    };

    store.getState().events.push(created);
    if (req.body?.alsoAddToGallery && isValidCustomCover) {
      const state = store.getState();
      if (!Array.isArray(state.gallery)) {
        state.gallery = [...DEFAULT_GALLERY_ITEMS];
      }
      state.gallery.unshift({
        id: `gal-${crypto.randomUUID().slice(0, 8)}`,
        title,
        category: 'Campus & Workshops',
        date,
        caption: created.tagline,
        src: coverImage,
        alt: title,
      });
    }
    store.logAudit({
      actorName: req.user!.name,
      actorRole: 'admin',
      action: `Published campus event '${title}' (${date})`,
      target: created.id,
      category: 'Event',
    });
    store.commit();

    res.status(201).json({ event: created });
  });

  app.put('/api/events/:id', requireAdmin, (req: AuthedRequest, res) => {
    const event = store.getState().events.find((e) => e.id === req.params.id);
    if (!event) {
      res.status(404).json({ error: 'Event not found.' });
      return;
    }
    const title = trimStr(req.body?.title, 160);
    if (title) event.title = title;
    if (typeof req.body?.tagline === 'string') event.tagline = trimStr(req.body.tagline, 240);
    const date = trimStr(req.body?.date, 20);
    if (date) event.date = date;
    if (typeof req.body?.startTime === 'string' && req.body.startTime.trim()) {
      event.startTime = trimStr(req.body.startTime, 30);
    }
    if (typeof req.body?.endTime === 'string' && req.body.endTime.trim()) {
      event.endTime = trimStr(req.body.endTime, 30);
    }
    if (typeof req.body?.venue === 'string' && req.body.venue.trim()) {
      event.venue = trimStr(req.body.venue, 160);
    }
    if (VALID_DOMAINS.includes(req.body?.domain)) {
      event.domain = req.body.domain;
    }
    if (typeof req.body?.speakerName === 'string' && req.body.speakerName.trim()) {
      event.speakerName = trimStr(req.body.speakerName, 120);
    }
    if (typeof req.body?.speakerRole === 'string') {
      event.speakerRole = trimStr(req.body.speakerRole, 140);
    }
    if (typeof req.body?.description === 'string') {
      event.description = trimStr(req.body.description, 1200);
    }
    if (req.body?.capacity !== undefined) {
      event.capacity = Math.max(10, Math.min(2000, Number(req.body.capacity) || event.capacity));
    }
    if (typeof req.body?.registrationClosed === 'boolean') {
      event.registrationClosed = req.body.registrationClosed;
    }
    if (typeof req.body?.coverImage === 'string' && req.body.coverImage.trim()) {
      const c = req.body.coverImage.trim();
      if (
        c.startsWith('/assets/') ||
        c.startsWith('/src/assets/') ||
        c.startsWith('data:image/') ||
        Boolean(sanitizeHttpUrl(c))
      ) {
        event.coverImage = c;
      }
    }

    store.logAudit({
      actorName: req.user!.name,
      actorRole: 'admin',
      action: `Edited campus event '${event.title}' (${event.date})`,
      target: event.id,
      category: 'Event',
    });
    store.commit();
    res.json({ event });
  });

  app.delete('/api/events/:id', requireAdmin, (req: AuthedRequest, res) => {
    const state = store.getState();
    const index = state.events.findIndex((e) => e.id === req.params.id);
    if (index === -1) {
      res.status(404).json({ error: 'Event not found.' });
      return;
    }
    const [removed] = state.events.splice(index, 1);
    store.logAudit({
      actorName: req.user!.name,
      actorRole: 'admin',
      action: `Removed event '${removed.title}'`,
      target: removed.id,
      category: 'Event',
    });
    store.commit();
    res.json({ ok: true });
  });

  app.patch('/api/events/:id/registration', requireAdmin, (req: AuthedRequest, res) => {
    const event = store.getState().events.find((e) => e.id === req.params.id);
    if (!event) {
      res.status(404).json({ error: 'Event not found.' });
      return;
    }

    const closed =
      typeof req.body?.closed === 'boolean'
        ? req.body.closed
        : typeof req.body?.registrationClosed === 'boolean'
          ? req.body.registrationClosed
          : !event.registrationClosed;
    event.registrationClosed = closed;
    store.logAudit({
      actorName: req.user!.name,
      actorRole: 'admin',
      action: closed
        ? `Closed registrations for '${event.title}'`
        : `Reopened registrations for '${event.title}'`,
      target: event.id,
      category: 'Event',
    });
    store.commit();

    res.json({ ok: true, id: event.id, registrationClosed: event.registrationClosed });
  });

  app.post('/api/events/:id/rsvp', optionalAuth, async (req: AuthedRequest, res) => {
    const state = store.getState();
    const event = state.events.find((e) => e.id === req.params.id);
    if (!event) {
      res.status(404).json({ error: 'Event not found.' });
      return;
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    if (event.registrationClosed) {
      res.status(403).json({ error: 'Registration for this event is currently closed.' });
      return;
    }
    if (event.date < todayIso) {
      res.status(403).json({
        error: 'Registration is closed because this event date has already passed.',
      });
      return;
    }

    const rawType = req.body?.attendeeType;
    const attendeeType: 'svrec' | 'other_college' | 'outsider' =
      rawType === 'outsider'
        ? 'outsider'
        : rawType === 'other_college'
          ? 'other_college'
          : 'svrec';
    const companyName = trimStr(req.body?.companyName, 100);
    const collegeName = trimStr(req.body?.collegeName, 120);
    const name = trimStr(req.body?.name, 100) || req.user?.name || '';
    const email = (trimStr(req.body?.email, 160) || req.user?.email || '').toLowerCase();
    const department =
      attendeeType === 'outsider'
        ? companyName || trimStr(req.body?.department, 60) || 'External / Outsider'
        : attendeeType === 'other_college'
          ? trimStr(req.body?.department, 100) || collegeName || 'Other College'
          : trimStr(req.body?.department, 60) || req.user?.department || 'SVREC Campus';

    const rawPhoneDigits = trimStr(req.body?.phone, 24).replace(/[\s\-()+]/g, '');
    const normalizedPhone =
      rawPhoneDigits.length === 12 && rawPhoneDigits.startsWith('91')
        ? rawPhoneDigits.slice(2)
        : rawPhoneDigits;
    const rollNumber =
      attendeeType === 'outsider'
        ? 'OUTSIDER'
        : attendeeType === 'other_college'
          ? 'OTHER-COLLEGE'
          : trimStr(req.body?.rollNumber, 24).toUpperCase().replace(/\s+/g, '');

    if (!name || name.length < 2) {
      res.status(400).json({ error: 'Please enter your full name (at least 2 characters).' });
      return;
    }

    if (!email || !SVREC_EMAIL_RE.test(email)) {
      res.status(400).json({
        error: 'Please enter a valid Gmail or email address to register.',
      });
      return;
    }

    if (!PHONE_10_RE.test(normalizedPhone)) {
      res.status(400).json({ error: 'Please enter a valid 10-digit mobile number.' });
      return;
    }

    if (attendeeType === 'outsider') {
      if (!companyName || companyName.length < 2) {
        res.status(400).json({
          error: 'Company / Organization Name is compulsory for outsiders.',
        });
        return;
      }
    } else if (attendeeType === 'other_college') {
      if (!collegeName || collegeName.length < 2) {
        res.status(400).json({ error: 'Please enter your College Name.' });
        return;
      }
    } else if (!ROLL_NO_RE.test(rollNumber)) {
      res.status(400).json({
        error: 'Please enter a valid SVREC roll number (e.g. 22AM1A0542).',
      });
      return;
    }

    if (event.rsvps.some((r) => r.email.toLowerCase() === email)) {
      res.status(409).json({ error: 'This email is already registered for this event.' });
      return;
    }

    if (
      attendeeType === 'svrec' &&
      event.rsvps.some(
        (r) => (r.rollNumber ?? '').toUpperCase().trim() === rollNumber
      )
    ) {
      res.status(409).json({
        error: 'This roll number is already registered for this event.',
      });
      return;
    }

    if (event.rsvpCount >= event.capacity) {
      res.status(409).json({ error: 'This event has reached full auditorium capacity.' });
      return;
    }

    const registrationId = `GDG-SVREC-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    const registeredAt = new Date().toISOString();
    const eventTime = `${event.startTime} – ${event.endTime}`;

    event.rsvps.push({
      id: registrationId,
      name,
      email,
      phone: normalizedPhone,
      rollNumber,
      department,
      memberId: req.user?.id,
      registeredAt,
      approvalStatus: 'pending',
    });
    event.rsvpCount += 1;

    store.logAudit({
      actorName: name,
      actorRole: req.user?.role ?? 'guest',
      action: `Registered for event '${event.title}' (${rollNumber} · ${email} · ${department})`,
      target: event.id,
      category: 'Event',
    });

    let emailNotification: RsvpEmailNotification | undefined;
    if (state.mailSettings?.autoSendEventConfirmation) {
      const tpl = buildEventRegistrationEmail({
        attendeeName: name,
        attendeeEmail: email,
        registrationId,
        rollNumber,
        department,
        eventTitle: event.title,
        eventDate: event.date,
        eventTime,
        eventVenue: event.venue,
        signature: state.mailSettings.organizationSignature,
      });
      const dispatch = await dispatchEmailOrQueue({
        to: email,
        subject: tpl.subject,
        text: tpl.text,
        html: tpl.html,
      });
      const logEntry = store.recordEmailLog({
        category: 'registration_confirmation',
        recipientName: name,
        recipientEmail: email,
        subject: tpl.subject,
        bodyText: tpl.text,
        bodyHtml: tpl.html,
        eventId: event.id,
        eventTitle: event.title,
        status: dispatch.status,
        channel: dispatch.channel,
        error: dispatch.error,
        triggeredBy: 'Auto-RSVP Confirmation',
        sentAt: dispatch.sentAt,
      });

      emailNotification = {
        status: dispatch.status,
        channel: dispatch.channel,
        logId: logEntry.id,
        message:
          dispatch.status === 'sent'
            ? `Confirmation email automatically sent to ${email}.`
            : dispatch.status === 'queued'
              ? `Confirmation email queued for ${email} in Admin Mail Control.`
              : `Confirmation email logged for ${email} (retry available in Admin Mail Control).`,
      };
    }

    store.commit();

    res.status(201).json({
      rsvpCount: event.rsvpCount,
      hasRsvped: true,
      message: `Registration confirmed for ${event.title}.`,
      emailNotification,
      receipt: {
        registrationId,
        eventId: event.id,
        eventTitle: event.title,
        eventDate: event.date,
        eventTime,
        eventVenue: event.venue,
        attendeeName: name,
        attendeeEmail: email,
        phone: normalizedPhone,
        rollNumber,
        department,
        registeredAt,
        emailNotification,
      },
    });
  });

  app.patch(
    '/api/events/:eventId/rsvps/:rsvpId',
    requireAdmin,
    async (req: AuthedRequest, res) => {
      const state = store.getState();
      const event = state.events.find((e) => e.id === req.params.eventId);
      if (!event) {
        res.status(404).json({ error: 'Event not found.' });
        return;
      }

      const rsvp = event.rsvps.find((r) => r.id === req.params.rsvpId);
      if (!rsvp) {
        res.status(404).json({ error: 'Event sign-up record not found.' });
        return;
      }

      const status = req.body?.status;
      if (status !== 'approved' && status !== 'declined') {
        res.status(400).json({ error: 'Approval status must be "approved" or "declined".' });
        return;
      }

      rsvp.approvalStatus = status;
      store.logAudit({
        actorName: req.user!.name,
        actorRole: 'admin',
        action:
          status === 'approved'
            ? `Approved event sign-up for ${rsvp.name} (${rsvp.email}) — '${event.title}'`
            : `Declined event sign-up for ${rsvp.name} (${rsvp.email}) — '${event.title}'`,
        target: rsvp.id,
        category: 'Event',
      });

      let emailNotification: RsvpEmailNotification | undefined;
      if (state.mailSettings?.autoSendApprovalEmail && SVREC_EMAIL_RE.test(rsvp.email)) {
        const tpl = buildRsvpDecisionEmail({
          attendeeName: rsvp.name,
          registrationId: rsvp.id,
          eventTitle: event.title,
          eventDate: event.date,
          eventVenue: event.venue,
          decision: status,
          signature: state.mailSettings.organizationSignature,
        });
        const dispatch = await dispatchEmailOrQueue({
          to: rsvp.email,
          subject: tpl.subject,
          text: tpl.text,
          html: tpl.html,
        });
        const logEntry = store.recordEmailLog({
          category: 'rsvp_status',
          recipientName: rsvp.name,
          recipientEmail: rsvp.email,
          subject: tpl.subject,
          bodyText: tpl.text,
          bodyHtml: tpl.html,
          eventId: event.id,
          eventTitle: event.title,
          status: dispatch.status,
          channel: dispatch.channel,
          error: dispatch.error,
          triggeredBy: `Auto-Approval (${req.user!.name})`,
          sentAt: dispatch.sentAt,
        });
        emailNotification = {
          status: dispatch.status,
          channel: dispatch.channel,
          logId: logEntry.id,
          message:
            dispatch.status === 'sent'
              ? `Status email sent to ${rsvp.email}.`
              : `Status email queued for ${rsvp.email}.`,
        };
      }

      store.commit();

      res.json({
        ok: true,
        rsvpId: rsvp.id,
        approvalStatus: rsvp.approvalStatus,
        emailNotification,
      });
    }
  );

  app.put('/api/events/:eventId/rsvps/:rsvpId', requireAdmin, (req: AuthedRequest, res) => {
    const event = store.getState().events.find((e) => e.id === req.params.eventId);
    if (!event) {
      res.status(404).json({ error: 'Event not found.' });
      return;
    }
    const rsvp = event.rsvps.find((r) => r.id === req.params.rsvpId);
    if (!rsvp) {
      res.status(404).json({ error: 'Event sign-up record not found.' });
      return;
    }

    const nextName = trimStr(req.body?.name, 100);
    if (nextName.length >= 2) rsvp.name = nextName;

    if (typeof req.body?.email === 'string' && req.body.email.trim()) {
      const nextEmail = trimStr(req.body.email, 160).toLowerCase();
      if (!SVREC_EMAIL_RE.test(nextEmail)) {
        res.status(400).json({ error: 'Attendee email must be a valid @svrec.ac.in address.' });
        return;
      }
      if (event.rsvps.some((r) => r.id !== rsvp.id && r.email.toLowerCase() === nextEmail)) {
        res.status(409).json({ error: 'Another registration for this event uses this email.' });
        return;
      }
      rsvp.email = nextEmail;
    }

    if (typeof req.body?.phone === 'string' && req.body.phone.trim()) {
      const digits = trimStr(req.body.phone, 24).replace(/[\s\-()+]/g, '');
      const normalized = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
      if (!PHONE_10_RE.test(normalized)) {
        res.status(400).json({ error: 'Phone must be a valid 10-digit mobile number.' });
        return;
      }
      rsvp.phone = normalized;
    }

    if (typeof req.body?.rollNumber === 'string' && req.body.rollNumber.trim()) {
      const roll = trimStr(req.body.rollNumber, 24).toUpperCase().replace(/\s+/g, '');
      if (!ROLL_NO_RE.test(roll)) {
        res.status(400).json({ error: 'Roll number must be 4–24 alphanumeric characters.' });
        return;
      }
      rsvp.rollNumber = roll;
    }

    if (typeof req.body?.department === 'string' && req.body.department.trim()) {
      rsvp.department = trimStr(req.body.department, 60);
    }

    if (
      req.body?.approvalStatus === 'pending' ||
      req.body?.approvalStatus === 'approved' ||
      req.body?.approvalStatus === 'declined'
    ) {
      rsvp.approvalStatus = req.body.approvalStatus;
    }

    store.logAudit({
      actorName: req.user!.name,
      actorRole: 'admin',
      action: `Edited event registration for ${rsvp.name} (${rsvp.email}) — '${event.title}'`,
      target: rsvp.id,
      category: 'Event',
    });
    store.commit();
    res.json({ ok: true, rsvp });
  });

  app.delete('/api/events/:eventId/rsvps/:rsvpId', requireAdmin, (req: AuthedRequest, res) => {
    const event = store.getState().events.find((e) => e.id === req.params.eventId);
    if (!event) {
      res.status(404).json({ error: 'Event not found.' });
      return;
    }
    const idx = event.rsvps.findIndex((r) => r.id === req.params.rsvpId);
    if (idx === -1) {
      res.status(404).json({ error: 'Event sign-up record not found.' });
      return;
    }
    const [removed] = event.rsvps.splice(idx, 1);
    event.rsvpCount = Math.max(0, event.rsvps.length);
    store.logAudit({
      actorName: req.user!.name,
      actorRole: 'admin',
      action: `Deleted event registration for ${removed.name} (${removed.email}) — '${event.title}'`,
      target: removed.id,
      category: 'Event',
    });
    store.commit();
    res.json({ ok: true });
  });

  // =========================================================================
  // RESOURCE & ASSET VAULT (Members Read-Only / Admins CRUD)
  // =========================================================================

  app.get('/api/team-spotlights', (_req, res) => {
    const payload = getOrComputeCached('team-spotlights', 10_000, () => {
      const state = store.getState();
      if (!Array.isArray(state.teamSpotlights)) {
        state.teamSpotlights = DEFAULT_TEAM_SPOTLIGHTS.map((p) => ({ ...p }));
        store.commit();
      }
      return { profiles: state.teamSpotlights };
    });
    res.json(payload);
  });

  app.put('/api/team-spotlights/:id', requireAdmin, (req: AuthedRequest, res) => {
    const state = store.getState();
    if (!Array.isArray(state.teamSpotlights)) {
      state.teamSpotlights = DEFAULT_TEAM_SPOTLIGHTS.map((p) => ({ ...p }));
    }
    const profile = state.teamSpotlights.find((p) => p.id === req.params.id);
    if (!profile) {
      res.status(404).json({ error: 'Team spotlight profile not found.' });
      return;
    }

    const name = trimStr(req.body?.name, 100);
    if (name) profile.name = name;
    const role = trimStr(req.body?.role, 120);
    if (role) profile.role = role;
    const track = trimStr(req.body?.track, 100);
    if (track) profile.track = track;
    const badge = trimStr(req.body?.badge, 80);
    if (badge) profile.badge = badge;
    const email = trimStr(req.body?.email, 160).toLowerCase();
    if (email) profile.email = email;
    if (typeof req.body?.summary === 'string') {
      profile.summary = trimStr(req.body.summary, 400);
    }
    if (typeof req.body?.linkedinUrl === 'string') {
      profile.linkedinUrl = sanitizeHttpUrl(req.body.linkedinUrl);
    }
    if (typeof req.body?.githubUrl === 'string') {
      profile.githubUrl = sanitizeHttpUrl(req.body.githubUrl);
    }
    if (typeof req.body?.photo === 'string' && req.body.photo.trim()) {
      const p = req.body.photo.trim();
      if (
        p.startsWith('/assets/') ||
        p.startsWith('/src/assets/') ||
        p.startsWith('data:image/') ||
        Boolean(sanitizeHttpUrl(p))
      ) {
        profile.photo = p;
      }
    }

    store.logAudit({
      actorName: req.user!.name,
      actorRole: 'admin',
      action: `Updated lead spotlight '${profile.name}'`,
      target: profile.id,
      category: 'Member',
    });
    store.commit();
    res.json({ profile });
  });

  app.get('/api/gallery', (_req, res) => {
    const payload = getOrComputeCached('gallery', 10_000, () => {
      const state = store.getState();
      if (!Array.isArray(state.gallery)) {
        state.gallery = [...DEFAULT_GALLERY_ITEMS];
        store.commit();
      }
      return { items: state.gallery };
    });
    res.json(payload);
  });

  app.post('/api/gallery', requireAdmin, (req: AuthedRequest, res) => {
    const title = trimStr(req.body?.title, 160);
    const category =
      req.body?.category === 'Leadership Posters' ? 'Leadership Posters' : 'Campus & Workshops';
    const date = trimStr(req.body?.date, 40) || new Date().toISOString().slice(0, 10);
    const caption = trimStr(req.body?.caption, 500);
    const src = typeof req.body?.src === 'string' ? req.body.src.trim() : '';
    const contain = Boolean(req.body?.contain);

    const validSrc =
      src.startsWith('/assets/') ||
      src.startsWith('/src/assets/') ||
      src.startsWith('data:image/') ||
      Boolean(sanitizeHttpUrl(src));

    if (!title || !validSrc) {
      res.status(400).json({ error: 'Title and a valid image (upload or URL) are required.' });
      return;
    }

    const state = store.getState();
    if (!Array.isArray(state.gallery)) {
      state.gallery = [...DEFAULT_GALLERY_ITEMS];
    }
    const created: GalleryItem = {
      id: `gal-${crypto.randomUUID().slice(0, 8)}`,
      title,
      category,
      date,
      caption: caption || title,
      src,
      alt: title,
      contain,
    };
    state.gallery.unshift(created);
    store.logAudit({
      actorName: req.user!.name,
      actorRole: 'admin',
      action: `Added gallery photo '${title}'`,
      target: created.id,
      category: 'System',
    });
    store.commit();
    res.status(201).json({ item: created });
  });

  app.put('/api/gallery/:id', requireAdmin, (req: AuthedRequest, res) => {
    const state = store.getState();
    if (!Array.isArray(state.gallery)) {
      state.gallery = [...DEFAULT_GALLERY_ITEMS];
    }
    const item = state.gallery.find((g) => g.id === req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Gallery item not found.' });
      return;
    }
    const title = trimStr(req.body?.title, 160);
    if (title) {
      item.title = title;
      item.alt = title;
    }
    if (req.body?.category === 'Leadership Posters' || req.body?.category === 'Campus & Workshops') {
      item.category = req.body.category;
    }
    if (typeof req.body?.date === 'string' && req.body.date.trim()) {
      item.date = trimStr(req.body.date, 40);
    }
    if (typeof req.body?.caption === 'string') {
      item.caption = trimStr(req.body.caption, 500);
    }
    if (typeof req.body?.contain === 'boolean') {
      item.contain = req.body.contain;
    }
    if (typeof req.body?.src === 'string' && req.body.src.trim()) {
      const s = req.body.src.trim();
      if (
        s.startsWith('/assets/') ||
        s.startsWith('/src/assets/') ||
        s.startsWith('data:image/') ||
        Boolean(sanitizeHttpUrl(s))
      ) {
        item.src = s;
      }
    }

    store.logAudit({
      actorName: req.user!.name,
      actorRole: 'admin',
      action: `Updated gallery photo '${item.title}'`,
      target: item.id,
      category: 'System',
    });
    store.commit();
    res.json({ item });
  });

  app.delete('/api/gallery/:id', requireAdmin, (req: AuthedRequest, res) => {
    const state = store.getState();
    if (!Array.isArray(state.gallery)) {
      state.gallery = [...DEFAULT_GALLERY_ITEMS];
    }
    const idx = state.gallery.findIndex((g) => g.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Gallery item not found.' });
      return;
    }
    const [removed] = state.gallery.splice(idx, 1);
    store.logAudit({
      actorName: req.user!.name,
      actorRole: 'admin',
      action: `Removed gallery photo '${removed.title}'`,
      target: removed.id,
      category: 'System',
    });
    store.commit();
    res.json({ ok: true });
  });

  app.get('/api/resources', requireTeamMember, (_req, res) => {
    res.json({ resources: store.getState().resources });
  });

  app.post('/api/resources', requireAdmin, (req: AuthedRequest, res) => {
    const title = trimStr(req.body?.title, 160);
    const category = VALID_RES_CATEGORIES.includes(req.body?.category)
      ? (req.body.category as ResourceCategory)
      : 'Slide Decks';
    const description = trimStr(req.body?.description, 500);
    const url = sanitizeHttpUrl(req.body?.url);
    const format = trimStr(req.body?.format, 40) || 'Web Resource';

    if (!title || !url) {
      res.status(400).json({ error: 'Resource title and a valid http/https URL are required.' });
      return;
    }

    const item = {
      id: `res-${crypto.randomUUID().slice(0, 8)}`,
      title,
      category,
      description,
      url,
      format,
      updatedAt: new Date().toISOString().slice(0, 10),
      addedBy: req.user!.name,
    };

    store.getState().resources.unshift(item);
    store.logAudit({
      actorName: req.user!.name,
      actorRole: 'admin',
      action: `Added vault asset '${title}' (${category})`,
      target: item.id,
      category: 'Vault',
    });
    store.commit();
    res.status(201).json({ resource: item });
  });

  app.delete('/api/resources/:id', requireAdmin, (req: AuthedRequest, res) => {
    const state = store.getState();
    const index = state.resources.findIndex((r) => r.id === req.params.id);
    if (index === -1) {
      res.status(404).json({ error: 'Resource not found.' });
      return;
    }
    const [removed] = state.resources.splice(index, 1);
    store.logAudit({
      actorName: req.user!.name,
      actorRole: 'admin',
      action: `Removed vault asset '${removed.title}'`,
      target: removed.id,
      category: 'Vault',
    });
    store.commit();
    res.json({ ok: true });
  });

  // =========================================================================
  // ADMIN CONTROL PANEL: ANALYTICS, AUDIT LOGS & CSV EXPORTS
  // =========================================================================

  app.get('/api/admin/analytics', requireAdmin, (_req, res) => {
    const state = store.getState();
    const activeMembers = state.members.filter((m) => m.status === 'active');

    const byDomain = VALID_DOMAINS.map((domain) => {
      const membersCount = activeMembers.filter((m) => m.domain === domain).length;
      const domainTasks = state.tasks.filter((t) => t.domain === domain);
      const completedTasks = domainTasks.filter((t) => t.status === 'Completed').length;
      const inProgressTasks = domainTasks.filter(
        (t) => t.status === 'In Progress' || t.status === 'In Review'
      ).length;
      const completionRate =
        domainTasks.length > 0 ? Math.round((completedTasks / domainTasks.length) * 100) : 0;

      return {
        domain,
        membersCount,
        totalTasks: domainTasks.length,
        completedTasks,
        inProgressTasks,
        completionRate,
      };
    });

    const statusBreakdown: Record<TaskStatus, number> = {
      Pending: 0,
      'In Progress': 0,
      'In Review': 0,
      Completed: 0,
    };
    const reviewBreakdown: Record<ReviewStatus, number> = {
      'Pending Review': 0,
      Approved: 0,
      'Needs Revision': 0,
    };

    for (const t of state.tasks) {
      statusBreakdown[t.status] += 1;
      reviewBreakdown[t.reviewStatus] += 1;
    }

    const totalRsvps = state.events.reduce((sum, e) => sum + e.rsvpCount, 0);
    const pendingMembersCount = state.members.filter((m) => m.status === 'pending').length;

    const payload: AdminAnalytics = {
      byDomain,
      statusBreakdown,
      reviewBreakdown,
      totalRsvps,
      pendingMembersCount,
    };

    res.json(payload);
  });

  app.get('/api/admin/audit-logs', requireAdmin, (_req, res) => {
    res.json({ logs: store.getState().auditLogs });
  });

  app.get('/api/admin/overview', requireAdmin, (_req, res) => {
    const state = store.getState();
    const nowMs = Date.now();
    const todayIso = new Date().toISOString().slice(0, 10);
    const activeSessionsList = state.sessions.filter(
      (s) => new Date(s.expiresAt).getTime() > nowMs
    );

    const registeredAccounts = [...state.members]
      .reverse()
      .map((m) => {
        const lowerEmail = (m.email ?? '').toLowerCase();
        const tasksSubmitted = state.tasks.filter((t) => t.assigneeId === m.id).length;
        const eventsRegistered = state.events.reduce(
          (acc, evt) =>
            acc +
            (evt.rsvps.some(
              (r) => r.memberId === m.id || (lowerEmail && r.email.toLowerCase() === lowerEmail)
            )
              ? 1
              : 0),
          0
        );
        const activeSessions = activeSessionsList.filter((s) => s.memberId === m.id).length;
        return {
          id: m.id,
          name: m.name,
          email: m.email ?? '',
          role: m.role,
          title: m.title,
          domain: m.domain,
          department: m.department,
          year: m.year,
          linkedinUrl: m.linkedinUrl ?? '',
          githubUrl: m.githubUrl ?? '',
          bio: m.bio ?? '',
          status: m.status,
          joinedAt: m.joinedAt,
          lastLoginAt: m.lastLoginAt,
          loginCount: m.loginCount ?? 0,
          activeSessions,
          tasksSubmitted,
          eventsRegistered,
        };
      });

    const eventRegistrations = state.events
      .flatMap((evt) =>
        evt.rsvps.map((r) => ({
          id: r.id,
          eventId: evt.id,
          eventTitle: evt.title,
          eventDate: evt.date,
          eventVenue: evt.venue,
          eventDomain: evt.domain,
          attendeeName: r.name,
          attendeeEmail: r.email,
          phone: r.phone ?? '',
          rollNumber: r.rollNumber ?? '',
          department: r.department,
          isMember: Boolean(r.memberId),
          registeredAt: r.registeredAt,
          approvalStatus: r.approvalStatus ?? 'pending',
        }))
      )
      .sort((a, b) => b.registeredAt.localeCompare(a.registeredAt));

    const eventsSummary = [...state.events]
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((evt) => ({
        id: evt.id,
        title: evt.title,
        tagline: evt.tagline,
        date: evt.date,
        startTime: evt.startTime,
        endTime: evt.endTime,
        venue: evt.venue,
        domain: evt.domain,
        speakerName: evt.speakerName,
        speakerRole: evt.speakerRole,
        description: evt.description,
        rsvpCount: evt.rsvps.length,
        capacity: evt.capacity,
        registrationClosed: Boolean(evt.registrationClosed),
        isPast: evt.date < todayIso,
      }));

    const workSubmissions = [...state.tasks]
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((t) => {
        const assignee = state.members.find((m) => m.id === t.assigneeId);
        return {
          id: t.id,
          title: t.title,
          description: t.description,
          domain: t.domain,
          assigneeId: t.assigneeId,
          assigneeName: assignee?.name ?? 'Unassigned',
          assigneeEmail: assignee?.email ?? '',
          assigneeTitle: assignee?.title ?? 'Associate Team',
          priority: t.priority,
          status: t.status,
          progress: t.progress,
          deadline: t.deadline,
          submissionUrl: t.submissionUrl,
          progressNote: t.progressNote,
          reviewStatus: t.reviewStatus,
          reviewFeedback: t.reviewFeedback,
          createdBy: t.createdBy,
          createdAt: t.createdAt,
          updatedAt: t.updatedAt,
        };
      });

    const emailLogs = state.emailLogs ?? [];
    const emailsSent = emailLogs.filter((l) => l.status === 'sent').length;
    const emailsQueued = emailLogs.filter(
      (l) => l.status === 'queued' || l.status === 'failed'
    ).length;

    res.json({
      counts: {
        registeredAccounts: registeredAccounts.length,
        eventRegistrations: eventRegistrations.length,
        workSubmissions: workSubmissions.length,
        meetings: state.meetings.length,
        calendarItems: state.calendar.length,
        announcements: state.announcements.length,
        auditEvents: state.auditLogs.length,
        activeSessions: activeSessionsList.length,
        emailsSent,
        emailsQueued,
      },
      smtpConfigured: isSmtpConfigured(),
      mailSettings: state.mailSettings,
      emailLogs,
      registeredAccounts,
      eventRegistrations,
      eventsSummary,
      announcements: state.announcements,
      workSubmissions,
      loginHistory: state.loginHistory ?? [],
      auditLogs: state.auditLogs,
    });
  });

  // =========================================================================
  // ADMIN AUTOMATED MAIL & CERTIFICATE DISPATCH CENTER
  // =========================================================================

  interface MailRecipientTarget {
    name: string;
    email: string;
    registrationId?: string;
    rollNumber?: string;
    department?: string;
  }

  function resolveAdminMailBatch(body: Record<string, unknown>, adminName: string): {
    error?: string;
    items: PreparedMailItem[];
    mailCategory: MailCategory;
    summaryLabel: string;
  } {
    const state = store.getState();
    const mailType = trimStr(body?.mailType, 40) as
      | 'information'
      | 'registration_confirmation'
      | 'certificate';
    const audience = trimStr(body?.audience, 40);
    const eventId = trimStr(body?.eventId, 64);
    const domainFilter = trimStr(body?.domain, 40);
    const titleFilter = trimStr(body?.title, 40);
    const customEmailsRaw = trimStr(body?.customEmails, 2000);
    const signature =
      state.mailSettings?.organizationSignature ||
      'GDG ON CAMPUS-SVREC';

    if (
      mailType !== 'information' &&
      mailType !== 'registration_confirmation' &&
      mailType !== 'certificate'
    ) {
      return {
        error: 'Mail type must be information, registration_confirmation, or certificate.',
        items: [],
        mailCategory: 'information',
        summaryLabel: '',
      };
    }

    const selectedEvent = eventId ? state.events.find((e) => e.id === eventId) : undefined;
    if ((audience === 'event_all' || audience === 'event_approved') && !selectedEvent) {
      return {
        error: 'Please select a campus event for this recipient group.',
        items: [],
        mailCategory: mailType,
        summaryLabel: '',
      };
    }

    const recipientsMap = new Map<string, MailRecipientTarget>();
    const addTarget = (target: MailRecipientTarget) => {
      const cleanEmail = target.email.trim().toLowerCase();
      if (!SVREC_EMAIL_RE.test(cleanEmail)) return;
      if (!recipientsMap.has(cleanEmail)) {
        recipientsMap.set(cleanEmail, {
          ...target,
          email: cleanEmail,
          name: target.name.trim() || cleanEmail.split('@')[0],
        });
      }
    };

    if (audience === 'all_users') {
      for (const m of state.members) {
        if (m.email) {
          addTarget({ name: m.name, email: m.email, department: m.department });
        }
      }
    } else if (audience === 'by_domain') {
      for (const m of state.members) {
        if (m.email && m.domain === domainFilter) {
          addTarget({ name: m.name, email: m.email, department: m.department });
        }
      }
    } else if (audience === 'by_title') {
      for (const m of state.members) {
        if (m.email && m.title === titleFilter) {
          addTarget({ name: m.name, email: m.email, department: m.department });
        }
      }
    } else if (audience === 'event_all' && selectedEvent) {
      for (const r of selectedEvent.rsvps) {
        addTarget({
          name: r.name,
          email: r.email,
          registrationId: r.id,
          rollNumber: r.rollNumber,
          department: r.department,
        });
      }
    } else if (audience === 'event_approved' && selectedEvent) {
      for (const r of selectedEvent.rsvps) {
        if (r.approvalStatus === 'approved') {
          addTarget({
            name: r.name,
            email: r.email,
            registrationId: r.id,
            rollNumber: r.rollNumber,
            department: r.department,
          });
        }
      }
    } else if (audience === 'custom') {
      const parsed = customEmailsRaw
        .split(/[\n,;]+/)
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
      const invalid = parsed.filter((em) => !SVREC_EMAIL_RE.test(em));
      if (invalid.length > 0) {
        return {
          error: `Only official @svrec.ac.in addresses are permitted. Invalid: ${invalid[0]}`,
          items: [],
          mailCategory: mailType,
          summaryLabel: '',
        };
      }
      for (const em of parsed) {
        const matchedMember = state.members.find(
          (m) => (m.email ?? '').toLowerCase() === em
        );
        const matchedRsvp = selectedEvent?.rsvps.find(
          (r) => r.email.toLowerCase() === em
        );
        addTarget({
          name: matchedRsvp?.name || matchedMember?.name || em.split('@')[0],
          email: em,
          registrationId: matchedRsvp?.id,
          rollNumber: matchedRsvp?.rollNumber,
          department: matchedRsvp?.department || matchedMember?.department || 'SVREC Campus',
        });
      }
    } else {
      return {
        error: 'Please select a valid recipient group.',
        items: [],
        mailCategory: mailType,
        summaryLabel: '',
      };
    }

    const recipients = Array.from(recipientsMap.values());
    if (recipients.length === 0) {
      return {
        error: 'No valid @svrec.ac.in recipients matched the selected group.',
        items: [],
        mailCategory: mailType,
        summaryLabel: '',
      };
    }

    const items: PreparedMailItem[] = [];

    if (mailType === 'information') {
      const subject = sanitizeHeaderValue(trimStr(body?.subject, 180));
      const headline = trimStr(body?.headline, 180) || subject;
      const messageBody = trimStr(body?.message, 4000);
      const actionLabel = trimStr(body?.actionLabel, 80);
      const actionUrl = sanitizeHttpUrl(body?.actionUrl);

      if (!subject || !messageBody) {
        return {
          error: 'Subject and message body are required for an information email.',
          items: [],
          mailCategory: 'information',
          summaryLabel: '',
        };
      }

      for (const r of recipients) {
        const tpl = buildInformationBroadcastEmail({
          recipientName: r.name,
          subject,
          headline,
          messageBody,
          actionLabel,
          actionUrl,
          signature,
        });
        items.push({
          recipientName: r.name,
          recipientEmail: r.email,
          subject: tpl.subject,
          bodyText: tpl.text,
          bodyHtml: tpl.html,
          category: 'information',
          eventId: selectedEvent?.id,
          eventTitle: selectedEvent?.title,
        });
      }

      return {
        items,
        mailCategory: 'information',
        summaryLabel: `Information mail "${subject}"`,
      };
    }

    if (mailType === 'registration_confirmation') {
      if (!selectedEvent) {
        return {
          error: 'Please select a campus event to send registration confirmation emails.',
          items: [],
          mailCategory: 'registration_confirmation',
          summaryLabel: '',
        };
      }
      const eventTime = `${selectedEvent.startTime} – ${selectedEvent.endTime}`;
      for (const r of recipients) {
        const rsvpMatch = selectedEvent.rsvps.find(
          (rv) => rv.email.toLowerCase() === r.email
        );
        const regId =
          r.registrationId ||
          rsvpMatch?.id ||
          `GDG-SVREC-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
        const tpl = buildEventRegistrationEmail({
          attendeeName: r.name,
          attendeeEmail: r.email,
          registrationId: regId,
          rollNumber: r.rollNumber || rsvpMatch?.rollNumber || 'Verified Student',
          department: r.department || rsvpMatch?.department || 'SVREC Campus',
          eventTitle: selectedEvent.title,
          eventDate: selectedEvent.date,
          eventTime,
          eventVenue: selectedEvent.venue,
          signature,
        });
        items.push({
          recipientName: r.name,
          recipientEmail: r.email,
          subject: tpl.subject,
          bodyText: tpl.text,
          bodyHtml: tpl.html,
          category: 'registration_confirmation',
          eventId: selectedEvent.id,
          eventTitle: selectedEvent.title,
        });
      }

      return {
        items,
        mailCategory: 'registration_confirmation',
        summaryLabel: `Event registration confirmation for "${selectedEvent.title}"`,
      };
    }

    // Certificate Mail
    const certificateType =
      trimStr(body?.certificateType, 100) || 'Certificate of Participation';
    const customEventTitle =
      selectedEvent?.title || trimStr(body?.certificateEventTitle, 180);
    const customEventDate =
      selectedEvent?.date ||
      trimStr(body?.certificateDate, 20) ||
      new Date().toISOString().slice(0, 10);
    const issuerName = trimStr(body?.issuerName, 120) || adminName;
    const customNote = trimStr(body?.message, 1500);
    const certificateUrl = sanitizeHttpUrl(body?.certificateUrl);

    if (!customEventTitle) {
      return {
        error: 'Please select an event or enter an event title for the certificate.',
        items: [],
        mailCategory: 'certificate',
        summaryLabel: '',
      };
    }

    for (const r of recipients) {
      const tpl = buildCertificateEmail({
        recipientName: r.name,
        recipientEmail: r.email,
        certificateType,
        eventTitle: customEventTitle,
        eventDate: customEventDate,
        issuerName,
        customNote,
        certificateUrl,
        signature,
      });
      items.push({
        recipientName: r.name,
        recipientEmail: r.email,
        subject: tpl.subject,
        bodyText: tpl.text,
        bodyHtml: tpl.html,
        category: 'certificate',
        eventId: selectedEvent?.id,
        eventTitle: customEventTitle,
        certificateId: tpl.certificateId,
      });
    }

    return {
      items,
      mailCategory: 'certificate',
      summaryLabel: `${certificateType} for "${customEventTitle}"`,
    };
  }

  app.get('/api/admin/mail/state', requireAdmin, (_req, res) => {
    const state = store.getState();
    res.json({
      smtpConfigured: isSmtpConfigured(),
      smtpStatus: getSmtpPublicStatus(),
      mailSettings: state.mailSettings,
      emailLogs: state.emailLogs ?? [],
    });
  });

  app.get('/api/admin/mail/smtp-config', requireAdmin, (_req, res) => {
    res.json(getSmtpPublicStatus());
  });

  app.post('/api/admin/mail/smtp-config', requireAdmin, async (req: AuthedRequest, res) => {
    const host = trimStr(req.body?.host, 160) || 'smtp.gmail.com';
    const port = Number(req.body?.port) || 465;
    const user = trimStr(req.body?.user, 160);
    const pass = typeof req.body?.pass === 'string' ? req.body.pass.trim() : '';

    if (!user || !pass) {
      res.status(400).json({ error: 'Sender email and app password are required.' });
      return;
    }

    try {
      await verifyAndSaveSmtpConfig({ host, port, user, pass });
      store.logAudit({
        actorName: req.user!.name,
        actorRole: 'admin',
        action: `Configured Auto-Send SMTP (${user} via ${host}:${port})`,
        target: 'smtp-config',
        category: 'Mail',
      });

      // Automatically flush any queued registration/welcome emails once SMTP becomes active
      const state = store.getState();
      const queued = (state.emailLogs ?? []).filter((l) => l.status === 'queued');
      let flushedSent = 0;
      for (let i = 0; i < queued.length; i += 5) {
        const chunk = queued.slice(i, i + 5);
        await Promise.all(
          chunk.map(async (log) => {
            const dispatch = await dispatchEmailOrQueue({
              to: log.recipientEmail,
              subject: log.subject,
              text: log.bodyText,
              html: log.bodyHtml || log.bodyText,
            });
            log.status = dispatch.status;
            log.channel = dispatch.channel;
            log.error = dispatch.error;
            if (dispatch.sentAt) log.sentAt = dispatch.sentAt;
            if (dispatch.status === 'sent') flushedSent += 1;
          })
        );
      }

      store.commit();
      res.json({
        ok: true,
        smtpConfigured: true,
        smtpStatus: getSmtpPublicStatus(),
        flushedSent,
        message:
          flushedSent > 0
            ? `Auto-Send email enabled! Verified ${user} and sent ${flushedSent} queued email(s).`
            : `Auto-Send email enabled! Verified ${user} — all event registrations will now email automatically.`,
      });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? `SMTP verification failed: ${err.message}`
            : 'Could not verify Gmail/SMTP credentials. Make sure you are using a 16-character Gmail App Password.',
      });
    }
  });

  app.delete('/api/admin/mail/smtp-config', requireAdmin, (req: AuthedRequest, res) => {
    clearSavedSmtpConfig();
    store.logAudit({
      actorName: req.user!.name,
      actorRole: 'admin',
      action: 'Cleared saved Auto-Send SMTP configuration',
      target: 'smtp-config',
      category: 'Mail',
    });
    store.commit();
    res.json({ ok: true, smtpConfigured: isSmtpConfigured(), smtpStatus: getSmtpPublicStatus() });
  });

  app.post('/api/admin/mail/test', requireAdmin, async (req: AuthedRequest, res) => {
    const status = getSmtpPublicStatus();
    const targetEmail = trimStr(req.body?.to, 160) || status.user || req.user?.email || 'lvprasaderva@gmail.com';
    const tpl = buildInformationBroadcastEmail({
      recipientName: req.user!.name,
      subject: 'GDG ON CAMPUS-SVREC — Auto-Mail Test Successful',
      headline: 'Automated Email Delivery Is Active',
      messageBody: `This is a confirmation that automated emails from ${status.user || 'lvprasaderva@gmail.com'} are working properly. All event registrations and broadcasts will send automatically.`,
      signature: store.getState().mailSettings.organizationSignature,
    });
    const dispatch = await dispatchEmailOrQueue({
      to: targetEmail,
      subject: tpl.subject,
      text: tpl.text,
      html: tpl.html,
    });
    if (dispatch.status !== 'sent') {
      res.status(400).json({
        error: dispatch.error || 'SMTP is not configured yet. Enter your 16-char Gmail App Password first.',
      });
      return;
    }
    res.json({ ok: true, message: `Test email sent to ${targetEmail}!` });
  });

  app.patch('/api/admin/mail/settings', requireAdmin, (req: AuthedRequest, res) => {
    const state = store.getState();
    const current = state.mailSettings;
    if (typeof req.body?.autoSendEventConfirmation === 'boolean') {
      current.autoSendEventConfirmation = req.body.autoSendEventConfirmation;
    }
    if (typeof req.body?.autoSendApprovalEmail === 'boolean') {
      current.autoSendApprovalEmail = req.body.autoSendApprovalEmail;
    }
    if (typeof req.body?.autoSendWelcomeEmail === 'boolean') {
      current.autoSendWelcomeEmail = req.body.autoSendWelcomeEmail;
    }
    if (typeof req.body?.organizationSignature === 'string') {
      const sig = trimStr(req.body.organizationSignature, 240);
      if (sig) current.organizationSignature = sig;
    }

    store.logAudit({
      actorName: req.user!.name,
      actorRole: 'admin',
      action: `Updated automated email rules (RSVP Confirmation: ${current.autoSendEventConfirmation ? 'ON' : 'OFF'}, Approval Mail: ${current.autoSendApprovalEmail ? 'ON' : 'OFF'}, Welcome Mail: ${current.autoSendWelcomeEmail ? 'ON' : 'OFF'})`,
      target: 'mail-settings',
      category: 'Mail',
    });
    store.commit();

    res.json({
      smtpConfigured: isSmtpConfigured(),
      mailSettings: current,
    });
  });

  app.post('/api/admin/mail/prepare-batch', requireAdmin, (req: AuthedRequest, res) => {
    const resolved = resolveAdminMailBatch(
      (req.body ?? {}) as Record<string, unknown>,
      req.user!.name
    );
    if (resolved.error) {
      res.status(400).json({ error: resolved.error });
      return;
    }
    res.json({
      totalRecipients: resolved.items.length,
      summaryLabel: resolved.summaryLabel,
      items: resolved.items,
      smtpConfigured: isSmtpConfigured(),
    });
  });

  app.post('/api/admin/mail/send', requireAdmin, async (req: AuthedRequest, res) => {
    const resolved = resolveAdminMailBatch(
      (req.body ?? {}) as Record<string, unknown>,
      req.user!.name
    );
    if (resolved.error) {
      res.status(400).json({ error: resolved.error });
      return;
    }

    let sentCount = 0;
    let queuedCount = 0;
    let failedCount = 0;

    for (let i = 0; i < resolved.items.length; i += 5) {
      const chunk = resolved.items.slice(i, i + 5);
      await Promise.all(
        chunk.map(async (item) => {
          const dispatch = await dispatchEmailOrQueue({
            to: item.recipientEmail,
            subject: item.subject,
            text: item.bodyText,
            html: item.bodyHtml,
          });
          if (dispatch.status === 'sent') sentCount += 1;
          else if (dispatch.status === 'queued') queuedCount += 1;
          else failedCount += 1;

          store.recordEmailLog({
            category: item.category,
            recipientName: item.recipientName,
            recipientEmail: item.recipientEmail,
            subject: item.subject,
            bodyText: item.bodyText,
            bodyHtml: item.bodyHtml,
            eventId: item.eventId,
            eventTitle: item.eventTitle,
            certificateId: item.certificateId,
            status: dispatch.status,
            channel: dispatch.channel,
            error: dispatch.error,
            triggeredBy: `Admin (${req.user!.name})`,
            sentAt: dispatch.sentAt,
          });
        })
      );
    }

    store.logAudit({
      actorName: req.user!.name,
      actorRole: 'admin',
      action: `Dispatched ${resolved.summaryLabel} to ${resolved.items.length} user(s) — ${sentCount} sent, ${queuedCount} queued, ${failedCount} failed`,
      target: resolved.mailCategory,
      category: 'Mail',
    });
    store.commit();

    res.json({
      ok: true,
      smtpConfigured: isSmtpConfigured(),
      totalRecipients: resolved.items.length,
      sentCount,
      queuedCount,
      failedCount,
    });
  });

  app.post('/api/admin/mail/log-client-dispatch', requireAdmin, (req: AuthedRequest, res) => {
    const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];
    if (entries.length === 0) {
      res.status(400).json({ error: 'No email dispatch results provided.' });
      return;
    }

    const state = store.getState();
    let sentCount = 0;
    let failedCount = 0;

    for (const raw of entries.slice(0, 250)) {
      const existingLogId = trimStr(raw?.existingLogId, 64);
      const status = raw?.status === 'sent' ? 'sent' : 'failed';
      const errorMsg = trimStr(raw?.error, 300) || undefined;
      if (status === 'sent') sentCount += 1;
      else failedCount += 1;

      if (existingLogId) {
        const existing = state.emailLogs.find((l) => l.id === existingLogId);
        if (existing) {
          existing.status = status;
          existing.channel = 'gmail';
          existing.error = errorMsg;
          if (status === 'sent') {
            existing.sentAt = new Date().toISOString();
          }
          continue;
        }
      }

      const recipientEmail = trimStr(raw?.recipientEmail, 160).toLowerCase();
      if (!SVREC_EMAIL_RE.test(recipientEmail)) continue;
      const validCategories: MailCategory[] = [
        'registration_confirmation',
        'rsvp_status',
        'welcome',
        'information',
        'certificate',
      ];
      const category = validCategories.includes(raw?.category)
        ? (raw.category as MailCategory)
        : 'information';

      store.recordEmailLog({
        category,
        recipientName: trimStr(raw?.recipientName, 120) || recipientEmail,
        recipientEmail,
        subject: sanitizeHeaderValue(trimStr(raw?.subject, 180) || 'GDG ON CAMPUS-SVREC Notice'),
        bodyText: trimStr(raw?.bodyText, 4000),
        bodyHtml: typeof raw?.bodyHtml === 'string' ? raw.bodyHtml.slice(0, 16000) : undefined,
        eventId: trimStr(raw?.eventId, 64) || undefined,
        eventTitle: trimStr(raw?.eventTitle, 180) || undefined,
        certificateId: trimStr(raw?.certificateId, 64) || undefined,
        status,
        channel: 'gmail',
        error: errorMsg,
        triggeredBy: `Admin Gmail (${req.user!.name})`,
        sentAt: status === 'sent' ? new Date().toISOString() : undefined,
      });
    }

    const summaryLabel = trimStr(req.body?.summaryLabel, 180) || 'Gmail batch dispatch';
    store.logAudit({
      actorName: req.user!.name,
      actorRole: 'admin',
      action: `Sent via Gmail (${summaryLabel}): ${sentCount} delivered, ${failedCount} failed`,
      target: 'gmail-dispatch',
      category: 'Mail',
    });
    store.commit();

    res.json({ ok: true, sentCount, failedCount });
  });

  app.post('/api/admin/mail/retry-queued', requireAdmin, async (req: AuthedRequest, res) => {
    if (!isSmtpConfigured()) {
      res.status(400).json({
        error:
          'Server SMTP is not configured in environment secrets yet. Use "Dispatch via Gmail" or configure SMTP_HOST, SMTP_USER, and SMTP_PASS.',
      });
      return;
    }

    const state = store.getState();
    const requestedIds = Array.isArray(req.body?.logIds)
      ? new Set(req.body.logIds.map((id: unknown) => String(id)))
      : null;

    const targets = state.emailLogs.filter(
      (l) =>
        (l.status === 'queued' || l.status === 'failed') &&
        (!requestedIds || requestedIds.has(l.id))
    );

    if (targets.length === 0) {
      res.json({ ok: true, processed: 0, sentCount: 0, failedCount: 0 });
      return;
    }

    let sentCount = 0;
    let failedCount = 0;
    for (let i = 0; i < targets.length; i += 5) {
      const chunk = targets.slice(i, i + 5);
      await Promise.all(
        chunk.map(async (log) => {
          const dispatch = await dispatchEmailOrQueue({
            to: log.recipientEmail,
            subject: log.subject,
            text: log.bodyText,
            html: log.bodyHtml || log.bodyText,
          });
          log.status = dispatch.status;
          log.channel = dispatch.channel;
          log.error = dispatch.error;
          if (dispatch.sentAt) log.sentAt = dispatch.sentAt;
          if (dispatch.status === 'sent') sentCount += 1;
          else failedCount += 1;
        })
      );
    }

    store.logAudit({
      actorName: req.user!.name,
      actorRole: 'admin',
      action: `Retried ${targets.length} queued/failed email(s) via SMTP (${sentCount} sent, ${failedCount} failed)`,
      target: 'mail-queue',
      category: 'Mail',
    });
    store.commit();

    res.json({ ok: true, processed: targets.length, sentCount, failedCount });
  });

  app.get('/api/admin/database/export', requireAdmin, (_req: AuthedRequest, res) => {
    res.json(store.exportDatabaseData());
  });

  app.delete('/api/admin/history/logins', requireAdmin, (req: AuthedRequest, res) => {
    const state = store.getState();
    const cleared = state.loginHistory?.length ?? 0;
    state.loginHistory = [];
    store.logAudit({
      actorName: req.user!.name,
      actorRole: 'admin',
      action: `Cleared login history (${cleared} record(s))`,
      target: 'login-history',
      category: 'System',
    });
    store.commit();
    res.json({ ok: true, cleared });
  });

  app.delete('/api/admin/history/audit', requireAdmin, (_req: AuthedRequest, res) => {
    const state = store.getState();
    const cleared = state.auditLogs?.length ?? 0;
    state.auditLogs = [];
    store.commit();
    res.json({ ok: true, cleared });
  });

  app.delete('/api/admin/history/emails', requireAdmin, (req: AuthedRequest, res) => {
    const state = store.getState();
    const cleared = state.emailLogs?.length ?? 0;
    state.emailLogs = [];
    store.logAudit({
      actorName: req.user!.name,
      actorRole: 'admin',
      action: `Cleared mail & certificate history (${cleared} record(s))`,
      target: 'email-logs',
      category: 'Mail',
    });
    store.commit();
    res.json({ ok: true, cleared });
  });

  app.delete('/api/admin/history/rsvps', requireAdmin, (req: AuthedRequest, res) => {
    const state = store.getState();
    const eventId = trimStr(req.query?.eventId, 80);
    let cleared = 0;
    for (const evt of state.events) {
      if (eventId && eventId !== 'ALL' && evt.id !== eventId) continue;
      cleared += evt.rsvps.length;
      evt.rsvps = [];
      evt.rsvpCount = 0;
    }
    store.logAudit({
      actorName: req.user!.name,
      actorRole: 'admin',
      action:
        eventId && eventId !== 'ALL'
          ? `Cleared ${cleared} event registration(s) for event ${eventId}`
          : `Cleared all event registrations (${cleared} record(s))`,
      target: eventId || 'all-rsvps',
      category: 'Event',
    });
    store.commit();
    res.json({ ok: true, cleared });
  });

  app.delete('/api/admin/history/all', requireAdmin, (_req: AuthedRequest, res) => {
    const state = store.getState();
    const logins = state.loginHistory?.length ?? 0;
    const audits = state.auditLogs?.length ?? 0;
    const emails = state.emailLogs?.length ?? 0;
    let rsvps = 0;
    for (const evt of state.events) {
      rsvps += evt.rsvps.length;
      evt.rsvps = [];
      evt.rsvpCount = 0;
    }
    state.loginHistory = [];
    state.auditLogs = [];
    state.emailLogs = [];
    store.commit();
    res.json({
      ok: true,
      cleared: { logins, audits, emails, rsvps },
    });
  });

  app.post('/api/admin/database/import', requireAdmin, (req: AuthedRequest, res) => {
    const body = req.body as { data?: Record<string, unknown>; mode?: 'merge' | 'replace' };
    const payload = body?.data && typeof body.data === 'object' ? body.data : (req.body as Record<string, unknown>);
    if (!payload || typeof payload !== 'object') {
      res.status(400).json({ error: 'Invalid JSON import payload.' });
      return;
    }
    const mode = body?.mode === 'replace' ? 'replace' : 'merge';
    const imported = store.importDatabaseData(payload, mode, req.user!.id);
    store.logAudit({
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: `Imported database (${mode})`,
      target: Object.entries(imported)
        .filter(([, count]) => count > 0)
        .map(([k, count]) => `${k}: ${count}`)
        .join(', ') || 'No records',
      category: 'System',
    });
    store.commit();
    res.json({ ok: true, mode, imported });
  });

  app.post('/api/admin/database/reset', requireAdmin, (req: AuthedRequest, res) => {
    store.resetDatabaseFresh(req.user!.id);
    store.logAudit({
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'Cleared database and started fresh',
      target: 'All collections reset',
      category: 'System',
    });
    store.commit();
    res.json({ ok: true, message: 'Database cleared and reset to fresh state.' });
  });

  app.get('/api/admin/export/:type', requireAdmin, (req: AuthedRequest, res) => {
    const state = store.getState();
    const exportType = req.params.type;

    if (exportType === 'tasks') {
      const headers = [
        'Task ID',
        'Title',
        'Domain',
        'Assignee',
        'Priority',
        'Status',
        'Progress (%)',
        'Review Status',
        'Deadline',
        'Submission URL',
      ];
      const rows = state.tasks.map((t) => {
        const assignee = state.members.find((m) => m.id === t.assigneeId)?.name ?? 'Unassigned';
        return [
          t.id,
          t.title,
          t.domain,
          assignee,
          t.priority,
          t.status,
          t.progress,
          t.reviewStatus,
          t.deadline,
          t.submissionUrl,
        ]
          .map(escapeCsvCell)
          .join(',');
      });
      const csv = [headers.join(','), ...rows].join('\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="gdg-svrec-tasks-report.csv"'
      );
      res.send(csv);
      return;
    }

    if (exportType === 'attendance') {
      const headers = [
        'Registration ID',
        'Event Title',
        'Event Date',
        'Venue',
        'Attendee Name',
        'Roll Number',
        'Phone',
        'Email',
        'Department',
        'Approval Status',
        'Registered At',
        'Total Event RSVPs',
      ];
      const rows: string[] = [];
      for (const evt of state.events) {
        if (evt.rsvps.length === 0) {
          rows.push(
            ['—', evt.title, evt.date, evt.venue, '—', '—', '—', '—', '—', '—', '—', evt.rsvpCount]
              .map(escapeCsvCell)
              .join(',')
          );
        } else {
          for (const r of evt.rsvps) {
            rows.push(
              [
                r.id,
                evt.title,
                evt.date,
                evt.venue,
                r.name,
                r.rollNumber ?? '',
                r.phone ?? '',
                r.email,
                r.department,
                r.approvalStatus ?? 'pending',
                r.registeredAt,
                evt.rsvpCount,
              ]
                .map(escapeCsvCell)
                .join(',')
            );
          }
        }
      }
      const csv = [headers.join(','), ...rows].join('\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="gdg-svrec-event-attendance.csv"'
      );
      res.send(csv);
      return;
    }

    if (exportType === 'members') {
      const headers = [
        'Member ID',
        'Full Name',
        'Email',
        'Role',
        'Team',
        'Domain',
        'Department',
        'Year',
        'Status',
        'Joined Date',
      ];
      const rows = state.members.map((m) =>
        [
          m.id,
          m.name,
          m.email ?? '',
          m.role,
          m.title,
          m.domain,
          m.department,
          m.year,
          m.status,
          m.joinedAt,
        ]
          .map(escapeCsvCell)
          .join(',')
      );
      const csv = [headers.join(','), ...rows].join('\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="gdg-svrec-registered-users.csv"'
      );
      res.send(csv);
      return;
    }

    if (exportType === 'full-json') {
      const sanitizedBackup = {
        exportedAt: new Date().toISOString(),
        exportedBy: req.user!.email,
        members: state.members.map(({ passwordHash: _ph, ...rest }) => rest),
        events: state.events,
        tasks: state.tasks,
        meetings: state.meetings,
        calendar: state.calendar,
        resources: state.resources,
        announcements: state.announcements,
        mailSettings: state.mailSettings,
        emailLogs: state.emailLogs ?? [],
        loginHistory: state.loginHistory ?? [],
        auditLogs: state.auditLogs,
      };
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="gdg-svrec-admin-backup.json"'
      );
      res.send(JSON.stringify(sanitizedBackup, null, 2));
      return;
    }

    res.status(400).json({
      error: 'Export type must be "members", "tasks", "attendance", or "full-json".',
    });
  });

  // 404 for unknown /api routes
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Global error handler so malformed JSON or unexpected errors never crash the server
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[server] Request error:', err);
    if (res.headersSent) return;
    const status =
      typeof (err as { status?: unknown })?.status === 'number'
        ? ((err as { status: number }).status)
        : 500;
    res.status(status).json({
      error: status === 400 ? 'Invalid request payload.' : 'Internal server error. Please retry.',
    });
  });

  // Periodic cleanup of expired rate-limit & login lockout maps to prevent memory growth
  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [k, v] of apiRateBuckets) {
      if (v.resetAt <= now) apiRateBuckets.delete(k);
    }
    for (const [k, v] of loginAttempts) {
      if (v.resetAt <= now) loginAttempts.delete(k);
    }
  }, 5 * 60_000);
  if (typeof cleanupTimer.unref === 'function') cleanupTimer.unref();

  // =========================================================================
  // VITE DEV MIDDLEWARE / PRODUCTION STATIC SERVING
  // =========================================================================

  const distDir = path.resolve(process.cwd(), 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distDir);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(
      express.static(distDir, {
        maxAge: '1d',
        etag: true,
      })
    );
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`GDG ON CAMPUS-SVREC server running on http://0.0.0.0:${PORT}`);
  });

  // High-concurrency HTTP server socket & timeout tuning
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
  server.requestTimeout = 30_000;
  server.maxConnections = 10_000;

  const gracefulShutdown = (signal: string) => {
    console.log(`[server] Received ${signal}, flushing store to disk...`);
    try {
      store.flushSync();
    } catch (err) {
      console.error('[server] Failed to flush store on shutdown:', err);
    }
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 3000).unref();
  };

  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('uncaughtException', (err) => {
    console.error('[server] Uncaught exception (recovered):', err);
  });
  process.on('unhandledRejection', (reason) => {
    console.error('[server] Unhandled rejection (recovered):', reason);
  });
}

startServer();
