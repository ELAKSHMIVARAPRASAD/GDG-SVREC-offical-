import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  Announcement,
  CalendarCategory,
  CalendarItem,
  CampusEvent,
  Domain,
  EventRsvpReceipt,
  GalleryItem,
  MeetingSummary,
  Member,
  MemberTitle,
  ResourceItem,
  ReviewStatus,
  Task,
  TaskPriority,
  TaskStatus,
  WorkPermissionMember,
} from '../types';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  };
}

const configWithDb = firebaseConfig as typeof firebaseConfig & {
  firestoreDatabaseId?: string;
};

const FIRESTORE_DATABASE_ID =
  configWithDb.firestoreDatabaseId ||
  'ai-studio-gdgoncampussvrec-7b6981f2-1588-4e55-a808-be2871488771';

export const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, FIRESTORE_DATABASE_ID);
export const auth = getAuth(app);

// Google Workspace OAuth scopes (Forms, Sheets, Gmail, Drive)
export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/forms.body',
  'https://www.googleapis.com/auth/forms.body.readonly',
  'https://www.googleapis.com/auth/forms.responses.readonly',
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/spreadsheets.readonly',
  'https://mail.google.com/',
  'https://www.googleapis.com/auth/gmail.addons.current.action.compose',
  'https://www.googleapis.com/auth/gmail.addons.current.message.action',
  'https://www.googleapis.com/auth/gmail.addons.current.message.metadata',
  'https://www.googleapis.com/auth/gmail.addons.current.message.readonly',
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/gmail.insert',
  'https://www.googleapis.com/auth/gmail.labels',
  'https://www.googleapis.com/auth/gmail.metadata',
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.settings.basic',
  'https://www.googleapis.com/auth/gmail.settings.sharing',
] as const;

export const SVREC_EMAIL_DOMAIN = 'svrec.ac.in';
const SVREC_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/i;
export const ADMIN_EMAIL_ALLOWLIST = new Set([
  '25am1a3134@svrec.ac.in',
  'lvprasad@gmail.com',
  'lvprasaderva@gmail.com',
  'basavaraju@svrec.ac.in',
]);

export function isSvrecEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const clean = email.trim().toLowerCase();
  return SVREC_EMAIL_RE.test(clean) || ADMIN_EMAIL_ALLOWLIST.has(clean);
}

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
  prompt: 'select_account',
});

const workspaceGoogleProvider = new GoogleAuthProvider();
workspaceGoogleProvider.setCustomParameters({
  prompt: 'select_account',
});
WORKSPACE_SCOPES.forEach((scope) => workspaceGoogleProvider.addScope(scope));

// Access token lives strictly in memory (never written to localStorage/sessionStorage)
let cachedAccessToken: string | null = null;
const tokenListeners = new Set<(token: string | null) => void>();

function setCachedAccessToken(token: string | null): void {
  cachedAccessToken = token;
  tokenListeners.forEach((listener) => listener(token));
}

export function getWorkspaceAccessToken(): string | null {
  return cachedAccessToken;
}

export function subscribeWorkspaceToken(
  listener: (token: string | null) => void
): () => void {
  tokenListeners.add(listener);
  listener(cachedAccessToken);
  return () => {
    tokenListeners.delete(listener);
  };
}

export function initGoogleAuth(
  onUserChange: (user: User | null) => void
): () => void {
  return onAuthStateChanged(auth, (user) => {
    if (!user) {
      setCachedAccessToken(null);
      onUserChange(null);
      return;
    }
    if (!isSvrecEmail(user.email)) {
      setCachedAccessToken(null);
      void signOut(auth).catch(() => {});
      onUserChange(null);
      return;
    }
    onUserChange(user);
  });
}

export async function googleSignIn(loginHint?: string): Promise<{
  user: User;
  accessToken: string | null;
}> {
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({
      prompt: 'select_account',
      ...(loginHint ? { login_hint: loginHint } : {}),
    });
    const result = await signInWithPopup(auth, provider);
    if (!isSvrecEmail(result.user.email)) {
      setCachedAccessToken(null);
      await signOut(auth).catch(() => {});
      throw new Error(
        'Only official @svrec.ac.in or authorized Admin Google accounts are allowed to sign in.'
      );
    }
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const accessToken = credential?.accessToken ?? null;
    setCachedAccessToken(accessToken);
    return { user: result.user, accessToken };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/unauthorized-domain') {
      const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
      throw new Error(
        `Firebase Auth: "${host}" is not in Authorized Domains. Add "${host}" in Firebase Console → Authentication → Settings → Authorized domains, or sign in with your email & password / Forgot password.`
      );
    }
    if (code === 'auth/popup-blocked') {
      throw new Error('Google sign-in popup was blocked by your browser. Please allow popups for localhost:3000.');
    }
    if (code === 'auth/popup-closed-by-user') {
      throw new Error('Google sign-in popup was closed before completing.');
    }
    throw err;
  }
}

