import type { CalendarCategory, Domain, ReviewStatus, TaskPriority, TaskStatus } from '../types';

export function formatShortDate(isoDate: string): string {
  if (!isoDate) return '—';
  const parsed = new Date(isoDate.length === 10 ? `${isoDate}T00:00:00` : isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatRelativeTime(isoString: string): string {
  const timestamp = new Date(isoString).getTime();
  if (Number.isNaN(timestamp)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  return formatShortDate(isoString);
}

export function getInitials(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');
}

export function safeExternalHref(url: string): string | undefined {
  if (!url) return undefined;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export const DOMAIN_LIST: Domain[] = [
  'Organizers',
  'Technical',
  'Social Media',
];

export const DOMAIN_ACCENT: Record<Domain, string> = {
  Organizers: 'text-[#4285F4]',
  Technical: 'text-[#34A853]',
  'Social Media': 'text-[#FBBC05]',
};

export const DOMAIN_BAR_BG: Record<Domain, string> = {
  Organizers: 'bg-[#4285F4]',
  Technical: 'bg-[#34A853]',
  'Social Media': 'bg-[#FBBC05]',
};

export const TASK_STATUS_TEXT: Record<TaskStatus, string> = {
  Pending: 'text-slate-500 dark:text-slate-400',
  'In Progress': 'text-[#4285F4]',
  'In Review': 'text-[#FBBC05]',
  Completed: 'text-[#34A853]',
};

export const TASK_PRIORITY_TEXT: Record<TaskPriority, string> = {
  High: 'text-[#EA4335]',
  Medium: 'text-[#FBBC05]',
  Low: 'text-slate-500 dark:text-slate-400',
};

export const REVIEW_STATUS_TEXT: Record<ReviewStatus, string> = {
  'Pending Review': 'text-slate-500 dark:text-slate-400',
  Approved: 'text-[#34A853]',
  'Needs Revision': 'text-[#EA4335]',
};

export const CALENDAR_CATEGORY_COLOR: Record<
  CalendarCategory,
  { bar: string; text: string; shortLabel: string }
> = {
  'Workshops/Events': {
    bar: 'bg-[#4285F4]',
    text: 'text-[#4285F4]',
    shortLabel: 'Workshop / Event',
  },
  'Core Meetings': {
    bar: 'bg-[#FBBC05]',
    text: 'text-[#FBBC05]',
    shortLabel: 'Core Meeting',
  },
  'Project Deadlines': {
    bar: 'bg-[#EA4335]',
    text: 'text-[#EA4335]',
    shortLabel: 'Project Deadline',
  },
  'Hackathons/Milestones': {
    bar: 'bg-[#34A853]',
    text: 'text-[#34A853]',
    shortLabel: 'Hackathon / Milestone',
  },
};
