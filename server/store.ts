import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AdminLoginRecord,
  Announcement,
  AuditLogEntry,
  CalendarItem,
  CampusEvent,
  EmailLogEntry,
  GalleryItem,
  LaunchState,
  MailAutomationSettings,
  MeetingSummary,
  Member,
  ResourceItem,
  Role,
  Task,
  TeamSpotlightProfile,
} from '../src/types.ts';

export interface StoredMember extends Member {
  passwordHash: string;
  placeholderAdmin?: boolean;
  passwordCustomized?: boolean;
  workHubAccess?: boolean;
  meetingsAccess?: boolean;
  roadmapAccess?: boolean;
  lastLoginAt?: string;
  loginCount?: number;
}

export interface StoredEvent extends CampusEvent {
  registrationClosed?: boolean;
  rsvps: Array<{
    id: string;
    name: string;
    email: string;
    phone?: string;
    rollNumber?: string;
    department: string;
    memberId?: string;
    registeredAt: string;
    approvalStatus?: 'pending' | 'approved' | 'declined';
  }>;
}

export interface SessionRecord {
  tokenHash: string;
  memberId: string;
  createdAt: string;
  expiresAt: string;
}

export interface DatabaseState {
  freshStart?: boolean;
  members: StoredMember[];
  tasks: Task[];
  meetings: MeetingSummary[];
  calendar: CalendarItem[];
  events: StoredEvent[];
  resources: ResourceItem[];
  gallery?: GalleryItem[];
  teamSpotlights?: TeamSpotlightProfile[];
  launchState?: LaunchState;
  announcements: Announcement[];
  auditLogs: AuditLogEntry[];
  loginHistory: AdminLoginRecord[];
  sessions: SessionRecord[];
  mailSettings: MailAutomationSettings;
  emailLogs: EmailLogEntry[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'gdg-svrec-db.json');
const SECRET_FILE = path.join(DATA_DIR, '.auth-secret');

function loadOrCreateSigningKey(): string {
  const envKey = (process.env.AUTH_SECRET || process.env.SESSION_SECRET || '').trim();
  if (envKey.length >= 16) return envKey;
  try {
    if (fs.existsSync(SECRET_FILE)) {
      const existing = fs.readFileSync(SECRET_FILE, 'utf8').trim();
      if (existing.length >= 32) return existing;
    }
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(SECRET_FILE, generated, 'utf8');
    return generated;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}

const SESSION_SIGNING_KEY = loadOrCreateSigningKey();

const LEGACY_DUMMY_NAMES = new Set([
  'Sai Kiran Reddy',
  'Praveen Kumar Naidu',
  'Ananya Sharma',
  'Divya Sri Mallela',
  'Karthikeya Rao',
  'Harshitha Devi',
  'Varun Teja Goud',
  'Meghana Reddy',
  'Rohan Varma',
  'Sneha Latha',
]);

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function hashPasswordAsync(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, 64, (err, derived) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(`${salt}:${derived.toString('hex')}`);
    });
  });
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function verifyPasswordAsync(password: string, storedHash: string): Promise<boolean> {
  return new Promise((resolve) => {
    const parts = storedHash.split(':');
    if (parts.length !== 2) {
      resolve(false);
      return;
    }
    const [salt, expectedHex] = parts;
    if (!salt || !expectedHex) {
      resolve(false);
      return;
    }
    crypto.scrypt(password, salt, 64, (err, derived) => {
      if (err) {
        resolve(false);
        return;
      }
      const expected = Buffer.from(expectedHex, 'hex');
      if (derived.length !== expected.length) {
        resolve(false);
        return;
      }
      resolve(crypto.timingSafeEqual(derived, expected));
    });
  });
}

export function signSessionToken(rawToken: string): string {
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(rawToken)
    .digest('hex');
  return `${rawToken}.${sig}`;
}