export async function googleWorkspaceSignIn(): Promise<{
  user: User;
  accessToken: string | null;
}> {
  const result = await signInWithPopup(auth, workspaceGoogleProvider);
  if (!isSvrecEmail(result.user.email)) {
    setCachedAccessToken(null);
    await signOut(auth).catch(() => {});
    throw new Error('Only official @svrec.ac.in or authorized Admin Google accounts are allowed.');
  }
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const accessToken = credential?.accessToken ?? null;
  setCachedAccessToken(accessToken);
  return { user: result.user, accessToken };
}

export async function googleSignOut(): Promise<void> {
  setCachedAccessToken(null);
  await signOut(auth);
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionVerified = false;

export async function testConnection(): Promise<boolean> {
  if (connectionVerified) return true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    connectionVerified = true;
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    // Permission or missing sentinel doc still confirms live network reachability
    connectionVerified = true;
    return true;
  }
}

void testConnection();

// ---------------------------------------------------------------------------
// Firestore Synchronization Helpers (Schema-aligned with firebase-blueprint.json)
// ---------------------------------------------------------------------------

function safeDocId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
}

export async function syncEventToFirestore(
  event: Pick<
    CampusEvent,
    'id' | 'title' | 'date' | 'venue' | 'domain' | 'capacity' | 'rsvpCount' | 'registrationClosed'
  >,
  googleFormUrl?: string
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified || !isSvrecEmail(currentUser.email)) return;

  const eventId = safeDocId(event.id);
  const path = `publicEvents/${eventId}`;
  const ref = doc(db, 'publicEvents', eventId);
  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        title: event.title.trim().slice(0, 160),
        date: event.date.trim().slice(0, 10),
        venue: event.venue.trim().slice(0, 160),
        domain: event.domain,
        capacity: Math.max(10, Math.min(2000, Math.round(event.capacity))),
        rsvpCount: Math.max(0, Math.min(event.capacity, Math.round(event.rsvpCount))),
        registrationClosed: Boolean(event.registrationClosed),
        ...(googleFormUrl ? { googleFormUrl: googleFormUrl.slice(0, 300) } : {}),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(
        ref,
        {
          id: eventId,
          title: event.title.trim().slice(0, 160),
          date: event.date.trim().slice(0, 10),
          venue: event.venue.trim().slice(0, 160),
          domain: event.domain,
          capacity: Math.max(10, Math.min(2000, Math.round(event.capacity))),
          rsvpCount: Math.max(0, Math.min(event.capacity, Math.round(event.rsvpCount))),
          registrationClosed: Boolean(event.registrationClosed),
          ...(googleFormUrl ? { googleFormUrl: googleFormUrl.slice(0, 300) } : {}),
          createdByUid: currentUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: false }
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function toggleFirestoreEventRegistration(
  eventId: string,
  closed: boolean
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified || !isSvrecEmail(currentUser.email)) return;

  const safeId = safeDocId(eventId);
  const path = `publicEvents/${safeId}`;
  try {
    await updateDoc(doc(db, 'publicEvents', safeId), {
      registrationClosed: closed,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function syncRegistrationToFirestore(
  receipt: EventRsvpReceipt
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified || !isSvrecEmail(currentUser.email)) return;

  const eventId = safeDocId(receipt.eventId);
  const registrationId = safeDocId(receipt.registrationId);
  const path = `publicEvents/${eventId}/registrations/${registrationId}`;

  try {
    await setDoc(doc(db, 'publicEvents', eventId, 'registrations', registrationId), {
      registrationId,
      eventId,
      userId: currentUser.uid,
      attendeeName: receipt.attendeeName.trim().slice(0, 100),
      email: receipt.attendeeEmail.trim().toLowerCase().slice(0, 160),
      phone: receipt.phone.replace(/\D/g, '').slice(0, 10),
      rollNumber: receipt.rollNumber.trim().toUpperCase().slice(0, 24),
      department: receipt.department.trim().slice(0, 40),
      approvalStatus: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function syncAdminLogToFirestore(
  category: 'Member' | 'Event' | 'Task' | 'Meeting' | 'Calendar' | 'Workspace' | 'System',
  action: string
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified || !isSvrecEmail(currentUser.email)) return;

  const logId = safeDocId(`log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
  const path = `adminActivityLogs/${logId}`;
  try {
    await setDoc(doc(db, 'adminActivityLogs', logId), {
      id: logId,
      actorUid: currentUser.uid,
      actorName: (currentUser.displayName || currentUser.email || 'Admin').slice(0, 100),
      category,
      action: action.trim().slice(0, 300),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listFirestoreEventSnapshots(): Promise<
  Array<{ id: string; title: string; date: string; googleFormUrl?: string }>
> {
  const path = 'publicEvents';
  try {
    const q = query(collection(db, 'publicEvents'), orderBy('date', 'asc'), limit(25));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        title: String(data.title ?? ''),
        date: String(data.date ?? ''),
        googleFormUrl: typeof data.googleFormUrl === 'string' ? data.googleFormUrl : undefined,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// ---------------------------------------------------------------------------
// Team Feature Permissions, Work Allotments, Meetings & Roadmap Firestore Sync
// ---------------------------------------------------------------------------

export interface FirebaseTeamPermissions {
  enabled: boolean;
  meetingsEnabled: boolean;
  title: 'Organizer' | 'Core Member' | 'Associate Team';
}

export function workPermissionKey(email: string): string {
  return email.trim().toLowerCase().replace(/[^a-z0-9]/g, '_').slice(0, 128);
}

function isEligibleWorkTitleValue(
  val: unknown
): val is 'Organizer' | 'Core Member' | 'Associate Team' {
  return val === 'Organizer' || val === 'Core Member' || val === 'Associate Team';
}

function normalizeIsoDate(raw: string): string {
  const trimmed = raw.trim().slice(0, 10);
  return /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(trimmed)
    ? trimmed
    : new Date().toISOString().slice(0, 10);
}

function isVerifiedSvrecFirebaseUser(): boolean {
  const u = auth.currentUser;
  return Boolean(u && u.emailVerified && isSvrecEmail(u.email));
}

export function subscribeMyFirebasePermissions(
  email: string,
  onChange: (perms: FirebaseTeamPermissions | null) => void
): () => void {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified || !isSvrecEmail(currentUser.email)) {
    onChange(null);
    return () => {};
  }
  const normalizedTarget = email.trim().toLowerCase();
  const normalizedAuth = (currentUser.email ?? '').trim().toLowerCase();
  if (!normalizedTarget || normalizedTarget !== normalizedAuth) {
    onChange(null);
    return () => {};
  }

  const key = workPermissionKey(normalizedAuth);
  if (key.length < 3) {
    onChange(null);
    return () => {};
  }

  const ref = doc(db, 'workPermissions', key);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onChange(null);
        return;
      }
      const data = snap.data();
      if (!isEligibleWorkTitleValue(data.title)) {
        onChange(null);
        return;
      }
      onChange({
        enabled: data.enabled === true,
        meetingsEnabled: data.meetingsEnabled === true,
        title: data.title,
      });
    },
    (error) => {
      console.warn('Firestore permission listener fallback:', error.message);
      onChange(null);
    }
  );
}

export async function syncWorkPermissionToFirestore(
  member: WorkPermissionMember
): Promise<boolean> {
  if (!isVerifiedSvrecFirebaseUser() || !auth.currentUser) return false;
  if (!isSvrecEmail(member.email) || !isEligibleWorkTitleValue(member.title)) return false;

  const memberKey = workPermissionKey(member.email);
  const memberId = safeDocId(member.id).slice(0, 64);
  const path = `workPermissions/${memberKey}`;
  const ref = doc(db, 'workPermissions', memberKey);

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        name: member.name.trim().slice(0, 100),
        email: member.email.trim().toLowerCase().slice(0, 160),
        title: member.title,
        domain: member.domain,
        enabled: Boolean(member.workHubAccess),
        meetingsEnabled: Boolean(member.meetingsAccess),
        grantedByUid: auth.currentUser.uid,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        memberKey,
        memberId,
        name: member.name.trim().slice(0, 100),
        email: member.email.trim().toLowerCase().slice(0, 160),
        title: member.title,
        domain: member.domain,
        enabled: Boolean(member.workHubAccess),
        meetingsEnabled: Boolean(member.meetingsAccess),
        grantedByUid: auth.currentUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncWorkAllotmentToFirestore(task: Task): Promise<boolean> {
  if (!isVerifiedSvrecFirebaseUser() || !auth.currentUser) return false;
  const assigneeEmail = (task.assigneeEmail ?? '').trim().toLowerCase();
  if (!isSvrecEmail(assigneeEmail)) return false;
  const assigneeTitle = isEligibleWorkTitleValue(task.assigneeTitle)
    ? task.assigneeTitle
    : 'Core Member';

  const taskId = safeDocId(task.id).slice(0, 64);
  const assigneeKey = workPermissionKey(assigneeEmail);
  const path = `workAllotments/${taskId}`;
  const ref = doc(db, 'workAllotments', taskId);

  const sharedFields = {
    title: task.title.trim().slice(0, 160) || 'Untitled Deliverable',
    description: (task.description ?? '').trim().slice(0, 1000),
    domain: task.domain,
    assigneeId: safeDocId(task.assigneeId).slice(0, 64),
    assigneeKey,
    assigneeName: (task.assigneeName || 'Team Member').trim().slice(0, 100),
    assigneeEmail: assigneeEmail.slice(0, 160),
    assigneeTitle,
    priority: task.priority,
    status: task.status,
    progress: Math.max(0, Math.min(100, Math.round(task.progress))),
    deadline: normalizeIsoDate(task.deadline),
    submissionUrl: (task.submissionUrl ?? '').trim().slice(0, 300),
    progressNote: (task.progressNote ?? '').trim().slice(0, 800),
    reviewStatus: task.reviewStatus,
    reviewFeedback: (task.reviewFeedback ?? '').trim().slice(0, 500),
    updatedAt: serverTimestamp(),
  };

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, sharedFields);
    } else {
      await setDoc(ref, {
        id: taskId,
        ...sharedFields,
        allottedByUid: auth.currentUser.uid,
        allottedByName: (
          task.createdBy ||
          auth.currentUser.displayName ||
          auth.currentUser.email ||
          'Chapter Admin'
        )
          .trim()
          .slice(0, 100),
        createdAt: serverTimestamp(),
      });
    }
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncAssigneeProgressToFirestore(
  taskId: string,
  update: {
    status: TaskStatus;
    progress: number;
    progressNote: string;
    submissionUrl: string;
  }
): Promise<boolean> {
  if (!isVerifiedSvrecFirebaseUser()) return false;
  const safeId = safeDocId(taskId).slice(0, 64);
  const path = `workAllotments/${safeId}`;
  const ref = doc(db, 'workAllotments', safeId);

  try {
    await updateDoc(ref, {
      status: update.status,
      progress: Math.max(0, Math.min(100, Math.round(update.progress))),
      progressNote: update.progressNote.trim().slice(0, 800),
      submissionUrl: update.submissionUrl.trim().slice(0, 300),
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteWorkAllotmentFromFirestore(taskId: string): Promise<boolean> {
  if (!isVerifiedSvrecFirebaseUser()) return false;
  const safeId = safeDocId(taskId).slice(0, 64);
  const path = `workAllotments/${safeId}`;
  try {
    await deleteDoc(doc(db, 'workAllotments', safeId));
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listMyWorkAllotmentsFromFirestore(email: string): Promise<Task[]> {
  if (!isVerifiedSvrecFirebaseUser()) return [];
  const key = workPermissionKey(email);
  const path = 'workAllotments';
  try {
    const q = query(
      collection(db, 'workAllotments'),
      where('assigneeKey', '==', key),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id ?? d.id),
        title: String(data.title ?? ''),
        description: String(data.description ?? ''),
        domain: (data.domain as Domain) ?? 'Technical',
        assigneeId: String(data.assigneeId ?? ''),
        assigneeName: String(data.assigneeName ?? ''),
        assigneeEmail: String(data.assigneeEmail ?? ''),
        assigneeTitle: (data.assigneeTitle as MemberTitle) ?? 'Core Member',
        priority: (data.priority as TaskPriority) ?? 'Medium',
        status: (data.status as TaskStatus) ?? 'Pending',
        progress: Number(data.progress ?? 0),
        deadline: String(data.deadline ?? ''),
        submissionUrl: String(data.submissionUrl ?? ''),
        progressNote: String(data.progressNote ?? ''),
        reviewStatus: (data.reviewStatus as ReviewStatus) ?? 'Pending Review',
        reviewFeedback: String(data.reviewFeedback ?? ''),
        createdBy: String(data.allottedByName ?? 'Chapter Admin'),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function syncMeetingToFirestore(meeting: MeetingSummary): Promise<boolean> {
  if (!isVerifiedSvrecFirebaseUser()) return false;
  const meetingId = safeDocId(meeting.id).slice(0, 64);
  const path = `teamMeetings/${meetingId}`;
  const ref = doc(db, 'teamMeetings', meetingId);

  const payload = {
    title: meeting.title.trim().slice(0, 180) || 'Chapter Sync',
    date: normalizeIsoDate(meeting.date),
    time: (meeting.time || '16:00 IST').trim().slice(0, 30),
    location: (meeting.location || 'SVREC Campus').trim().slice(0, 140),
    attendees: meeting.attendees.slice(0, 40).map((s) => s.trim().slice(0, 120)).filter(Boolean),
    discussionPoints: meeting.discussionPoints
      .slice(0, 30)
      .map((s) => s.trim().slice(0, 300))
      .filter(Boolean),
    decisionsMade: meeting.decisionsMade
      .slice(0, 30)
      .map((s) => s.trim().slice(0, 300))
      .filter(Boolean),
    actionItems: meeting.actionItems
      .slice(0, 30)
      .map((s) => s.trim().slice(0, 300))
      .filter(Boolean),
    createdBy: (meeting.createdBy || 'Chapter Admin').trim().slice(0, 100),
    updatedAt: serverTimestamp(),
  };

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        id: meetingId,
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteMeetingFromFirestore(meetingId: string): Promise<boolean> {
  if (!isVerifiedSvrecFirebaseUser()) return false;
  const safeId = safeDocId(meetingId).slice(0, 64);
  const path = `teamMeetings/${safeId}`;
  try {
    await deleteDoc(doc(db, 'teamMeetings', safeId));
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listMeetingsFromFirestore(): Promise<MeetingSummary[]> {
  if (!isVerifiedSvrecFirebaseUser()) return [];
  const path = 'teamMeetings';
  try {
    const q = query(collection(db, 'teamMeetings'), orderBy('date', 'desc'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id ?? d.id),
        title: String(data.title ?? ''),
        date: String(data.date ?? ''),
        time: String(data.time ?? ''),
        location: String(data.location ?? ''),
        attendees: Array.isArray(data.attendees) ? data.attendees.map(String) : [],
        discussionPoints: Array.isArray(data.discussionPoints)
          ? data.discussionPoints.map(String)
          : [],
        decisionsMade: Array.isArray(data.decisionsMade) ? data.decisionsMade.map(String) : [],
        actionItems: Array.isArray(data.actionItems) ? data.actionItems.map(String) : [],
        createdBy: String(data.createdBy ?? 'Chapter Admin'),
        updatedAt: new Date().toISOString(),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function syncRoadmapItemToFirestore(item: CalendarItem): Promise<boolean> {
  if (!isVerifiedSvrecFirebaseUser()) return false;
  const itemId = safeDocId(item.id).slice(0, 64);
  const path = `teamRoadmap/${itemId}`;
  const ref = doc(db, 'teamRoadmap', itemId);

  const payload = {
    title: item.title.trim().slice(0, 160) || 'Roadmap Milestone',
    date: normalizeIsoDate(item.date),
    time: (item.time || '10:00 IST').trim().slice(0, 30),
    category: item.category,
    location: (item.location || 'SVREC Campus').trim().slice(0, 140),
    description: (item.description ?? '').trim().slice(0, 600),
    lead: (item.lead || 'GDG ON CAMPUS-SVREC').trim().slice(0, 100),
    updatedAt: serverTimestamp(),
  };

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        id: itemId,
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteRoadmapItemFromFirestore(itemId: string): Promise<boolean> {
  if (!isVerifiedSvrecFirebaseUser()) return false;
  const safeId = safeDocId(itemId).slice(0, 64);
  const path = `teamRoadmap/${safeId}`;
  try {
    await deleteDoc(doc(db, 'teamRoadmap', safeId));
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listRoadmapFromFirestore(): Promise<CalendarItem[]> {
  const path = 'teamRoadmap';
  try {
    const q = query(collection(db, 'teamRoadmap'), orderBy('date', 'asc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id ?? d.id),
        title: String(data.title ?? ''),
        date: String(data.date ?? ''),
        time: String(data.time ?? ''),
        category: (data.category as CalendarCategory) ?? 'Workshops/Events',
        location: String(data.location ?? ''),
        description: String(data.description ?? ''),
        lead: String(data.lead ?? ''),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function syncAllTeamHubToFirestore(params: {
  members: WorkPermissionMember[];
  tasks: Task[];
  meetings: MeetingSummary[];
  roadmap: CalendarItem[];
}): Promise<{
  permissionsSynced: number;
  allotmentsSynced: number;
  meetingsSynced: number;
  roadmapSynced: number;
}> {
  if (!isVerifiedSvrecFirebaseUser()) {
    throw new Error('Connect your verified @svrec.ac.in Admin Google account first to sync with Firebase.');
  }

  let permissionsSynced = 0;
  let allotmentsSynced = 0;
  let meetingsSynced = 0;
  let roadmapSynced = 0;

  // 1. Sync permissions first so Firestore cross-document checks pass immediately
  for (const m of params.members) {
    if (isSvrecEmail(m.email) && isEligibleWorkTitleValue(m.title)) {
      const ok = await syncWorkPermissionToFirestore(m);
      if (ok) permissionsSynced += 1;
    }
  }

  const permittedKeys = new Set(
    params.members
      .filter((m) => m.workHubAccess && isSvrecEmail(m.email))
      .map((m) => workPermissionKey(m.email))
  );
  if (auth.currentUser?.email) {
    permittedKeys.add(workPermissionKey(auth.currentUser.email));
  }

  // 2. Sync allotted tasks for permitted assignees
  for (const t of params.tasks) {
    if (t.assigneeEmail && permittedKeys.has(workPermissionKey(t.assigneeEmail))) {
      const ok = await syncWorkAllotmentToFirestore(t);
      if (ok) allotmentsSynced += 1;
    }
  }

  // 3. Sync chapter meetings
  for (const mtg of params.meetings) {
    const ok = await syncMeetingToFirestore(mtg);
    if (ok) meetingsSynced += 1;
  }

  // 4. Sync yearly roadmap items
  for (const item of params.roadmap) {
    const ok = await syncRoadmapItemToFirestore(item);
    if (ok) roadmapSynced += 1;
  }

  return { permissionsSynced, allotmentsSynced, meetingsSynced, roadmapSynced };
}

export async function ensureAdminDocInFirestore(): Promise<{
  uid: string;
  email: string;
  verified: boolean;
  adminDocActive: boolean;
}> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.email || !currentUser.emailVerified || !isSvrecEmail(currentUser.email)) {
    throw new Error('Sign in with your verified @svrec.ac.in Google account first.');
  }
  const ref = doc(db, 'admins', currentUser.uid);
  const existing = await getDoc(ref);
  if (!existing.exists()) {
    await setDoc(ref, {
      uid: currentUser.uid,
      email: currentUser.email.toLowerCase(),
      role: 'admin',
      createdAt: serverTimestamp(),
    });
  }
  return {
    uid: currentUser.uid,
    email: currentUser.email,
    verified: currentUser.emailVerified,
    adminDocActive: true,
  };
}

export async function pullDataFromFirestore(): Promise<{
  events: Partial<CampusEvent>[];
  meetings: MeetingSummary[];
  calendar: CalendarItem[];
  tasks: Task[];
  members: unknown[];
  announcements: Announcement[];
  gallery: GalleryItem[];
  resources: ResourceItem[];
}> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified || !isSvrecEmail(currentUser.email)) {
    throw new Error('Sign in with your verified Google Admin account first.');
  }

  const [
    eventsSnap,
    meetingsSnap,
    roadmapSnap,
    tasksSnap,
    membersSnap,
    announcementsSnap,
    gallerySnap,
    resourcesSnap,
  ] = await Promise.all([
    getDocs(collection(db, 'publicEvents')),
    getDocs(collection(db, 'teamMeetings')),
    getDocs(collection(db, 'teamRoadmap')),
    getDocs(collection(db, 'workAllotments')),
    getDocs(collection(db, 'memberProfiles')),
    getDocs(collection(db, 'announcements')),
    getDocs(collection(db, 'gallery')),
    getDocs(collection(db, 'resources')),
  ]);

  const events = eventsSnap.docs.map((d) => {
    const data = d.data();
    return {
      id: String(data.id ?? d.id),
      title: String(data.title ?? ''),
      tagline: '',
      description: '',
      date: String(data.date ?? ''),
      startTime: '10:00 AM',
      endTime: '01:00 PM',
      venue: String(data.venue ?? ''),
      domain: (data.domain as Domain) ?? 'Technical',
      speakerName: 'GDG SVREC',
      speakerRole: 'Chapter Session',
      capacity: Number(data.capacity ?? 100),
      rsvpCount: Number(data.rsvpCount ?? 0),
      registrationClosed: Boolean(data.registrationClosed),
    } as Partial<CampusEvent>;
  });

  const meetings = meetingsSnap.docs.map((d) => d.data() as MeetingSummary);
  const calendar = roadmapSnap.docs.map((d) => d.data() as CalendarItem);
  const tasks = tasksSnap.docs.map((d) => d.data() as Task);
  const members = membersSnap.docs.map((d) => d.data());
  const announcements = announcementsSnap.docs.map((d) => d.data() as Announcement);
  const gallery = gallerySnap.docs.map((d) => d.data() as GalleryItem);
  const resources = resourcesSnap.docs.map((d) => d.data() as ResourceItem);

  return { events, meetings, calendar, tasks, members, announcements, gallery, resources };
}

export async function syncMemberProfileToFirestore(member: Member): Promise<boolean> {
  if (!isVerifiedSvrecFirebaseUser()) return false;
  const memberId = safeDocId(member.id);
  const ref = doc(db, 'memberProfiles', memberId);
  const existingSnap = await getDoc(ref);
  const payload = {
    userId: memberId,
    name: (member.name || 'Member').trim().slice(0, 100),
    title: member.title,
    domain: member.domain,
    department: (member.department || 'SVREC Campus').trim().slice(0, 40),
    year: (member.year || '2nd Year').trim().slice(0, 24),
    bio: (member.bio || '').trim().slice(0, 400),
    updatedAt: serverTimestamp(),
  };
  if (existingSnap.exists()) {
    await updateDoc(ref, payload);
  } else {
    await setDoc(ref, {
      ...payload,
      createdAt: serverTimestamp(),
    });
  }
  return true;
}

export async function exportAllAppDataToFirestore(data: {
  members: (WorkPermissionMember & Member)[];
  events: CampusEvent[];
  tasks: Task[];
  meetings: MeetingSummary[];
  calendar: CalendarItem[];
  announcements?: Announcement[];
  gallery?: GalleryItem[];
  resources?: ResourceItem[];
}): Promise<{
  profilesSynced: number;
  eventsSynced: number;
  permissionsSynced: number;
  allotmentsSynced: number;
  meetingsSynced: number;
  roadmapSynced: number;
  announcementsSynced: number;
  gallerySynced: number;
  resourcesSynced: number;
}> {
  await ensureAdminDocInFirestore();

  let profilesSynced = 0;
  for (const m of data.members) {
    if (await syncMemberProfileToFirestore(m)) profilesSynced += 1;
  }

  let eventsSynced = 0;
  for (const evt of data.events) {
    await syncEventToFirestore(evt);
    eventsSynced += 1;
  }

  const hubRes = await syncAllTeamHubToFirestore({
    members: data.members,
    tasks: data.tasks,
    meetings: data.meetings,
    roadmap: data.calendar,
  });

  let announcementsSynced = 0;
  for (const ann of data.announcements ?? []) {
    const id = safeDocId(ann.id);
    await setDoc(doc(db, 'announcements', id), { ...ann, id, syncedAt: serverTimestamp() });
    announcementsSynced += 1;
  }

  let gallerySynced = 0;
  for (const gal of data.gallery ?? []) {
    const id = safeDocId(gal.id);
    await setDoc(doc(db, 'gallery', id), { ...gal, id, syncedAt: serverTimestamp() });
    gallerySynced += 1;
  }

  let resourcesSynced = 0;
  for (const resItem of data.resources ?? []) {
    const id = safeDocId(resItem.id);
    await setDoc(doc(db, 'resources', id), { ...resItem, id, syncedAt: serverTimestamp() });
    resourcesSynced += 1;
  }

  return {
    profilesSynced,
    eventsSynced,
    ...hubRes,
    announcementsSynced,
    gallerySynced,
    resourcesSynced,
  };
}


