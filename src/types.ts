export type Role = 'admin' | 'member' | 'guest';

export type Domain =
  | 'Organizers'
  | 'Technical'
  | 'Social Media';

export type MemberTitle =
  | 'Organizer'
  | 'Core Member'
  | 'Associate Team'
  | 'Community Member';

export type MemberStatus = 'active' | 'pending';

export type TaskStatus = 'Pending' | 'In Progress' | 'In Review' | 'Completed';

export type TaskPriority = 'High' | 'Medium' | 'Low';

export type ReviewStatus = 'Pending Review' | 'Approved' | 'Needs Revision';

export type CalendarCategory =
  | 'Workshops/Events'
  | 'Core Meetings'
  | 'Project Deadlines'
  | 'Hackathons/Milestones';

export type ResourceCategory =
  | 'Brand Logos'
  | 'Slide Decks'
  | 'GitHub Repos'
  | 'Event Templates';

export type ModuleId =
  | 'dashboard'
  | 'members'
  | 'tasks'
  | 'meetings'
  | 'calendar'
  | 'events'
  | 'gallery'
  | 'admin';

export interface Member {
  id: string;
  name: string;
  email?: string;
  role: 'admin' | 'member';
  title: MemberTitle;
  domain: Domain;
  department: string;
  year: string;
  linkedinUrl: string;
  githubUrl: string;
  bio: string;
  status: MemberStatus;
  joinedAt: string;
  workHubAccess?: boolean;
  meetingsAccess?: boolean;
  tasksAssigned?: number;
  tasksCompleted?: number;
  completionRate?: number;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'member';
  title: MemberTitle;
  domain: Domain;
  department: string;
  year: string;
  workHubAccess?: boolean;
  meetingsAccess?: boolean;
}

export interface WorkPermissionMember {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'member';
  title: 'Organizer' | 'Core Member' | 'Associate Team';
  domain: Domain;
  workHubAccess: boolean;
  meetingsAccess: boolean;
  tasksAssigned: number;
  tasksCompleted: number;
  avgProgress: number;
}