export function verifySignedToken(signedToken: string): string | null {
  const parts = signedToken.split('.');
  if (parts.length !== 2) return null;
  const [rawToken, providedSig] = parts;
  if (!rawToken || !providedSig) return null;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(rawToken)
    .digest('hex');
  const a = Buffer.from(providedSig, 'hex');
  const b = Buffer.from(expectedSig, 'hex');
  if (a.length !== b.length || a.length === 0) return null;
  return crypto.timingSafeEqual(a, b) ? rawToken : null;
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export const DEFAULT_GALLERY_ITEMS: GalleryItem[] = [
  {
    id: 'gal-organizers',
    title: 'GDG ON CAMPUS-SVREC — 2026–27 Organizers',
    category: 'Leadership Posters',
    date: '29 Aug 2026',
    caption:
      'Official announcement poster introducing Bayatigeri Basavaraju (Media Manager), Theetla Swathi (Event Manager), and Akarapu Vasanth (Technical Manager).',
    src: '/assets/aistudio/gdg_organisers_5ece8766.jpeg',
    alt: 'Official GDG ON CAMPUS-SVREC Organizers poster featuring Bayatigeri Basavaraju, Theetla Swathi, and Akarapu Vasanth',
    contain: true,
  },
  {
    id: 'gal-core-team',
    title: 'GDG ON CAMPUS-SVREC — 2026–27 Core Team',
    category: 'Leadership Posters',
    date: '29 Aug 2026',
    caption:
      'Official Core Team poster featuring Spandhana, E. LV Prasad, N. Haseena, M. Hidayathulla, and K. Sumathi.',
    src: '/assets/aistudio/gdg_core_team_f556dfaf.jpeg',
    alt: 'Official GDG ON CAMPUS-SVREC Core Team poster featuring Spandhana, E. LV Prasad, N. Haseena, M. Hidayathulla, and K. Sumathi',
    contain: true,
  },
  {
    id: 'gal-svrec-campus',
    title: 'SVR Engineering College Campus — Ayyaluru, Nandyal',
    category: 'Campus & Workshops',
    date: '18 Oct 2026',
    caption:
      'Home to GDG ON CAMPUS-SVREC and the Career Development Centre (CDC), welcoming student builders across every engineering branch.',
    src: '/src/assets/images/hero_svrec_campus_1795709090810.jpg',
    alt: 'SVR Engineering College campus main building facade in Ayyaluru, Nandyal',
  },
  {
    id: 'gal-ai-summit',
    title: 'Applied AI & Gemini Codelab Track',
    category: 'Campus & Workshops',
    date: '16 Jan 2027',
    caption:
      'Hands-on applied AI lab showcase for the Gemini & Vertex AI Campus Summit at SVR Innovation Auditorium.',
    src: '/src/assets/images/event_ai_summit_1795709098132.jpg',
    alt: 'GDG ON CAMPUS-SVREC applied AI and Gemini API hands-on workshop track banner',
  },
  {
    id: 'gal-android-jam',
    title: 'Android Compose & Firebase Study Jam',
    category: 'Campus & Workshops',
    date: '30 Jan 2027',
    caption:
      'Collaborative Saturday mobile engineering sprint hosted in SVREC Block B Seminar Hall.',
    src: '/src/assets/images/event_android_jam_1795709098132.jpg',
    alt: 'GDG ON CAMPUS-SVREC Android Jetpack Compose and Firebase study jam session graphic',
  },
  {
    id: 'gal-ideathon',
    title: 'SVREC 24-Hour Solution Challenge Ideathon',
    category: 'Campus & Workshops',
    date: '14 Feb 2027',
    caption:
      'Co-hosted with CDC Nandyal — multidisciplinary student teams prototyping UN SDG solutions together.',
    src: '/src/assets/images/event_hackathon_night_1795709098217.jpg',
    alt: 'GDG ON CAMPUS-SVREC 24-Hour Solution Challenge Ideathon student hackathon banner',
  },
];

export const DEFAULT_TEAM_SPOTLIGHTS: TeamSpotlightProfile[] = [
  {
    id: 'basavaraju',
    order: '01',
    roman: 'I',
    name: 'Bayatigeri Basavaraju',
    badge: 'Chapter Admin · Organizer',
    role: 'GDG ON CAMPUS-SVREC Organizer',
    track: 'Media Manager',
    group: 'Organizer',
    photo: '/assets/team/basavaraju.jpg',
    email: 'basavaraju@svrec.ac.in',
    linkedinUrl: 'https://www.linkedin.com/in/basavarajubayatigeri',
    githubUrl: 'https://github.com/bbasavaraju28',
    accentBar: 'bg-[#FABB05]',
    accentHex: '#FABB05',
    badgeBg: 'bg-[#FEF0C3] text-[#141824]',
    summary:
      'Leading chapter administration, media strategy, campus outreach, and visual communications for GDG ON CAMPUS-SVREC.',
    responsibilities: [
      'Chapter Admin overseeing member approvals, event governance, and official communications.',
      'Directing media coverage, brand storytelling, and campus partnership announcements.',
      'Coordinating with SVREC Career Development Centre (CDC) for workshops and hackathons.',
    ],
    skills: ['Leadership', 'Media Strategy', 'Community Building', 'Public Speaking'],
  },
  {
    id: 'swathi',
    order: '02',
    roman: 'II',
    name: 'Theetla Swathi',
    badge: 'Organizer',
    role: 'GDG ON CAMPUS-SVREC Organizer',
    track: 'Event Manager',
    group: 'Organizer',
    photo: '/assets/team/swathi.jpg',
    email: 'swathi@svrec.ac.in',
    linkedinUrl:
      'https://www.linkedin.com/in/swathi-theetla-b3949533b?utm_source=share_via&utm_content=profile&utm_medium=member_android',
    githubUrl: 'https://github.com/24am1a04b0-cloud',
    accentBar: 'bg-[#1D5CE5]',
    accentHex: '#1D5CE5',
    badgeBg: 'bg-[#D6E4FF] text-[#141824]',
    summary:
      'Planning and executing campus workshops, study jams, speaker sessions, and student registration workflows.',
    responsibilities: [
      'Designing end-to-end event schedules, venue logistics, and participant check-ins.',
      'Coordinating student volunteers, speaker hospitality, and post-event feedback.',
      'Managing campus-wide workshop outreach across all engineering departments.',
    ],
    skills: ['Event Management', 'Operations', 'Team Coordination', 'Campus Outreach'],
  },
  {
    id: 'vasanth',
    order: '03',
    roman: 'III',
    name: 'Akarapu Vasanth',
    badge: 'Organizer',
    role: 'GDG ON CAMPUS-SVREC Organizer',
    track: 'Technical Manager',
    group: 'Organizer',
    photo: '/assets/team/vasanth.jpg',
    email: 'vasanth@svrec.ac.in',
    linkedinUrl:
      'https://www.linkedin.com/in/akarapu-vasanth?utm_source=share_via&utm_content=profile&utm_medium=member_android',
    githubUrl: 'https://github.com/vasanth31d9',
    accentBar: 'bg-[#34A853]',
    accentHex: '#34A853',
    badgeBg: 'bg-[#CCEBD9] text-[#141824]',
    summary:
      'Architecting technical tracks, hands-on coding labs, Cloud & AI study jams, and project mentorship.',
    responsibilities: [
      'Curating technical curricula across Android, Cloud, Web, and Gemini AI tracks.',
      'Mentoring student teams during hackathons and technical project sprints.',
      'Reviewing lab environments and speaker demos for hands-on sessions.',
    ],
    skills: ['Google Cloud', 'Full-Stack Web', 'AI / ML', 'Technical Mentorship'],
  },
  {
    id: 'spandhana',
    order: '04',
    roman: 'IV',
    name: 'Spandhana',
    badge: 'Core Team',
    role: 'Core Team Member',
    track: 'Technical Track',
    group: 'Core Team',
    photo: '/assets/team/spandhana.jpg',
    email: 'spandanabobbla41@gmail.com',
    linkedinUrl: 'https://www.linkedin.com/help/linkedin/',
    accentBar: 'bg-[#EA4335]',
    accentHex: '#EA4335',
    badgeBg: 'bg-[#FADBD8] text-[#141824]',
    summary:
      'Supporting hands-on technical workshops, peer coding sessions, and beginner onboarding at SVREC.',
    responsibilities: [
      'Assisting students with lab setup during study jams and technical bootcamps.',
      'Helping prepare starter repositories and workshop code walkthroughs.',
    ],
    skills: ['Web Development', 'Problem Solving', 'Peer Mentoring'],
  },
  {
    id: 'lvprasad',
    order: '05',
    roman: 'V',
    name: 'E. LV Prasad',
    badge: 'Core Team',
    role: 'Core Team Member',
    track: 'Technical Track',
    group: 'Core Team',
    photo: '/assets/team/lvprasad.jpg',
    email: 'lvprasaderva@gmail.com',
    linkedinUrl:
      'https://www.linkedin.com/in/lakshmi-vara-prasad-erva-02633132b?utm_source=share_via&utm_content=profile&utm_medium=member_android',
    githubUrl: 'https://github.com/ELAKSHMIVARAPRASAD',
    accentBar: 'bg-[#34A853]',
    accentHex: '#34A853',
    badgeBg: 'bg-[#CCEBD9] text-[#141824]',
    summary:
      'Building developer demos, leading technical study jams, and guiding students on modern web & AI tools.',
    responsibilities: [
      'Delivering hands-on sessions and troubleshooting live coding labs.',
      'Collaborating on campus web platforms and technical project builds.',
    ],
    skills: ['TypeScript', 'React & Firebase', 'Cloud & AI', 'System Design'],
  },
  {
    id: 'haseena',
    order: '06',
    roman: 'VI',
    name: 'N. Haseena',
    badge: 'Core Team',
    role: 'Core Team Member',
    track: 'Technical Track',
    group: 'Core Team',
    photo: '/assets/team/haseena.jpg',
    email: 'haseena@svrec.ac.in',
    accentBar: 'bg-[#FABB05]',
    accentHex: '#FABB05',
    badgeBg: 'bg-[#FEF0C3] text-[#141824]',
    summary:
      'Contributing to technical workshops, student project reviews, and community study groups.',
    responsibilities: [
      'Facilitating hands-on coding checkpoints and beginner-friendly labs.',
      'Supporting hackathon teams with technical documentation and demos.',
    ],
    skills: ['Android & Kotlin', 'Python', 'Workshop Facilitation'],
  },
  {
    id: 'hidayathulla',
    order: '07',
    roman: 'VII',
    name: 'M. Hidayathulla',
    badge: 'Core Team',
    role: 'Core Team Member',
    track: 'Social Media Track',
    group: 'Core Team',
    photo: '/assets/team/hidayathulla.jpg',
    email: 'hidayathulla@svrec.ac.in',
    linkedinUrl: 'https://www.linkedin.com/in/hidayathullamulla',
    githubUrl: 'https://github.com/MULLAHIDAYATHULLA3268',
    accentBar: 'bg-[#1D5CE5]',
    accentHex: '#1D5CE5',
    badgeBg: 'bg-[#D6E4FF] text-[#141824]',
    summary:
      'Managing digital community engagement, event promotions, and social media highlights across campus.',
    responsibilities: [
      'Publishing event announcements, recaps, and community spotlights.',
      'Growing student participation across Instagram, LinkedIn, and WhatsApp channels.',
    ],
    skills: ['Social Media', 'Content Strategy', 'Community Engagement'],
  },
  {
    id: 'sumathi',
    order: '08',
    roman: 'VIII',
    name: 'K. Sumathi',
    badge: 'Core Team',
    role: 'Core Team Member',
    track: 'Social Media Track',
    group: 'Core Team',
    photo: '/assets/team/sumathi.jpg',
    email: 'sumathi@svrec.ac.in',
    linkedinUrl:
      'https://www.linkedin.com/in/swathi-theetla-b3949533b?utm_source=share_via&utm_content=profile&utm_medium=member_android',
    githubUrl: 'https://github.com/24am1a04b0-cloud',
    accentBar: 'bg-[#34A853]',
    accentHex: '#34A853',
    badgeBg: 'bg-[#CCEBD9] text-[#141824]',
    summary:
      'Crafting event creatives, community announcements, and student engagement campaigns for GDG SVREC.',
    responsibilities: [
      'Designing promotional visuals and event recap stories.',
      'Coordinating digital outreach for upcoming workshops and study jams.',
    ],
    skills: ['Visual Design', 'Digital Outreach', 'Event Storytelling'],
  },
];

export function sanitizeHttpUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const trimmedStart = str.replace(/^[\s]+/, '');
  const needsPrefix = /^[=+\-@\t\r]/.test(trimmedStart);
  const safe = needsPrefix ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function toCleanTitleCase(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return trimmed;
  // Normalize all-caps or awkward casing like "CHAGAM SAI KEERTHI" or "G.sree Poojitha"
  const isAllCaps = trimmed === trimmed.toUpperCase() && /[A-Z]/.test(trimmed);
  const hasLowerAfterDot = /\.[a-z]/.test(trimmed);
  if (!isAllCaps && !hasLowerAfterDot) return trimmed;
  return trimmed
    .toLowerCase()
    .replace(/(^|[\s.])([a-z])/g, (_m, sep: string, ch: string) => `${sep}${ch.toUpperCase()}`);
}

function createSeedData(): DatabaseState {
  const adminPassword = process.env.ADMIN_PASSWORD?.trim();
  const envAdminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const adminEmail =
    envAdminEmail && /^[a-z0-9._%+-]+@svrec\.ac\.in$/i.test(envAdminEmail)
      ? envAdminEmail
      : 'basavaraju@svrec.ac.in';
  const memberPassword = process.env.MEMBER_DEMO_PASSWORD?.trim();

  const adminHash = adminPassword
    ? hashPassword(adminPassword)
    : hashPassword(crypto.randomBytes(24).toString('hex'));
  const memberHash = memberPassword
    ? hashPassword(memberPassword)
    : hashPassword(crypto.randomBytes(24).toString('hex'));

  // Verified Official SVREC Chapter Roster matching Organizers & Core Team posters
  const members: StoredMember[] = [
    {
      id: 'mem-1',
      name: 'Bayatigeri Basavaraju',
      email: adminEmail,
      role: 'admin',
      title: 'Organizer',
      domain: 'Organizers',
      department: 'SVREC Campus',
      year: '4th Year',
      linkedinUrl: '',
      githubUrl: '',
      bio: 'GDG ON CAMPUS-SVREC Organizer & Media Manager at SVR Engineering College, Nandyal. Coordinates chapter communications, community outreach, and collaboration with CDC Nandyal.',
      status: 'active',
      joinedAt: '2025-08-12',
      passwordHash: adminHash,
      placeholderAdmin: !adminPassword,
      workHubAccess: true,
      meetingsAccess: true,
      roadmapAccess: true,
    },
    {
      id: 'mem-2',
      name: 'Theetla Swathi',
      email: 'swathi@svrec.ac.in',
      role: 'member',
      title: 'Organizer',
      domain: 'Organizers',
      department: 'SVREC Campus',
      year: '4th Year',
      linkedinUrl: '',
      githubUrl: '',
      bio: 'GDG ON CAMPUS-SVREC Organizer & Event Manager leading campus workshops, study jams, speaker coordination, and cross-branch student participation across SVREC, Nandyal.',
      status: 'active',
      joinedAt: '2025-08-12',
      passwordHash: memberHash,
    },
    {
      id: 'mem-3',
      name: 'Akarapu Vasanth',
      email: 'vasanth@svrec.ac.in',
      role: 'member',
      title: 'Organizer',
      domain: 'Organizers',
      department: 'SVREC Campus',
      year: '4th Year',
      linkedinUrl: '',
      githubUrl: '',
      bio: 'GDG ON CAMPUS-SVREC Organizer & Technical Manager overseeing technical tracks, Google Cloud & AI hands-on labs, and Solution Challenge mentorship for SVREC builders.',
      status: 'active',
      joinedAt: '2025-08-12',
      passwordHash: memberHash,
    },
    {
      id: 'mem-4',
      name: 'Spandhana',
      email: 'spandhana@svrec.ac.in',
      role: 'member',
      title: 'Core Member',
      domain: 'Technical',
      department: 'SVREC Campus',
      year: '3rd Year',
      linkedinUrl: '',
      githubUrl: '',
      bio: 'Core Team Member in the Technical track. Mentors students on Git, Linux workflows, Google Cloud fundamentals, and collaborative open-source development.',
      status: 'active',
      joinedAt: '2025-08-20',
      passwordHash: memberHash,
    },
    {
      id: 'mem-5',
      name: 'E. LV Prasad',
      email: 'lvprasad@svrec.ac.in',
      role: 'member',
      title: 'Core Member',
      domain: 'Technical',
      department: 'SVREC Campus',
      year: '3rd Year',
      linkedinUrl: '',
      githubUrl: '',
      bio: 'Core Team Member in the Technical track focusing on full-stack web engineering, Firebase integration, Android Compose labs, and practical student workshops.',
      status: 'active',
      joinedAt: '2025-08-20',
      passwordHash: memberHash,
    },
    {
      id: 'mem-6',
      name: 'N. Haseena',
      email: 'haseena@svrec.ac.in',
      role: 'member',
      title: 'Core Member',
      domain: 'Technical',
      department: 'SVREC Campus',
      year: '3rd Year',
      linkedinUrl: '',
      githubUrl: '',
      bio: 'Core Team Member in the Technical track facilitating AI/ML study jams, codelabs, and peer code reviews for first- and second-year SVREC developers.',
      status: 'active',
      joinedAt: '2025-08-20',
      passwordHash: memberHash,
    },
    {
      id: 'mem-7',
      name: 'M. Hidayathulla',
      email: 'hidayathulla@svrec.ac.in',
      role: 'member',
      title: 'Core Member',
      domain: 'Social Media',
      department: 'SVREC Campus',
      year: '3rd Year',
      linkedinUrl: '',
      githubUrl: '',
      bio: 'Core Team Member in Social Media & Community Outreach. Manages event announcements, campus reels, and student engagement across GDG ON CAMPUS-SVREC channels.',
      status: 'active',
      joinedAt: '2025-08-20',
      passwordHash: memberHash,
    },
    {
      id: 'mem-8',
      name: 'K. Sumathi',
      email: 'sumathi@svrec.ac.in',
      role: 'member',
      title: 'Core Member',
      domain: 'Social Media',
      department: 'SVREC Campus',
      year: '3rd Year',
      linkedinUrl: '',
      githubUrl: '',
      bio: 'Core Team Member in Social Media & Design. Crafts official GDG ON CAMPUS-SVREC event posters, slide decks, certificate templates, and campus showcase visuals.',
      status: 'active',
      joinedAt: '2025-08-20',
      passwordHash: memberHash,
    },
  ];

  const tasks: Task[] = [
    {
      id: 'task-1',
      title: 'Prepare Gemini API & Vertex AI Lab Starter Repository',
      description:
        'Create reproducible Node.js + Python starter notebooks for the SVREC Gemini & Vertex AI Campus Summit with clear setup instructions for students.',
      domain: 'Technical',
      assigneeId: 'mem-5',
      priority: 'High',
      status: 'In Review',
      progress: 90,
      deadline: '2027-01-12',
      submissionUrl: 'https://github.com/google-gemini',
      progressNote:
        'Starter lab instructions tested on SVREC lab workstations. Ready for Technical Manager sign-off.',
      reviewStatus: 'Pending Review',
      reviewFeedback: '',
      createdBy: 'Akarapu Vasanth',
      createdAt: '2026-12-01T09:00:00Z',
      updatedAt: '2026-12-06T14:20:00Z',
    },
    {
      id: 'task-2',
      title: 'Design Event Posters & Campus Standees for Q1 Workshops',
      description:
        'Produce high-resolution 16:9 auditorium banners, Instagram square posts, and print standees following GDG ON CAMPUS-SVREC brand guidelines.',
      domain: 'Social Media',
      assigneeId: 'mem-8',
      priority: 'High',
      status: 'Completed',
      progress: 100,
      deadline: '2026-12-20',
      submissionUrl: 'https://gdg.community.dev/',
      progressNote:
        'Final artwork delivered in print-ready CMYK and web formats for CDC notice boards and chapter socials.',
      reviewStatus: 'Approved',
      reviewFeedback: 'Clean visual hierarchy and accurate GDG ON CAMPUS-SVREC + CDC Nandyal co-branding.',
      createdBy: 'Bayatigeri Basavaraju',
      createdAt: '2026-11-28T08:30:00Z',
      updatedAt: '2026-12-04T16:00:00Z',
    },
    {
      id: 'task-3',
      title: 'Audit Lab Wi-Fi & Firebase Test Accounts for Compose Study Jam',
      description:
        'Verify Android Studio SDK caching and lab network firewall rules in Block B Seminar Hall before the January study jam.',
      domain: 'Technical',
      assigneeId: 'mem-4',
      priority: 'Medium',
      status: 'In Progress',
      progress: 65,
      deadline: '2027-01-22',
      submissionUrl: '',
      progressNote: 'Completed SDK check on 40 systems; remaining 20 scheduled with lab coordinators.',
      reviewStatus: 'Pending Review',
      reviewFeedback: '',
      createdBy: 'Akarapu Vasanth',
      createdAt: '2026-12-02T11:00:00Z',
      updatedAt: '2026-12-06T10:15:00Z',
    },
    {
      id: 'task-4',
      title: 'Publish Recap Reels & Speaker Highlights for Cloud Study Jam',
      description:
        'Edit short highlight reel and photo carousel showcasing SVREC student demos from the October Cloud Study Jam.',
      domain: 'Social Media',
      assigneeId: 'mem-7',
      priority: 'Medium',
      status: 'Completed',
      progress: 100,
      deadline: '2026-11-10',
      submissionUrl: 'https://gdg.community.dev/',
      progressNote: 'Published across GDG ON CAMPUS-SVREC Instagram and LinkedIn pages.',
      reviewStatus: 'Approved',
      reviewFeedback: 'Great student testimonials and clear event recap pacing.',
      createdBy: 'Bayatigeri Basavaraju',
      createdAt: '2026-10-25T10:00:00Z',
      updatedAt: '2026-11-08T12:30:00Z',
    },
    {
      id: 'task-5',
      title: 'Coordinate CDC Auditorium Booking & Check-In Desk Roster',
      description:
        'Confirm auditorium AV setup, projector calibration, and volunteer check-in shifts with CDC Nandyal and faculty advisors.',
      domain: 'Organizers',
      assigneeId: 'mem-2',
      priority: 'High',
      status: 'In Progress',
      progress: 80,
      deadline: '2027-01-10',
      submissionUrl: '',
      progressNote: 'Auditorium slot confirmed with CDC office; finalizing check-in QR scanner tablets.',
      reviewStatus: 'Pending Review',
      reviewFeedback: '',
      createdBy: 'Bayatigeri Basavaraju',
      createdAt: '2026-12-03T09:15:00Z',
      updatedAt: '2026-12-07T09:00:00Z',
    },
    {
      id: 'task-6',
      title: 'Curate Beginner Python & Prompt Engineering Codelab Sheet',
      description:
        'Draft a beginner-friendly lab worksheet so first-year students from any engineering branch can complete the Gemini lab comfortably.',
      domain: 'Technical',
      assigneeId: 'mem-6',
      priority: 'Medium',
      status: 'In Progress',
      progress: 55,
      deadline: '2027-01-11',
      submissionUrl: '',
      progressNote: 'Sections 1 and 2 drafted; adding guided troubleshooting hints.',
      reviewStatus: 'Pending Review',
      reviewFeedback: '',
      createdBy: 'Akarapu Vasanth',
      createdAt: '2026-12-04T07:45:00Z',
      updatedAt: '2026-12-07T08:00:00Z',
    },
  ];

  const meetings: MeetingSummary[] = [
    {
      id: 'mtg-1',
      title: 'GDG ON CAMPUS-SVREC Q1 2027 Flagship Events & CDC Coordination Sync',
      date: '2026-12-05',
      time: '16:00 IST',
      location: 'SVREC Innovation Lab & CDC Conference Room, Nandyal',
      attendees: [
        'Bayatigeri Basavaraju',
        'Theetla Swathi',
        'Akarapu Vasanth',
        'Spandhana',
        'E. LV Prasad',
        'N. Haseena',
        'M. Hidayathulla',
        'K. Sumathi',
      ],
      discussionPoints: [
        'Finalized agenda and hands-on lab flow for the Gemini & Vertex AI Campus Summit (16 Jan 2027).',
        'Reviewed cross-branch outreach plan with Career Development Centre (CDC) Nandyal to welcome students from all departments.',
        'Locked QR check-in pass and confirmation slip workflow to eliminate paper attendance sheets.',
      ],
      decisionsMade: [
        'Open all GDG ON CAMPUS-SVREC workshops free of charge to students across every branch at SVR Engineering College.',
        'Require verified college roll number and mobile number for auditorium seat confirmation.',
        'Publish official event posters and past event recaps in the public Photo Gallery.',
      ],
      actionItems: [
        'E. LV Prasad — Finalize Gemini starter repo by 12 Jan 2027.',
        'Theetla Swathi — Confirm auditorium AV check with CDC coordinator by 10 Jan 2027.',
        'K. Sumathi & M. Hidayathulla — Launch registration countdown campaign 10 days before summit.',
      ],
      createdBy: 'Theetla Swathi',
      updatedAt: '2026-12-05T18:10:00Z',
    },
    {
      id: 'mtg-2',
      title: 'Cloud Study Jam Retrospective & Solution Challenge Kickoff',
      date: '2026-11-18',
      time: '15:30 IST',
      location: 'SVREC Seminar Hall 2, Nandyal',
      attendees: [
        'Bayatigeri Basavaraju',
        'Theetla Swathi',
        'Akarapu Vasanth',
        'Spandhana',
        'E. LV Prasad',
        'N. Haseena',
      ],
      discussionPoints: [
        'Reviewed student feedback from the October Google Cloud Study Jam (165 participants).',
        'Identified beginner-friendly pre-session setup guides as the highest impact improvement for new attendees.',
        'Outlined team formation timeline for the February 24-Hour Solution Challenge Ideathon.',
      ],
      decisionsMade: [
        'Publish a dedicated Past Events & Recaps archive so new students can explore previous workshops.',
        'Host an open Q&A helpdesk 30 minutes before every hands-on technical workshop.',
      ],
      actionItems: [
        'Spandhana — Verify lab workstation Android SDK & Git installations.',
        'N. Haseena — Draft beginner-friendly worksheet for first-year attendees.',
      ],
      createdBy: 'Akarapu Vasanth',
      updatedAt: '2026-11-18T17:45:00Z',
    },
  ];

  const calendar: CalendarItem[] = [
    {
      id: 'cal-1',
      title: 'Core Team Pre-Summit Rehearsal & Lab Check',
      date: '2027-01-13',
      time: '15:30 IST',
      category: 'Core Meetings',
      location: 'SVR Innovation Auditorium, Nandyal',
      description: 'Full dry run of live Gemini API demos, projector audio, and QR check-in flow.',
      lead: 'Theetla Swathi',
    },
    {
      id: 'cal-2',
      title: 'Gemini & Vertex AI Campus Summit — SVREC 2027',
      date: '2027-01-16',
      time: '09:30 IST',
      category: 'Workshops/Events',
      location: 'SVR Innovation Auditorium, SVREC, Nandyal',
      description:
        'Flagship full-day applied AI summit featuring SVREC alumni keynote and hands-on Gemini API codelabs.',
      lead: 'Akarapu Vasanth',
    },
    {
      id: 'cal-3',
      title: 'Android Compose & Firebase Study Jam',
      date: '2027-01-30',
      time: '10:00 IST',
      category: 'Workshops/Events',
      location: 'SVREC Seminar Hall — Block B, Nandyal',
      description:
        'Build and deploy a live campus utility app using Jetpack Compose and Firebase Firestore.',
      lead: 'E. LV Prasad',
    },
    {
      id: 'cal-4',
      title: 'Solution Challenge Problem Statement Submission Deadline',
      date: '2027-02-08',
      time: '23:59 IST',
      category: 'Project Deadlines',
      location: 'GDG ON CAMPUS-SVREC Online Portal',
      description: 'Student teams submit their 1-page UN SDG problem brief and team roster.',
      lead: 'Spandhana',
    },
    {
      id: 'cal-5',
      title: 'SVREC Solution Challenge 24-Hour Ideathon',
      date: '2027-02-14',
      time: '09:00 IST',
      category: 'Hackathons/Milestones',
      location: 'SVREC Innovation & CDC Hall, Nandyal',
      description:
        '24-hour campus build sprint mentored by GDG ON CAMPUS-SVREC Organizers, Core Team, and alumni judges.',
      lead: 'Bayatigeri Basavaraju',
    },
  ];

  const events: StoredEvent[] = [
    // UPCOMING EVENTS
    {
      id: 'evt-1',
      title: 'Gemini & Vertex AI Campus Summit — SVREC 2027',
      tagline:
        'Build production AI assistants with Gemini API, structured grounding, and Cloud Run in one hands-on day.',
      date: '2027-01-16',
      startTime: '09:30 IST',
      endTime: '16:30 IST',
      venue: 'SVR Innovation Auditorium, SVREC, Nandyal',
      domain: 'Technical',
      speakerName: 'Raghavendra Prasad',
      speakerRole: 'Senior ML Systems Engineer, Bengaluru · SVREC Alumnus',
      description:
        'Join GDG ON CAMPUS-SVREC and CDC Nandyal for our flagship applied AI summit. Learn how to move from prompt prototypes to reliable full-stack applications with live coding labs, alumni Q&A, and student demo showcases. Open to students from all engineering branches.',
      coverImage: '/src/assets/images/event_ai_summit_1795709098132.jpg',
      capacity: 180,
      rsvpCount: 3,
      registrationClosed: false,
      schedule: [
        {
          time: '09:30 – 10:15',
          title: 'Keynote: Engineering Production AI Systems',
          speaker: 'Raghavendra Prasad',
        },
        {
          time: '10:30 – 12:30',
          title: 'Hands-On Lab: Building Grounded Apps with Gemini API',
          speaker: 'Akarapu Vasanth & E. LV Prasad',
        },
        {
          time: '14:00 – 15:30',
          title: 'Deploying Student Projects to Google Cloud Run',
          speaker: 'Spandhana & N. Haseena',
        },
        {
          time: '15:45 – 16:30',
          title: 'Live Student Demos, Certificates & Networking',
          speaker: 'Theetla Swathi & Bayatigeri Basavaraju',
        },
      ],
      rsvps: [
        {
          id: 'GDG-SVREC-1001',
          name: 'Akarapu Vasanth',
          email: 'vasanth@svrec.ac.in',
          phone: '9848011223',
          rollNumber: '22AM1A0501',
          department: 'SVREC Campus',
          memberId: 'mem-3',
          registeredAt: '2026-12-04T09:15:00Z',
          approvalStatus: 'approved',
        },
        {
          id: 'GDG-SVREC-1002',
          name: 'E. LV Prasad',
          email: 'lvprasad@svrec.ac.in',
          phone: '9848011224',
          rollNumber: '23AM1A0514',
          department: 'SVREC Campus',
          memberId: 'mem-5',
          registeredAt: '2026-12-04T11:20:00Z',
          approvalStatus: 'approved',
        },
        {
          id: 'GDG-SVREC-1003',
          name: 'Spandhana',
          email: 'spandhana@svrec.ac.in',
          phone: '9848011225',
          rollNumber: '23AM1A0528',
          department: 'SVREC Campus',
          memberId: 'mem-4',
          registeredAt: '2026-12-05T08:40:00Z',
          approvalStatus: 'approved',
        },
      ],
    },
    {
      id: 'evt-2',
      title: 'Android Compose & Firebase Study Jam',
      tagline:
        'Ship a modern real-time Android app from scratch using Jetpack Compose and Cloud Firestore.',
      date: '2027-01-30',
      startTime: '10:00 IST',
      endTime: '15:30 IST',
      venue: 'SVREC Seminar Hall — Block B, Nandyal',
      domain: 'Technical',
      speakerName: 'E. LV Prasad',
      speakerRole: 'Core Team Member — Technical Track, GDG ON CAMPUS-SVREC',
      description:
        'A guided Saturday study jam designed for beginners and intermediate builders. Bring your laptop to craft reactive Jetpack Compose layouts, connect Firebase Authentication and Firestore, and earn your digital participation certificate.',
      coverImage: '/src/assets/images/event_android_jam_1795709098132.jpg',
      capacity: 120,
      rsvpCount: 2,
      registrationClosed: false,
      schedule: [
        {
          time: '10:00 – 10:45',
          title: 'Modern Android UI with Jetpack Compose',
          speaker: 'E. LV Prasad',
        },
        {
          time: '11:00 – 13:00',
          title: 'Live Build: Real-Time Campus Noticeboard with Firestore',
          speaker: 'N. Haseena & E. LV Prasad',
        },
        {
          time: '14:00 – 15:30',
          title: 'Debugging Clinic & Study Jam Showcase',
          speaker: 'GDG ON CAMPUS-SVREC Technical Team',
        },
      ],
      rsvps: [
        {
          id: 'GDG-SVREC-2001',
          name: 'N. Haseena',
          email: 'haseena@svrec.ac.in',
          phone: '9848022331',
          rollNumber: '23AM1A0533',
          department: 'SVREC Campus',
          memberId: 'mem-6',
          registeredAt: '2026-12-05T12:00:00Z',
          approvalStatus: 'approved',
        },
        {
          id: 'GDG-SVREC-2002',
          name: 'K. Sumathi',
          email: 'sumathi@svrec.ac.in',
          phone: '9848022332',
          rollNumber: '23AM1A0541',
          department: 'SVREC Campus',
          memberId: 'mem-8',
          registeredAt: '2026-12-06T09:10:00Z',
          approvalStatus: 'approved',
        },
      ],
    },
    {
      id: 'evt-3',
      title: 'SVREC Solution Challenge 24-Hour Ideathon',
      tagline:
        'Form multidisciplinary teams to prototype impactful campus and community solutions aligned with UN SDGs.',
      date: '2027-02-14',
      startTime: '09:00 IST',
      endTime: '17:00 IST',
      venue: 'SVREC Innovation & CDC Hall, Nandyal',
      domain: 'Organizers',
      speakerName: 'Akarapu Vasanth',
      speakerRole: 'GDG ON CAMPUS-SVREC Organizer — Technical Manager',
      description:
        'Co-hosted with the Career Development Centre (CDC) Nandyal. Collaborate with peers across branches, receive 1-on-1 architecture mentorship from GDG ON CAMPUS-SVREC Organizers and Core Team, and pitch working prototypes to faculty and industry reviewers.',
      coverImage: '/src/assets/images/event_hackathon_night_1795709098217.jpg',
      capacity: 200,
      rsvpCount: 2,
      registrationClosed: false,
      schedule: [
        {
          time: '09:00 – 10:00',
          title: 'Opening Ceremony & Problem Track Reveal',
          speaker: 'Theetla Swathi & Bayatigeri Basavaraju',
        },
        {
          time: '10:00 – 14:30',
          title: 'Rapid Prototyping Sprint & Mentor Check-Ins',
          speaker: 'GDG ON CAMPUS-SVREC Core Team',
        },
        {
          time: '15:00 – 17:00',
          title: 'Prototype Pitches, Jury Feedback & Recognition',
          speaker: 'Akarapu Vasanth & CDC Faculty Panel',
        },
      ],
      rsvps: [
        {
          id: 'GDG-SVREC-3001',
          name: 'Theetla Swathi',
          email: 'swathi@svrec.ac.in',
          phone: '9848033441',
          rollNumber: '22AM1A0512',
          department: 'SVREC Campus',
          memberId: 'mem-2',
          registeredAt: '2026-12-06T10:00:00Z',
          approvalStatus: 'approved',
        },
        {
          id: 'GDG-SVREC-3002',
          name: 'M. Hidayathulla',
          email: 'hidayathulla@svrec.ac.in',
          phone: '9848033442',
          rollNumber: '23AM1A0549',
          department: 'SVREC Campus',
          memberId: 'mem-7',
          registeredAt: '2026-12-06T10:30:00Z',
          approvalStatus: 'approved',
        },
      ],
    },
    // PAST EVENTS & RECAPS ARCHIVE
    {
      id: 'evt-past-1',
      title: 'Google Cloud Study Jam — SVREC Kickoff',
      tagline:
        'Completed hands-on cloud computing sprint covering Compute Engine, Cloud Run, and IAM fundamentals.',
      date: '2026-10-18',
      startTime: '09:30 IST',
      endTime: '16:00 IST',
      venue: 'SVR Innovation Auditorium & CDC, Nandyal',
      domain: 'Technical',
      speakerName: 'Akarapu Vasanth',
      speakerRole: 'GDG ON CAMPUS-SVREC Organizer — Technical Manager',
      description:
        'Over 160 SVREC students completed hands-on Google Cloud skill labs together in a mentored one-day workshop. Students deployed containerized web apps, earned Google Cloud digital skill badges, and shared project demos with peers.',
      coverImage: '/src/assets/images/hero_svrec_campus_1795709090810.jpg',
      capacity: 180,
      rsvpCount: 165,
      registrationClosed: true,
      schedule: [
        {
          time: '09:30 – 10:30',
          title: 'Cloud Architecture Essentials for Student Builders',
          speaker: 'Akarapu Vasanth',
        },
        {
          time: '10:45 – 13:00',
          title: 'Guided Lab Sprint: Cloud Storage, IAM & Cloud Run',
          speaker: 'Spandhana & E. LV Prasad',
        },
        {
          time: '14:00 – 16:00',
          title: 'Badge Verification & Peer Demo Circle',
          speaker: 'GDG ON CAMPUS-SVREC Core Team',
        },
      ],
      rsvps: [],
    },
    {
      id: 'evt-past-2',
      title: 'Git, GitHub & Open Source Bootcamp',
      tagline:
        'Practical version control workshop helping SVREC students make their first clean pull requests.',
      date: '2026-09-20',
      startTime: '10:00 IST',
      endTime: '15:00 IST',
      venue: 'SVREC Central Computer Lab, Nandyal',
      domain: 'Technical',
      speakerName: 'Spandhana',
      speakerRole: 'Core Team Member — Technical Track, GDG ON CAMPUS-SVREC',
      description:
        'An interactive beginner-friendly bootcamp covering branching, pull requests, merge conflict resolution, and open-source collaboration standards. Attendees shipped live documentation and portfolio updates during the session.',
      coverImage: '/src/assets/images/event_android_jam_1795709098132.jpg',
      capacity: 150,
      rsvpCount: 142,
      registrationClosed: true,
      schedule: [
        {
          time: '10:00 – 11:30',
          title: 'Git Internals, Commits & Clean Branching Workflows',
          speaker: 'Spandhana',
        },
        {
          time: '11:45 – 13:30',
          title: 'Hands-On: Submitting Your First Open Source PR',
          speaker: 'N. Haseena & E. LV Prasad',
        },
        {
          time: '14:00 – 15:00',
          title: 'Portfolio Hosting with GitHub Pages',
          speaker: 'M. Hidayathulla',
        },
      ],
      rsvps: [],
    },
    {
      id: 'evt-past-3',
      title: 'GDG ON CAMPUS-SVREC Orientation & 2026–27 Launch',
      tagline:
        'Official chapter launch introducing our Organizers, Core Team, and yearly learning tracks at SVREC.',
      date: '2026-08-29',
      startTime: '10:00 IST',
      endTime: '13:00 IST',
      venue: 'SVR Engineering College Main Auditorium, Nandyal',
      domain: 'Organizers',
      speakerName: 'Theetla Swathi',
      speakerRole: 'GDG ON CAMPUS-SVREC Organizer — Event Manager',
      description:
        'Welcomed first- through final-year SVREC students across all branches to GDG ON CAMPUS-SVREC in collaboration with CDC Nandyal. Unveiled the 2026–27 Organizers and Core Team roster alongside the full-year study jam roadmap.',
      coverImage: '/assets/aistudio/gdg_organisers_5ece8766.jpeg',
      capacity: 250,
      rsvpCount: 220,
      registrationClosed: true,
      schedule: [
        {
          time: '10:00 – 10:45',
          title: 'Welcome Address & CDC Nandyal Partnership Note',
          speaker: 'Theetla Swathi & Bayatigeri Basavaraju',
        },
        {
          time: '10:45 – 11:45',
          title: 'Meet the 2026–27 Organizers & Core Team',
          speaker: 'GDG ON CAMPUS-SVREC Leadership',
        },
        {
          time: '12:00 – 13:00',
          title: '2026–27 Technical Tracks & Open Student Q&A',
          speaker: 'Akarapu Vasanth & Core Team',
        },
      ],
      rsvps: [],
    },
  ];

  const resources: ResourceItem[] = [
    {
      id: 'res-1',
      title: 'GDG ON CAMPUS-SVREC Brand Kit & Chapter Logo Pack',
      category: 'Brand Logos',
      description:
        'Official GDG ON CAMPUS-SVREC lockups, color tokens, and poster safe-area guides for internal team use.',
      url: 'https://gdg.community.dev/',
      format: 'Brand Guide',
      updatedAt: '2026-12-01',
      addedBy: 'Bayatigeri Basavaraju',
    },
    {
      id: 'res-2',
      title: 'Gemini API Workshop Starter Deck',
      category: 'Slide Decks',
      description:
        'Standardized 16:9 workshop deck template for SVREC hands-on sessions with speaker intro and QR check-in slides.',
      url: 'https://developers.google.com/community/gdg',
      format: 'Slides Template',
      updatedAt: '2026-12-04',
      addedBy: 'Akarapu Vasanth',
    },
    {
      id: 'res-3',
      title: 'Workshop Check-In & Volunteer Playbook',
      category: 'Event Templates',
      description:
        'Day-of-event operations checklist covering CDC auditorium setup, student check-in, and post-event certificate verification.',
      url: 'https://gdg.community.dev/',
      format: 'Checklist',
      updatedAt: '2026-12-05',
      addedBy: 'Theetla Swathi',
    },
  ];

  const announcements: Announcement[] = [
    {
      id: 'ann-1',
      title: 'Gemini & Vertex AI Campus Summit Registrations Open',
      message:
        'Free registration is now open for all SVR Engineering College students across every branch. Reserve your seat on the Events page to receive your instant Confirmation Slip and check-in QR pass.',
      priority: 'Important',
      pinnedBy: 'Theetla Swathi',
      createdAt: '2026-12-06T09:00:00Z',
    },
    {
      id: 'ann-2',
      title: 'GDG ON CAMPUS-SVREC × CDC Nandyal — Open to All Engineering Branches',
      message:
        'In collaboration with the Career Development Centre (CDC), SVREC Nandyal, all weekly study jams and hands-on workshops welcome beginners with zero prior coding experience.',
      priority: 'General',
      pinnedBy: 'Bayatigeri Basavaraju',
      createdAt: '2026-12-04T12:30:00Z',
    },
  ];

  const auditLogs: AuditLogEntry[] = [
    {
      id: 'log-1',
      actorName: 'Bayatigeri Basavaraju',
      actorRole: 'admin',
      action: 'Published verified 2026–27 Organizers & Core Team roster for GDG ON CAMPUS-SVREC',
      target: 'members',
      category: 'Member',
      createdAt: '2026-12-06T09:30:00Z',
    },
    {
      id: 'log-2',
      actorName: 'Bayatigeri Basavaraju',
      actorRole: 'admin',
      action: "Opened student registrations for 'Gemini & Vertex AI Campus Summit — SVREC 2027'",
      target: 'evt-1',
      category: 'Event',
      createdAt: '2026-12-05T11:00:00Z',
    },
  ];

  const mailSettings: MailAutomationSettings = {
    autoSendEventConfirmation: true,
    autoSendApprovalEmail: true,
    autoSendWelcomeEmail: true,
    organizationSignature: 'GDG ON CAMPUS-SVREC',
  };

  return {
    members,
    tasks,
    meetings,
    calendar,
    events,
    resources,
    announcements,
    auditLogs,
    loginHistory: [],
    sessions: [],
    mailSettings,
    emailLogs: [],
  };
}

class PersistentStore {
  private state: DatabaseState;
  private memberById = new Map<string, StoredMember>();
  private memberByEmail = new Map<string, StoredMember>();
  private sessionByTokenHash = new Map<string, SessionRecord>();
  private lastSessionPruneAt = 0;
  private writeTimer: ReturnType<typeof setTimeout> | null = null;
  private writeInProgress = false;
  private writePending = false;
  private dirty = false;
  private mutationVersion = 0;

  constructor() {
    this.state = this.loadOrSeed();
    this.rebuildIndexes();
  }

  public getMutationVersion(): number {
    return this.mutationVersion;
  }

  public rebuildIndexes(): void {
    this.memberById.clear();
    this.memberByEmail.clear();
    for (const member of this.state.members) {
      this.memberById.set(member.id, member);
      if (member.email) {
        this.memberByEmail.set(member.email.trim().toLowerCase(), member);
      }
    }
    this.sessionByTokenHash.clear();
    const now = Date.now();
    for (const session of this.state.sessions) {
      if (new Date(session.expiresAt).getTime() > now) {
        this.sessionByTokenHash.set(session.tokenHash, session);
      }
    }
  }

  public getMemberById(id: string): StoredMember | undefined {
    const cached = this.memberById.get(id);
    if (cached && cached.id === id) return cached;
    return this.state.members.find((m) => m.id === id);
  }

  public getMemberByEmail(email: string): StoredMember | undefined {
    const normalized = email.trim().toLowerCase();
    const cached = this.memberByEmail.get(normalized);
    if (cached && cached.email?.trim().toLowerCase() === normalized) return cached;
    return this.state.members.find((m) => m.email?.trim().toLowerCase() === normalized);
  }

  public getTaskStatsByMember(): Map<string, { assigned: number; completed: number }> {
    const stats = new Map<string, { assigned: number; completed: number }>();
    for (const task of this.state.tasks) {
      if (!task.assigneeId) continue;
      const prev = stats.get(task.assigneeId) ?? { assigned: 0, completed: 0 };
      prev.assigned += 1;
      if (task.status === 'Completed') {
        prev.completed += 1;
      }
      stats.set(task.assigneeId, prev);
    }
    return stats;
  }

  private loadOrSeed(): DatabaseState {
    if (fs.existsSync(DB_FILE)) {
      try {
        const raw = fs.readFileSync(DB_FILE, 'utf8');
        const parsed = JSON.parse(raw) as DatabaseState;
        if (parsed && Array.isArray(parsed.members) && Array.isArray(parsed.tasks)) {
          let migrated = false;
          if (!Array.isArray(parsed.loginHistory)) {
            parsed.loginHistory = [];
            migrated = true;
          }
          if (!parsed.mailSettings || typeof parsed.mailSettings !== 'object') {
            parsed.mailSettings = {
              autoSendEventConfirmation: true,
              autoSendApprovalEmail: true,
              autoSendWelcomeEmail: true,
              organizationSignature: 'GDG ON CAMPUS-SVREC',
            };
            migrated = true;
          }
          if (!Array.isArray(parsed.emailLogs)) {
            parsed.emailLogs = [];
            migrated = true;
          }
          if (parsed.freshStart) {
            if (!Array.isArray(parsed.events)) parsed.events = [];
            if (!Array.isArray(parsed.meetings)) parsed.meetings = [];
            if (!Array.isArray(parsed.calendar)) parsed.calendar = [];
            if (!Array.isArray(parsed.resources)) parsed.resources = [];
            if (!Array.isArray(parsed.gallery)) parsed.gallery = [...DEFAULT_GALLERY_ITEMS];
            if (!Array.isArray(parsed.announcements)) parsed.announcements = [];
            if (!Array.isArray(parsed.auditLogs)) parsed.auditLogs = [];
            if (!Array.isArray(parsed.sessions)) parsed.sessions = [];
            if (migrated) {
              this.saveState(parsed);
            }
            return parsed;
          }
          const freshSeed = createSeedData();

          // Migration 1: Replace legacy dummy seed profiles with verified SVREC roster while keeping real user accounts
          const hasLegacyDummyMembers = parsed.members.some((m) =>
            LEGACY_DUMMY_NAMES.has(m.name)
          );
          if (hasLegacyDummyMembers) {
            const customUsers = parsed.members.filter(
              (m) => !LEGACY_DUMMY_NAMES.has(m.name) && !m.id.startsWith('mem-')
            );
            const hasRealAdmin = customUsers.some(
              (u) => u.role === 'admin' && u.status === 'active'
            );
            const verifiedSeedMembers = freshSeed.members.map((m) =>
              hasRealAdmin && m.role === 'admin'
                ? { ...m, role: 'member' as const, placeholderAdmin: false }
                : m
            );
            parsed.members = [...verifiedSeedMembers, ...customUsers];
            parsed.tasks = freshSeed.tasks;
            parsed.meetings = freshSeed.meetings;
            parsed.calendar = freshSeed.calendar;
            parsed.resources = freshSeed.resources;
            parsed.announcements = freshSeed.announcements;
            migrated = true;
          }

          // Migration 2: Clean up any CSE labels, dead placeholder GitHub/LinkedIn links, or inconsistent name casing
          for (const m of parsed.members) {
            const normalizedName = toCleanTitleCase(m.name);
            if (normalizedName !== m.name) {
              m.name = normalizedName;
              migrated = true;
            }
            if (typeof m.department === 'string' && m.department.toUpperCase().includes('CSE')) {
              m.department = 'SVREC Campus';
              migrated = true;
            }
            if (
              typeof m.githubUrl === 'string' &&
              m.githubUrl.includes('saikiran-svrec')
            ) {
              m.githubUrl = '';
              migrated = true;
            }
            if (typeof m.email === 'string' && m.email.toLowerCase().endsWith('@gdg-svrec.campus')) {
              m.email = m.email.toLowerCase().replace(/@gdg-svrec\.campus$/i, '@svrec.ac.in');
              migrated = true;
            }
            if (
              typeof m.linkedinUrl === 'string' &&
              m.linkedinUrl.includes('gdg-svrec')
            ) {
              m.linkedinUrl = '';
              migrated = true;
            }
          }

          // Migration 3: Fix Event 1 speaker formatting, Event 2 dummy speaker/schedule, legacy dummy RSVPs, and add Past Events archive if missing
          for (const evt of parsed.events) {
            const matchingFresh = freshSeed.events.find((fe) => fe.id === evt.id);
            if (evt.id === 'evt-1' && evt.speakerRole.includes('(SVREC Alumnus)')) {
              evt.speakerRole = 'Senior ML Systems Engineer, Bengaluru · SVREC Alumnus';
              migrated = true;
            }
            if (evt.speakerName === 'Harshitha Devi') {
              evt.speakerName = 'E. LV Prasad';
              evt.speakerRole = 'Core Team Member — Technical Track, GDG ON CAMPUS-SVREC';
              migrated = true;
            }
            if (
              matchingFresh &&
              Array.isArray(evt.schedule) &&
              evt.schedule.some((slot) =>
                Array.from(LEGACY_DUMMY_NAMES).some((dummy) => slot.speaker.includes(dummy))
              )
            ) {
              evt.schedule = matchingFresh.schedule;
              migrated = true;
            }
            const hasLegacyRsvp = evt.rsvps.some(
              (r) =>
                LEGACY_DUMMY_NAMES.has(r.name) ||
                r.email.endsWith('@gdgsvrec.org') ||
                r.email.includes('23cse@svrec.ac.in')
            );
            if (hasLegacyRsvp) {
              const realRsvps = evt.rsvps.filter(
                (r) =>
                  !LEGACY_DUMMY_NAMES.has(r.name) &&
                  !r.email.endsWith('@gdgsvrec.org') &&
                  !r.email.includes('23cse@svrec.ac.in')
              );
              const freshRsvps = matchingFresh ? matchingFresh.rsvps : [];
              evt.rsvps = [...freshRsvps, ...realRsvps];
              evt.rsvpCount = evt.rsvps.length;
              migrated = true;
            }
            for (const r of evt.rsvps) {
              if (typeof r.email === 'string' && r.email.toLowerCase().endsWith('@gdg-svrec.campus')) {
                r.email = r.email.toLowerCase().replace(/@gdg-svrec\.campus$/i, '@svrec.ac.in');
                migrated = true;
              }
              if (typeof r.department === 'string' && r.department.toUpperCase().includes('CSE')) {
                r.department = 'SVREC Campus';
                migrated = true;
              }
            }
          }
          for (const pastEvt of freshSeed.events.filter((e) => e.id.startsWith('evt-past-'))) {
            if (!parsed.events.some((e) => e.id === pastEvt.id)) {
              parsed.events.push(pastEvt);
              migrated = true;
            }
          }

          // Migration 4: Remove unclickable "Resource Vault" reference in pinned announcements
          for (const ann of parsed.announcements) {
            if (ann.message.includes('Resource Vault')) {
              ann.title = freshSeed.announcements[0].title;
              ann.message = freshSeed.announcements[0].message;
              ann.pinnedBy = freshSeed.announcements[0].pinnedBy;
              migrated = true;
            }
          }

          // Migration 5: Ensure single-admin integrity & sync configured ADMIN_PASSWORD/ADMIN_EMAIL secret
          const envAdminPassword = process.env.ADMIN_PASSWORD?.trim() || '';
          const envAdminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase() || '';
          const nonSeedAdmin = parsed.members.find(
            (m) => m.role === 'admin' && m.status === 'active' && m.id !== 'mem-1'
          );
          const seedAdmin = parsed.members.find((m) => m.id === 'mem-1');
          if (envAdminPassword) {
            if (seedAdmin && seedAdmin.role === 'admin' && !nonSeedAdmin) {
              if (!seedAdmin.passwordCustomized) {
                seedAdmin.passwordHash = hashPassword(envAdminPassword);
                migrated = true;
              }
              if (
                envAdminEmail &&
                /^[a-z0-9._%+-]+@svrec\.ac\.in$/i.test(envAdminEmail) &&
                seedAdmin.email !== envAdminEmail &&
                !parsed.members.some(
                  (m) => m.id !== seedAdmin.id && (m.email ?? '').toLowerCase() === envAdminEmail
                )
              ) {
                seedAdmin.email = envAdminEmail;
                migrated = true;
              }
              if (seedAdmin.placeholderAdmin !== false) {
                seedAdmin.placeholderAdmin = false;
                migrated = true;
              }
            }
          } else {
            if (seedAdmin && seedAdmin.role === 'admin' && !nonSeedAdmin) {
              if (seedAdmin.placeholderAdmin !== true) {
                seedAdmin.placeholderAdmin = true;
                migrated = true;
              }
            } else if (seedAdmin && nonSeedAdmin && seedAdmin.role === 'admin') {
              seedAdmin.role = 'member';
              seedAdmin.placeholderAdmin = false;
              migrated = true;
            }
          }

          // Migration 6: Normalize workHubAccess, meetingsAccess, roadmapAccess
          // (Admins always enabled; Community Members always disabled; Organizers/Core/Associate Admin-controlled)
          for (const m of parsed.members) {
            if (m.role === 'admin') {
              if (m.workHubAccess !== true) {
                m.workHubAccess = true;
                migrated = true;
              }
              if (m.meetingsAccess !== true) {
                m.meetingsAccess = true;
                migrated = true;
              }
              if (m.roadmapAccess !== true) {
                m.roadmapAccess = true;
                migrated = true;
              }
            } else if (m.title === 'Community Member') {
              if (m.workHubAccess !== false) {
                m.workHubAccess = false;
                migrated = true;
              }
              if (m.meetingsAccess !== false) {
                m.meetingsAccess = false;
                migrated = true;
              }
              if (m.roadmapAccess !== false) {
                m.roadmapAccess = false;
                migrated = true;
              }
            } else {
              if (typeof m.workHubAccess !== 'boolean') {
                m.workHubAccess = false;
                migrated = true;
              }
              if (typeof m.meetingsAccess !== 'boolean') {
                m.meetingsAccess = false;
                migrated = true;
              }
              if (typeof m.roadmapAccess !== 'boolean') {
                m.roadmapAccess = false;
                migrated = true;
              }
            }
          }

          // Migration 7: Standardize chapter branding across persisted records to GDG ON CAMPUS-SVREC
          const rebrandText = (value: string): string =>
            value
              .replace(/GDGonCAMPUS-SVREC/gi, 'GDG ON CAMPUS-SVREC')
              .replace(/Google Developer Groups on Campus\s*(?:—|-)?\s*SVR Engineering College,\s*Nandyal/gi, 'GDG ON CAMPUS-SVREC')
              .replace(/Google Developer Groups on Campus\s+SVREC/gi, 'GDG ON CAMPUS-SVREC')
              .replace(/GDG on Campus\s*(?:—|-)\s*SVR Engineering College,\s*Nandyal/gi, 'GDG ON CAMPUS-SVREC')
              .replace(/GDG on Campus\s*(?:—|-)\s*SVREC,\s*Nandyal/gi, 'GDG ON CAMPUS-SVREC')
              .replace(/GDG on Campus\s+SVREC/gi, 'GDG ON CAMPUS-SVREC')
              .replace(/GDG ON CAMPUS(?!-SVREC)/gi, 'GDG ON CAMPUS-SVREC')
              .replace(/GDG SVREC/gi, 'GDG ON CAMPUS-SVREC')
              .replace(/\bGDGoC\b/g, 'GDG ON CAMPUS-SVREC');

          if (parsed.mailSettings?.organizationSignature) {
            const nextSig = rebrandText(parsed.mailSettings.organizationSignature);
            if (nextSig !== parsed.mailSettings.organizationSignature) {
              parsed.mailSettings.organizationSignature = nextSig;
              migrated = true;
            }
          }
          for (const m of parsed.members) {
            if (typeof m.bio === 'string') {
              const nextBio = rebrandText(m.bio);
              if (nextBio !== m.bio) {
                m.bio = nextBio;
                migrated = true;
              }
            }
          }
          for (const t of parsed.tasks) {
            for (const field of ['title', 'description', 'progressNote', 'reviewFeedback'] as const) {
              if (typeof t[field] === 'string') {
                const nextVal = rebrandText(t[field]);
                if (nextVal !== t[field]) {
                  t[field] = nextVal;
                  migrated = true;
                }
              }
            }
          }
          for (const mtg of parsed.meetings) {
            if (typeof mtg.title === 'string') {
              const nextTitle = rebrandText(mtg.title);
              if (nextTitle !== mtg.title) {
                mtg.title = nextTitle;
                migrated = true;
              }
            }
            if (Array.isArray(mtg.decisionsMade)) {
              mtg.decisionsMade = mtg.decisionsMade.map((d) => {
                const next = rebrandText(d);
                if (next !== d) migrated = true;
                return next;
              });
            }
          }
          for (const cal of parsed.calendar) {
            for (const field of ['title', 'location', 'description'] as const) {
              if (typeof cal[field] === 'string') {
                const nextVal = rebrandText(cal[field]);
                if (nextVal !== cal[field]) {
                  cal[field] = nextVal;
                  migrated = true;
                }
              }
            }
          }
          for (const evt of parsed.events) {
            for (const field of ['title', 'tagline', 'speakerRole', 'description'] as const) {
              if (typeof evt[field] === 'string') {
                const nextVal = rebrandText(evt[field]);
                if (nextVal !== evt[field]) {
                  evt[field] = nextVal;
                  migrated = true;
                }
              }
            }
            if (Array.isArray(evt.schedule)) {
              for (const slot of evt.schedule) {
                if (typeof slot.speaker === 'string') {
                  const nextSpeaker = rebrandText(slot.speaker);
                  if (nextSpeaker !== slot.speaker) {
                    slot.speaker = nextSpeaker;
                    migrated = true;
                  }
                }
              }
            }
          }
          for (const ann of parsed.announcements) {
            for (const field of ['title', 'message'] as const) {
              if (typeof ann[field] === 'string') {
                const nextVal = rebrandText(ann[field]);
                if (nextVal !== ann[field]) {
                  ann[field] = nextVal;
                  migrated = true;
                }
              }
            }
          }
          for (const resItem of parsed.resources) {
            for (const field of ['title', 'description'] as const) {
              if (typeof resItem[field] === 'string') {
                const nextVal = rebrandText(resItem[field]);
                if (nextVal !== resItem[field]) {
                  resItem[field] = nextVal;
                  migrated = true;
                }
              }
            }
          }

          if (migrated) {
            this.saveState(parsed);
          }
          return parsed;
        }
      } catch {
        // Fall through to re-seed cleanly if file is corrupted
      }
    }
    const seeded = createSeedData();
    this.saveState(seeded);
    return seeded;
  }

  private saveStateSync(state: DatabaseState): void {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpPath = `${DB_FILE}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(state), 'utf8');
    fs.renameSync(tmpPath, DB_FILE);
  }

  private saveState(state: DatabaseState): void {
    this.saveStateSync(state);
  }

  private scheduleAsyncWrite(): void {
    this.dirty = true;
    this.writePending = true;
    if (this.writeTimer) return;
    this.writeTimer = setTimeout(() => {
      this.writeTimer = null;
      void this.flushAsyncLoop();
    }, 150);
    if (typeof this.writeTimer.unref === 'function') {
      this.writeTimer.unref();
    }
  }

  private async flushAsyncLoop(): Promise<void> {
    if (this.writeInProgress) return;
    this.writeInProgress = true;
    try {
      while (this.writePending) {
        this.writePending = false;
        if (!fs.existsSync(DATA_DIR)) {
          await fs.promises.mkdir(DATA_DIR, { recursive: true });
        }
        const serialized = JSON.stringify(this.state);
        const tmpPath = `${DB_FILE}.${process.pid}.${Date.now()}.tmp`;
        await fs.promises.writeFile(tmpPath, serialized, 'utf8');
        try {
          await fs.promises.rename(tmpPath, DB_FILE);
        } catch {
          // Windows transient EPERM/EBUSY fallback
          await new Promise((r) => setTimeout(r, 30));
          try {
            await fs.promises.rename(tmpPath, DB_FILE);
          } catch {
            await fs.promises.writeFile(DB_FILE, serialized, 'utf8');
            await fs.promises.unlink(tmpPath).catch(() => undefined);
          }
        }
        this.dirty = false;
      }
    } catch (err) {
      console.error('[store] Async persist error:', err);
    } finally {
      this.writeInProgress = false;
      if (this.writePending) {
        void this.flushAsyncLoop();
      }
    }
  }

  public flushSync(): void {
    if (this.writeTimer) {
      clearTimeout(this.writeTimer);
      this.writeTimer = null;
    }
    if (this.dirty || this.writePending) {
      this.writePending = false;
      this.dirty = false;
      this.saveStateSync(this.state);
    }
  }

  public getState(): DatabaseState {
    return this.state;
  }

  public commit(): void {
    this.mutationVersion += 1;
    this.rebuildIndexes();
    this.scheduleAsyncWrite();
  }

  public logAudit(entry: {
    actorName: string;
    actorRole: Role;
    action: string;
    target: string;
    category: AuditLogEntry['category'];
  }): void {
    this.state.auditLogs.unshift({
      id: `log-${crypto.randomUUID().slice(0, 8)}`,
      actorName: entry.actorName,
      actorRole: entry.actorRole,
      action: entry.action,
      target: entry.target,
      category: entry.category,
      createdAt: new Date().toISOString(),
    });
    if (this.state.auditLogs.length > 200) {
      this.state.auditLogs = this.state.auditLogs.slice(0, 200);
    }
  }

  public createSession(memberId: string): string {
    const rawToken = crypto.randomBytes(32).toString('hex');
    const signedToken = signSessionToken(rawToken);
    const now = Date.now();
    const record: SessionRecord = {
      tokenHash: hashToken(rawToken),
      memberId,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + 7 * 24 * 60 * 60 * 1000).toISOString(),
    };
    this.state.sessions.push(record);
    this.sessionByTokenHash.set(record.tokenHash, record);

    // Prune expired sessions periodically instead of scanning on every login
    if (now - this.lastSessionPruneAt > 60_000 || this.state.sessions.length > 10_000) {
      this.lastSessionPruneAt = now;
      this.state.sessions = this.state.sessions.filter(
        (s) => new Date(s.expiresAt).getTime() > now
      );
      if (this.state.sessions.length > 10_000) {
        this.state.sessions = this.state.sessions.slice(-10_000);
      }
    }
    this.commit();
    return signedToken;
  }

  public resolveSession(signedToken: string): StoredMember | null {
    const rawToken = verifySignedToken(signedToken);
    if (!rawToken) return null;
    const tokenHash = hashToken(rawToken);
    const now = Date.now();
    const record = this.sessionByTokenHash.get(tokenHash);
    if (!record || new Date(record.expiresAt).getTime() <= now) {
      if (record) {
        this.sessionByTokenHash.delete(tokenHash);
      }
      return null;
    }
    const member = this.getMemberById(record.memberId);
    return member && member.status === 'active' ? member : null;
  }

  public logLoginEvent(entry: {
    email: string;
    memberName: string;
    eventType: AdminLoginRecord['eventType'];
    detail: string;
  }): void {
    if (!Array.isArray(this.state.loginHistory)) {
      this.state.loginHistory = [];
    }
    this.state.loginHistory.unshift({
      id: `login-${crypto.randomUUID().slice(0, 8)}`,
      email: entry.email,
      memberName: entry.memberName,
      eventType: entry.eventType,
      detail: entry.detail,
      createdAt: new Date().toISOString(),
    });
    if (this.state.loginHistory.length > 150) {
      this.state.loginHistory = this.state.loginHistory.slice(0, 150);
    }
  }

  public revokeAllSessionsForMember(memberId: string): number {
    const before = this.state.sessions.length;
    this.state.sessions = this.state.sessions.filter((s) => s.memberId !== memberId);
    const removed = before - this.state.sessions.length;
    this.commit();
    return removed;
  }

  public recordEmailLog(entry: Omit<EmailLogEntry, 'id' | 'createdAt'>): EmailLogEntry {
    if (!Array.isArray(this.state.emailLogs)) {
      this.state.emailLogs = [];
    }
    const created: EmailLogEntry = {
      id: `mail-${crypto.randomUUID().slice(0, 8)}`,
      ...entry,
      createdAt: new Date().toISOString(),
    };
    this.state.emailLogs.unshift(created);
    if (this.state.emailLogs.length > 400) {
      this.state.emailLogs = this.state.emailLogs.slice(0, 400);
    }
    return created;
  }

  public revokeSession(signedToken: string): void {
    const rawToken = verifySignedToken(signedToken);
    if (!rawToken) return;
    const tokenHash = hashToken(rawToken);
    this.state.sessions = this.state.sessions.filter((s) => s.tokenHash !== tokenHash);
    this.commit();
  }

  public resetDatabaseFresh(keepAdminId?: string): DatabaseState {
    const preservedAdmins = this.state.members.filter(
      (m) => (keepAdminId && m.id === keepAdminId) || m.role === 'admin'
    );
    const activeSessions = this.state.sessions.filter((s) =>
      preservedAdmins.some((a) => a.id === s.memberId)
    );
    this.state = {
      freshStart: true,
      members: preservedAdmins,
      tasks: [],
      meetings: [],
      calendar: [],
      events: [],
      resources: [],
      announcements: [],
      auditLogs: [],
      loginHistory: [],
      sessions: activeSessions,
      mailSettings: this.state.mailSettings || {
        autoSendEventConfirmation: true,
        autoSendApprovalEmail: true,
        autoSendWelcomeEmail: true,
        organizationSignature: 'GDG ON CAMPUS-SVREC',
      },
      emailLogs: [],
    };
    this.commit();
    return this.state;
  }

  public exportDatabaseData() {
    return {
      exportedAt: new Date().toISOString(),
      members: this.state.members.map(({ passwordHash: _pw, ...rest }) => rest),
      events: this.state.events,
      calendar: this.state.calendar,
      tasks: this.state.tasks,
      meetings: this.state.meetings,
      resources: this.state.resources,
      gallery: Array.isArray(this.state.gallery) ? this.state.gallery : DEFAULT_GALLERY_ITEMS,
      announcements: this.state.announcements,
      mailSettings: this.state.mailSettings,
    };
  }

  public importDatabaseData(
    payload: Record<string, unknown>,
    mode: 'merge' | 'replace',
    currentAdminId: string
  ): Record<string, number> {
    const counts: Record<string, number> = {
      members: 0,
      events: 0,
      calendar: 0,
      tasks: 0,
      meetings: 0,
      resources: 0,
      announcements: 0,
    };

    const mergeById = <T extends { id: string }>(existing: T[], incoming: unknown[]): T[] => {
      const valid = incoming.filter(
        (item): item is T => Boolean(item && typeof item === 'object' && typeof (item as { id?: unknown }).id === 'string')
      );
      if (mode === 'replace') return valid;
      const map = new Map(existing.map((item) => [item.id, item]));
      for (const item of valid) {
        map.set(item.id, item);
      }
      return Array.from(map.values());
    };

    if (Array.isArray(payload.events)) {
      const normalized = payload.events
        .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === 'object'))
        .map((e) => ({
          ...e,
          id: typeof e.id === 'string' && e.id ? e.id : `evt-${crypto.randomUUID().slice(0, 8)}`,
          rsvps: Array.isArray(e.rsvps) ? e.rsvps : [],
          rsvpCount: typeof e.rsvpCount === 'number' ? e.rsvpCount : Array.isArray(e.rsvps) ? e.rsvps.length : 0,
        })) as StoredEvent[];
      this.state.events = mergeById(this.state.events, normalized);
      counts.events = normalized.length;
    }

    if (Array.isArray(payload.calendar)) {
      const normalized = payload.calendar
        .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
        .map((c) => ({
          ...c,
          id: typeof c.id === 'string' && c.id ? c.id : `cal-${crypto.randomUUID().slice(0, 8)}`,
        })) as CalendarItem[];
      this.state.calendar = mergeById(this.state.calendar, normalized);
      counts.calendar = normalized.length;
    }

    if (Array.isArray(payload.tasks)) {
      const normalized = payload.tasks
        .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
        .map((t) => ({
          ...t,
          id: typeof t.id === 'string' && t.id ? t.id : `task-${crypto.randomUUID().slice(0, 8)}`,
        })) as Task[];
      this.state.tasks = mergeById(this.state.tasks, normalized);
      counts.tasks = normalized.length;
    }

    if (Array.isArray(payload.meetings)) {
      const normalized = payload.meetings
        .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object'))
        .map((m) => ({
          ...m,
          id: typeof m.id === 'string' && m.id ? m.id : `mtg-${crypto.randomUUID().slice(0, 8)}`,
        })) as MeetingSummary[];
      this.state.meetings = mergeById(this.state.meetings, normalized);
      counts.meetings = normalized.length;
    }

    if (Array.isArray(payload.resources)) {
      const normalized = payload.resources
        .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
        .map((r) => ({
          ...r,
          id: typeof r.id === 'string' && r.id ? r.id : `res-${crypto.randomUUID().slice(0, 8)}`,
        })) as ResourceItem[];
      this.state.resources = mergeById(this.state.resources, normalized);
      counts.resources = normalized.length;
    }

    if (Array.isArray(payload.announcements)) {
      const normalized = payload.announcements
        .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object'))
        .map((a) => ({
          ...a,
          id: typeof a.id === 'string' && a.id ? a.id : `ann-${crypto.randomUUID().slice(0, 8)}`,
        })) as Announcement[];
      this.state.announcements = mergeById(this.state.announcements, normalized);
      counts.announcements = normalized.length;
    }

    if (Array.isArray(payload.members)) {
      const defaultHash = hashPassword(crypto.randomBytes(12).toString('hex'));
      const incomingMembers = payload.members
        .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object' && typeof m.email === 'string'))
        .map((m) => {
          const existing = this.state.members.find(
            (em) => em.id === m.id || (em.email && em.email.toLowerCase() === String(m.email).toLowerCase())
          );
          const id = existing?.id || (typeof m.id === 'string' && m.id ? m.id : `mem-${crypto.randomUUID().slice(0, 8)}`);
          return {
            ...(existing || {}),
            ...m,
            id,
            passwordHash: existing?.passwordHash || defaultHash,
            status: (m.status as StoredMember['status']) || existing?.status || 'active',
          } as StoredMember;
        });

      if (mode === 'replace') {
        const currentAdmin = this.state.members.find((m) => m.id === currentAdminId);
        const map = new Map(incomingMembers.map((m) => [m.id, m]));
        if (currentAdmin && !map.has(currentAdmin.id)) {
          map.set(currentAdmin.id, currentAdmin);
        }
        this.state.members = Array.from(map.values());
      } else {
        const map = new Map(this.state.members.map((m) => [m.id, m]));
        for (const m of incomingMembers) {
          map.set(m.id, m);
        }
        this.state.members = Array.from(map.values());
      }
      counts.members = incomingMembers.length;
    }

    this.state.freshStart = true;
    this.commit();
    return counts;
  }
}

export const store = new PersistentStore();