export interface Task {
  id: string;
  title: string;
  description: string;
  domain: Domain;
  assigneeId: string;
  assigneeName?: string;
  assigneeEmail?: string;
  assigneeTitle?: MemberTitle;
  assigneeDomain?: Domain;
  priority: TaskPriority;
  status: TaskStatus;
  progress: number;
  deadline: string;
  submissionUrl: string;
  progressNote: string;
  reviewStatus: ReviewStatus;
  reviewFeedback: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface MeetingSummary {
  id: string;
  title: string;
  date: string;
  time: string;
  location: string;
  attendees: string[];
  discussionPoints: string[];
  decisionsMade: string[];
  actionItems: string[];
  createdBy: string;
  updatedAt: string;
}

export interface CalendarItem {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  time: string;
  category: CalendarCategory;
  location: string;
  description: string;
  lead: string;
}

export interface EventScheduleSlot {
  time: string;
  title: string;
  speaker: string;
}

export interface CampusEvent {
  id: string;
  title: string;
  tagline: string;
  date: string; // YYYY-MM-DD
  startTime: string;
  endTime: string;
  venue: string;
  domain: Domain;
  speakerName: string;
  speakerRole: string;
  description: string;
  coverImage: string;
  capacity: number;
  rsvpCount: number;
  hasRsvped?: boolean;
  registrationClosed?: boolean;
  isPast?: boolean;
  schedule: EventScheduleSlot[];
}

export type MailCategory =
  | 'registration_confirmation'
  | 'rsvp_status'
  | 'welcome'
  | 'information'
  | 'certificate';

export type MailDeliveryChannel = 'smtp' | 'gmail' | 'queued';

export type MailDeliveryStatus = 'sent' | 'queued' | 'failed';

export interface RsvpEmailNotification {
  status: MailDeliveryStatus;
  channel: MailDeliveryChannel;
  logId?: string;
  message: string;
}

export interface EmailLogEntry {
  id: string;
  category: MailCategory;
  recipientName: string;
  recipientEmail: string;
  subject: string;
  bodyText: string;
  bodyHtml?: string;
  eventId?: string;
  eventTitle?: string;
  certificateId?: string;
  status: MailDeliveryStatus;
  channel: MailDeliveryChannel;
  error?: string;
  triggeredBy: string;
  createdAt: string;
  sentAt?: string;
}

export interface MailAutomationSettings {
  autoSendEventConfirmation: boolean;
  autoSendApprovalEmail: boolean;
  autoSendWelcomeEmail: boolean;
  organizationSignature: string;
}

export interface PreparedMailItem {
  recipientName: string;
  recipientEmail: string;
  subject: string;
  bodyText: string;
  bodyHtml: string;
  category: MailCategory;
  eventId?: string;
  eventTitle?: string;
  certificateId?: string;
  existingLogId?: string;
}

export interface EventRsvpReceipt {
  registrationId: string;
  eventId: string;
  eventTitle: string;
  eventDate: string;
  eventTime: string;
  eventVenue: string;
  attendeeName: string;
  attendeeEmail: string;
  phone: string;
  rollNumber: string;
  department: string;
  registeredAt: string;
  emailNotification?: RsvpEmailNotification;
}

export interface ResourceItem {
  id: string;
  title: string;
  category: ResourceCategory;
  description: string;
  url: string;
  format: string;
  updatedAt: string;
  addedBy: string;
}

export interface Announcement {
  id: string;
  title: string;
  message: string;
  priority: 'Important' | 'General';
  pinnedBy: string;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorName: string;
  actorRole: Role;
  action: string;
  target: string;
  category: 'Task' | 'Member' | 'Meeting' | 'Calendar' | 'Event' | 'Vault' | 'Mail' | 'System';
  createdAt: string;
}

export interface OverviewResponse {
  stats: {
    totalMembers: number;
    activeTasks: number;
    completionRate: number;
    upcomingMeetings: number;
    upcomingEvents: number;
    pendingApprovals: number;
  };
  nextEvent: CampusEvent | null;
  announcements: Announcement[];
  upcomingCalendar: CalendarItem[];
  recentMeetings: MeetingSummary[];
}

export interface DomainAnalyticsRow {
  domain: Domain;
  membersCount: number;
  totalTasks: number;
  completedTasks: number;
  inProgressTasks: number;
  completionRate: number;
}

export interface AdminAnalytics {
  byDomain: DomainAnalyticsRow[];
  statusBreakdown: Record<TaskStatus, number>;
  reviewBreakdown: Record<ReviewStatus, number>;
  totalRsvps: number;
  pendingMembersCount: number;
}

export interface AdminRegisteredAccount {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'member';
  title: MemberTitle;
  domain: Domain;
  department: string;
  year: string;
  linkedinUrl: string;
  githubUrl: string;
  bio: string;
  status: MemberStatus;
  joinedAt: string;
  lastLoginAt?: string;
  loginCount: number;
  activeSessions: number;
  tasksSubmitted: number;
  eventsRegistered: number;
}

export type EventRsvpApprovalStatus = 'pending' | 'approved' | 'declined';

export interface AdminEventRegistration {
  id: string;
  eventId: string;
  eventTitle: string;
  eventDate: string;
  eventVenue: string;
  eventDomain: Domain;
  attendeeName: string;
  attendeeEmail: string;
  phone: string;
  rollNumber: string;
  department: string;
  isMember: boolean;
  registeredAt: string;
  approvalStatus: EventRsvpApprovalStatus;
}

export interface AdminEventSummary {
  id: string;
  title: string;
  tagline: string;
  date: string;
  startTime: string;
  endTime: string;
  venue: string;
  domain: Domain;
  speakerName: string;
  speakerRole: string;
  description: string;
  rsvpCount: number;
  capacity: number;
  registrationClosed: boolean;
  isPast: boolean;
}

export interface AdminLoginRecord {
  id: string;
  email: string;
  memberName: string;
  eventType: 'login_success' | 'login_failed' | 'registered' | 'password_reset' | 'sessions_revoked';
  detail: string;
  createdAt: string;
}

export interface AdminWorkSubmission {
  id: string;
  title: string;
  description: string;
  domain: Domain;
  assigneeId: string;
  assigneeName: string;
  assigneeEmail: string;
  assigneeTitle: MemberTitle;
  priority: TaskPriority;
  status: TaskStatus;
  progress: number;
  deadline: string;
  submissionUrl: string;
  progressNote: string;
  reviewStatus: ReviewStatus;
  reviewFeedback: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminOverviewResponse {
  counts: {
    registeredAccounts: number;
    eventRegistrations: number;
    workSubmissions: number;
    meetings: number;
    calendarItems: number;
    announcements: number;
    auditEvents: number;
    activeSessions: number;
    emailsSent: number;
    emailsQueued: number;
  };
  smtpConfigured: boolean;
  mailSettings: MailAutomationSettings;
  emailLogs: EmailLogEntry[];
  registeredAccounts: AdminRegisteredAccount[];
  eventRegistrations: AdminEventRegistration[];
  eventsSummary: AdminEventSummary[];
  announcements: Announcement[];
  workSubmissions: AdminWorkSubmission[];
  loginHistory: AdminLoginRecord[];
  auditLogs: AuditLogEntry[];
}

export interface GalleryItem {
  id: string;
  title: string;
  category: 'Leadership Posters' | 'Campus & Workshops';
  date: string;
  caption: string;
  src: string;
  alt: string;
  contain?: boolean;
}

export interface TeamSpotlightProfile {
  id: string;
  order: string;
  roman: string;
  name: string;
  badge: string;
  role: string;
  track: string;
  group: 'Organizer' | 'Core Team';
  photo: string;
  email: string;
  linkedinUrl?: string;
  githubUrl?: string;
  accentBar: string;
  accentHex: string;
  badgeBg: string;
  summary: string;
  responsibilities: string[];
  skills: string[];
}

export interface LaunchState {
  status: 'idle' | 'counting' | 'launched';
  title: string;
  subtitle?: string;
  targetAt: string | null;
  launchedAt?: string | null;
  durationSeconds?: number;
  updatedAt: string;
}
