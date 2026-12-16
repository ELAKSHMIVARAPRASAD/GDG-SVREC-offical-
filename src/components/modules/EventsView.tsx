import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Download,
  History,
  Lock,
  Mail,
  MapPin,
  Plus,
  Printer,
  Share2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlock,
  User,
  Users,
  X,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';
import {
  syncEventToFirestore,
  syncRegistrationToFirestore,
  toggleFirestoreEventRegistration,
} from '../../lib/firebase';
import { DOMAIN_ACCENT, DOMAIN_LIST, formatShortDate } from '../../lib/format';
import type { AuthUser, CampusEvent, Domain, EventRsvpReceipt } from '../../types';
import { EmailReviewField } from '../EmailReviewField';
import {
  ClassicParallaxBanner,
  EditorialStagger,
  EditorialStaggerItem,
  EDITORIAL_EASE,
} from '../MotionPrimitives';
import { AnimatePresence, motion } from 'motion/react';

interface EventsViewProps {
  user: AuthUser | null;
  selectedEventId?: string | null;
  initialTab?: 'upcoming' | 'registered' | 'past';
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

const ACADEMIC_PROGRAMS = [
  'Computer Science & Engineering',
  'Artificial Intelligence & ML',
  'Artificial Intelligence',
  'Data Science',
  'Electronics & Communication',
  'Electrical & Electronics',
  'Mechanical Engineering',
  'Civil Engineering',
  'Other Engineering / Campus Program',
];

function buildGoogleCalendarUrl(slip: EventRsvpReceipt): string {
  const cleanDate = slip.eventDate.replace(/-/g, '');
  const startStamp = `${cleanDate}T093000`;
  const endStamp = `${cleanDate}T163000`;
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: slip.eventTitle,
    dates: `${startStamp}/${endStamp}`,
    ctz: 'Asia/Kolkata',
    location: slip.eventVenue,
    details: `GDG ON CAMPUS-SVREC — SVR Engineering College, Nandyal\nRegistration ID: ${slip.registrationId}\nAttendee: ${slip.attendeeName} (${slip.rollNumber})\nShow your confirmation slip and SVREC ID card at check-in.`,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/** Deterministic SVG QR-style check-in visual keyed to the student's registrationId */
function CheckInQrPass({ code }: { code: string }) {
  const size = 15;
  let hash = 2166136261;
  for (let i = 0; i < code.length; i += 1) {
    hash ^= code.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  const cells: Array<{ x: number; y: number }> = [];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const inTopLeft = x < 4 && y < 4;
      const inTopRight = x >= size - 4 && y < 4;
      const inBottomLeft = x < 4 && y >= size - 4;
      if (inTopLeft || inTopRight || inBottomLeft) {
        const lx = inTopRight ? x - (size - 4) : x;
        const ly = inBottomLeft ? y - (size - 4) : y;
        const isBorder = lx === 0 || lx === 3 || ly === 0 || ly === 3;
        const isCenter = (lx === 1 || lx === 2) && (ly === 1 || ly === 2);
        if (isBorder || isCenter) cells.push({ x, y });
        continue;
      }
      const bit = ((hash >>> ((x * 7 + y * 13) % 24)) ^ (x * 31 + y * 17)) & 1;
      if (bit === 1) cells.push({ x, y });
    }
  }

  return (
    <svg
      viewBox={`0 0 ${size + 2} ${size + 2}`}
      className="w-24 h-24 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] bg-white p-1.5 shrink-0"
      role="img"
      aria-label={`Check-in pass code ${code}`}
    >
      <rect width={size + 2} height={size + 2} fill="#FFFFFF" />
      {cells.map((c) => (
        <rect key={`${c.x}-${c.y}`} x={c.x + 1} y={c.y + 1} width="1" height="1" fill="#141824" />
      ))}
    </svg>
  );
}

export function EventsView({
  user,
  selectedEventId,
  initialTab = 'upcoming',
  onNotify,
}: EventsViewProps) {
  const [events, setEvents] = useState<CampusEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [slowLoad, setSlowLoad] = useState(false);
  const [activeTab, setActiveTabState] = useState<'upcoming' | 'registered' | 'past'>(() => {
    try {
      const saved = window.sessionStorage.getItem('gdg_svrec_events_tab');
      if (saved === 'upcoming' || saved === 'registered' || saved === 'past') {
        return saved;
      }
    } catch {
      // ignore
    }
    return initialTab;
  });

  function setActiveTab(tab: 'upcoming' | 'registered' | 'past') {
    setActiveTabState(tab);
    try {
      window.sessionStorage.setItem('gdg_svrec_events_tab', tab);
    } catch {
      // ignore
    }
  }
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [expandedSchedule, setExpandedSchedule] = useState<Record<string, boolean>>({});

  // RSVP modal (captures validated Name, Email, 10-digit Phone, Roll Number, Academic Program)
  const [rsvpTarget, setRsvpTarget] = useState<CampusEvent | null>(null);
  const [rsvpAttendeeType, setRsvpAttendeeType] = useState<'svrec' | 'other_college' | 'outsider'>('svrec');
  const [rsvpCollegeName, setRsvpCollegeName] = useState('');
  const [rsvpCompany, setRsvpCompany] = useState('');
  const [rsvpName, setRsvpName] = useState('');
  const [rsvpEmail, setRsvpEmail] = useState('');
  const [rsvpPhone, setRsvpPhone] = useState('');
  const [rsvpRollNumber, setRsvpRollNumber] = useState('');
  const [rsvpDept, setRsvpDept] = useState('');
  const [rsvpError, setRsvpError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Downloadable confirmation slip + QR Pass + Add to Google Calendar after successful RSVP
  const [receipt, setReceipt] = useState<EventRsvpReceipt | null>(null);

  // Admin publish modal
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [tagline, setTagline] = useState('');
  const [date, setDate] = useState('2027-02-20');
  const [startTime, setStartTime] = useState('10:00 IST');
  const [endTime, setEndTime] = useState('16:00 IST');
  const [venue, setVenue] = useState('SVR Innovation Auditorium, SVREC, Nandyal');
  const [domain, setDomain] = useState<Domain>('Technical');
  const [speakerName, setSpeakerName] = useState('');
  const [speakerRole, setSpeakerRole] = useState('');
  const [capacity, setCapacity] = useState(140);
  const [description, setDescription] = useState('');
  const [coverImage, setCoverImage] = useState('');
  const [alsoAddToGallery, setAlsoAddToGallery] = useState(true);
  const [scheduleText, setScheduleText] = useState(
    '10:00 – 10:45 | Opening Keynote & Overview | GDG ON CAMPUS-SVREC Organizer\n11:00 – 13:00 | Hands-On Technical Lab | Core Team\n14:00 – 15:45 | Live Demos & Wrap-Up | Core Team'
  );

  const isAdmin = user?.role === 'admin';

  function handleCoverPhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      onNotify('Please select an image smaller than 5 MB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCoverImage(reader.result);
      }
    };
    reader.readAsDataURL(file);
  }

  // Close open modals with Escape key
  useEffect(() => {
    if (!rsvpTarget && !createOpen && !receipt) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setRsvpTarget(null);
        setCreateOpen(false);
        setReceipt(null);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [rsvpTarget, createOpen, receipt]);

  async function loadEvents() {
    setLoading(true);
    setSlowLoad(false);
    const timer = window.setTimeout(() => setSlowLoad(true), 3000);
    try {
      const res = await apiRequest<{ events: CampusEvent[] }>('/api/events');
      setEvents(res.events);
      const targetEvt = selectedEventId
        ? res.events.find((e) => e.id === selectedEventId)
        : res.events.find((e) => !e.isPast) ?? res.events[0];
      if (targetEvt) {
        if (selectedEventId && targetEvt.isPast) {
          setActiveTab('past');
        }
        setExpandedSchedule((prev) =>
          Object.keys(prev).length === 0 || selectedEventId
            ? { ...prev, [targetEvt.id]: true }
            : prev
        );
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load events.', 'error');
    } finally {
      window.clearTimeout(timer);
      setSlowLoad(false);
      setLoading(false);
    }
  }

  useEffect(() => {
    loadEvents();
  }, [user?.id, user?.role]);

  // Smoothly scroll to a deep-linked event (/events/:id)
  useEffect(() => {
    if (!selectedEventId || loading) return;
    const el = document.getElementById(`event-${selectedEventId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [selectedEventId, loading, events.length, activeTab]);

  const upcomingEvents = events.filter((e) => !e.isPast);
  const registeredEvents = events.filter((e) => Boolean(e.hasRsvped));
  const pastEvents = [...events.filter((e) => e.isPast)].sort((a, b) =>
    b.date.localeCompare(a.date)
  );
  const displayedEvents =
    activeTab === 'upcoming'
      ? upcomingEvents
      : activeTab === 'registered'
        ? registeredEvents
        : pastEvents;

  function openRsvpModal(evt: CampusEvent) {
    setRsvpTarget(evt);
    setRsvpAttendeeType('svrec');
    setRsvpCollegeName('');
    setRsvpCompany('');
    setRsvpName(user?.name ?? '');
    setRsvpEmail(user?.email ?? '');
    setRsvpPhone('');
    setRsvpRollNumber('');
    const matchedProgram = ACADEMIC_PROGRAMS.find((p) => p === user?.department);
    setRsvpDept(matchedProgram ?? '');
    setRsvpError('');
  }

  async function handleRsvpSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!rsvpTarget) return;
    setRsvpError('');

    const cleanPhone = rsvpPhone.replace(/[\s\-()+]/g, '');
    const normalizedPhone =
      cleanPhone.length === 12 && cleanPhone.startsWith('91')
        ? cleanPhone.slice(2)
        : cleanPhone;
    const cleanRoll = rsvpRollNumber.trim().toUpperCase().replace(/\s+/g, '');

    if (!rsvpName.trim() || rsvpName.trim().length < 2) {
      setRsvpError('Please enter your full name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/i.test(rsvpEmail.trim())) {
      setRsvpError('Please enter a valid Gmail or email address to register.');
      return;
    }
    if (!/^[0-9]{10}$/.test(normalizedPhone)) {
      setRsvpError('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (rsvpAttendeeType === 'outsider') {
      if (!rsvpCompany.trim() || rsvpCompany.trim().length < 2) {
        setRsvpError('Company / Organization Name is compulsory for outsiders.');
        return;
      }
    } else if (rsvpAttendeeType === 'other_college') {
      if (!rsvpCollegeName.trim() || rsvpCollegeName.trim().length < 2) {
        setRsvpError('Please enter your College Name.');
        return;
      }
      if (!rsvpDept.trim()) {
        setRsvpError('Please select your Academic Program.');
        return;
      }
    } else {
      if (!/^[A-Z0-9-]{4,24}$/.test(cleanRoll)) {
        setRsvpError('Please enter a valid SVREC roll number (e.g. 22AM1A0542).');
        return;
      }
      if (!rsvpDept.trim()) {
        setRsvpError('Please select your Academic Program.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{ message: string; receipt?: EventRsvpReceipt }>(
        `/api/events/${rsvpTarget.id}/rsvp`,
        {
          method: 'POST',
          body: JSON.stringify({
            attendeeType: rsvpAttendeeType,
            collegeName: rsvpAttendeeType === 'other_college' ? rsvpCollegeName.trim() : undefined,
            companyName: rsvpAttendeeType === 'outsider' ? rsvpCompany.trim() : undefined,
            name: rsvpName.trim(),
            email: rsvpEmail.trim().toLowerCase(),
            phone: normalizedPhone,
            rollNumber:
              rsvpAttendeeType === 'svrec'
                ? cleanRoll
                : rsvpAttendeeType === 'other_college'
                  ? 'OTHER-COLLEGE'
                  : 'OUTSIDER',
            department:
              rsvpAttendeeType === 'outsider'
                ? rsvpCompany.trim()
                : rsvpAttendeeType === 'other_college'
                  ? `${rsvpDept.trim()} (${rsvpCollegeName.trim()})`
                  : rsvpDept.trim(),
          }),
        }
      );
      setRsvpTarget(null);
      if (res.receipt) {
        setReceipt(res.receipt);
        void syncRegistrationToFirestore(res.receipt).catch(() => {});
      }
      onNotify(
        res.receipt?.emailNotification?.status === 'sent'
          ? `Registration completed! Confirmation email sent to ${res.receipt.attendeeEmail}.`
          : 'Seat reserved! Save your confirmation slip & check-in pass.'
      );
      await loadEvents();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to submit registration.';
      setRsvpError(msg);
      onNotify(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  function handleDownloadSlip(slip: EventRsvpReceipt) {
    const content = [
      '====================================================',
      '  GDG ON CAMPUS-SVREC — SVR ENGINEERING COLLEGE, NANDYAL',
      '           EVENT REGISTRATION CONFIRMATION',
      '====================================================',
      '',
      `Registration ID : ${slip.registrationId}`,
      `Event           : ${slip.eventTitle}`,
      `Date            : ${formatShortDate(slip.eventDate)}`,
      `Time            : ${slip.eventTime}`,
      `Venue           : ${slip.eventVenue}`,
      '',
      `Student Name    : ${slip.attendeeName}`,
      `Roll Number     : ${slip.rollNumber}`,
      `Program         : ${slip.department}`,
      `Email           : ${slip.attendeeEmail}`,
      `Mobile          : ${slip.phone}`,
      `Registered At   : ${new Date(slip.registeredAt).toLocaleString('en-IN')}`,
      '',
      'Please show this confirmation slip and your college',
      'ID card at the check-in desk.',
      '====================================================',
    ].join('\n');

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slip.registrationId}-confirmation-slip.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  async function handleCopyEventLink(evt: CampusEvent) {
    const shareUrl = `${window.location.origin}/events/${encodeURIComponent(evt.id)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      onNotify('Event link copied — ready to share on WhatsApp!');
    } catch {
      onNotify(`Share link: ${shareUrl}`);
    }
  }

  async function handleSetRegistrationClosed(evt: CampusEvent, targetClosed: boolean) {
    if (Boolean(evt.registrationClosed) === targetClosed) return;
    try {
      const res = await apiRequest<{ ok: boolean; id: string; registrationClosed: boolean }>(
        `/api/events/${evt.id}/registration`,
        {
          method: 'PATCH',
          body: JSON.stringify({ closed: targetClosed }),
        }
      );
      const finalClosed =
        typeof res?.registrationClosed === 'boolean' ? res.registrationClosed : targetClosed;
      setEvents((prev) =>
        prev.map((item) =>
          item.id === evt.id ? { ...item, registrationClosed: finalClosed } : item
        )
      );
      void toggleFirestoreEventRegistration(evt.id, finalClosed).catch(() => {});
      onNotify(
        finalClosed
          ? `Closed registrations for "${evt.title}".`
          : `Opened registrations for "${evt.title}".`
      );
      await loadEvents();
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to update registration status.',
        'error'
      );
    }
  }

  async function handleCreateEvent(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    const schedule = scheduleText
      .split('\n')
      .map((line) => line.split('|').map((s) => s.trim()))
      .filter((parts) => parts.length >= 2 && parts[0] && parts[1])
      .map((parts) => ({
        time: parts[0],
        title: parts[1],
        speaker: parts[2] || speakerName || 'GDG ON CAMPUS-SVREC Core Team',
      }));

    try {
      const res = await apiRequest<{ event: CampusEvent }>('/api/events', {
        method: 'POST',
        body: JSON.stringify({
          title,
          tagline,
          date,
          startTime,
          endTime,
          venue,
          domain,
          speakerName,
          speakerRole,
          capacity,
          description,
          coverImage: coverImage.trim() || undefined,
          alsoAddToGallery: Boolean(coverImage.trim()) && alsoAddToGallery,
          schedule,
        }),
      });
      if (res.event) {
        void syncEventToFirestore(res.event).catch(() => {});
      }
      setCreateOpen(false);
      setTitle('');
      setTagline('');
      setDescription('');
      setCoverImage('');
      setAlsoAddToGallery(true);
      onNotify('Campus event published.');
      await loadEvents();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to publish event.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteEvent(evt: CampusEvent) {
    try {
      await apiRequest(`/api/events/${evt.id}`, { method: 'DELETE' });
      onNotify(`Removed event "${evt.title}".`);
      await loadEvents();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to remove event.', 'error');
    }
  }

  function getEventStatus(evt: CampusEvent): {
    label: string;
    canRegister: boolean;
    toneClass: string;
  } {
    if (evt.isPast) {
      return {
        label: 'Completed Recap',
        canRegister: false,
        toneClass: 'text-slate-700 dark:text-[#9CA3AF] bg-slate-100 dark:bg-[#1E1E26]',
      };
    }
    if (evt.registrationClosed) {
      return {
        label: 'Registration Closed',
        canRegister: false,
        toneClass: 'text-[#EA4335] bg-[#EA4335]/10',
      };
    }
    if (evt.rsvpCount >= evt.capacity) {
      return {
        label: 'Seats Full',
        canRegister: false,
        toneClass: 'text-[#B45309] dark:text-[#FABB05] bg-[#FABB05]/15',
      };
    }
    return {
      label: 'Open · Free Entry',
      canRegister: true,
      toneClass: 'text-[#1E8E3E] dark:text-[#34A853] bg-[#34A853]/12',
    };
  }

  return (
    <div className="space-y-6">
      <ClassicParallaxBanner className="rounded-xl p-1">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#141824] dark:text-[#F5F3EB]">
              <span className="heading-highlight">
                {activeTab === 'upcoming'
                  ? 'Campus Events & Workshops'
                  : activeTab === 'registered'
                    ? 'My Registered Events'
                    : 'Past Events & Recaps Archive'}
              </span>
            </h1>
            <p className="text-sm sm:text-base text-slate-600 dark:text-[#9CA3AF]">
              {activeTab === 'upcoming'
                ? 'Hands-on workshops, study jams, and hackathons hosted at SVR Engineering College & CDC, Nandyal. Free for all SVREC students.'
                : activeTab === 'registered'
                  ? 'All upcoming and past GDG ON CAMPUS-SVREC events you have registered for, along with your registration receipts and check-in details.'
                  : 'Highlights, speaker sessions, and participation recaps from completed GDG ON CAMPUS-SVREC workshops.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex flex-wrap items-center p-1 rounded-md bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638]">
              <button
                type="button"
                onClick={() => setActiveTab('upcoming')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm text-xs font-medium transition-colors whitespace-nowrap ${
                  activeTab === 'upcoming'
                    ? 'bg-[#1D5CE5] text-white'
                    : 'text-slate-700 dark:text-[#9CA3AF] hover:text-[#141824] dark:hover:text-[#F5F3EB]'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Upcoming ({upcomingEvents.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('registered')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm text-xs font-medium transition-colors whitespace-nowrap ${
                  activeTab === 'registered'
                    ? 'bg-[#34A853] text-white'
                    : 'text-slate-700 dark:text-[#9CA3AF] hover:text-[#141824] dark:hover:text-[#F5F3EB]'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Registered Events ({registeredEvents.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('past')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm text-xs font-medium transition-colors whitespace-nowrap ${
                  activeTab === 'past'
                    ? 'bg-[#1D5CE5] text-white'
                    : 'text-slate-700 dark:text-[#9CA3AF] hover:text-[#141824] dark:hover:text-[#F5F3EB]'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                <span>Past Recaps ({pastEvents.length})</span>
              </button>
            </div>

            {isAdmin && (
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="btn-sheen inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Publish Event</span>
              </button>
            )}
          </div>
        </div>
      </ClassicParallaxBanner>

      {/* Cold-Start Hint Banner */}
      {loading && slowLoad && (
        <div className="px-4 py-3 rounded-lg bg-[#1D5CE5]/10 border border-[#1D5CE5]/30 text-[13px] text-[#1A73E8] dark:text-[#1D5CE5]">
          Waking up the GDG ON CAMPUS-SVREC server — this can take a few seconds on first visit.
        </div>
      )}

      {loading ? (
        <div className="space-y-6 animate-pulse">
          {[1, 2].map((i) => (
            <div key={i} className="h-72 rounded-lg bg-slate-200 dark:bg-[#1C1C24]" />
          ))}
        </div>
      ) : displayedEvents.length === 0 ? (
        <div className="bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-lg p-12 text-center space-y-2">
          <p className="text-base font-semibold text-[#141824] dark:text-[#F5F3EB]">
            {activeTab === 'upcoming'
              ? 'No upcoming events listed yet'
              : activeTab === 'registered'
                ? 'You have not registered for any events yet'
                : 'No past event recaps published yet'}
          </p>
          <p className="text-sm text-slate-600 dark:text-[#9CA3AF]">
            {activeTab === 'registered'
              ? 'Open the Upcoming tab and RSVP to an event to see it listed here.'
              : 'Check back soon for new SVREC workshops and study jams.'}
          </p>
        </div>
      ) : (
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.35, ease: EDITORIAL_EASE }}
          >
            <EditorialStagger immediate className="space-y-6" stagger={0.08}>
              {displayedEvents.map((evt) => {
                const pct = Math.min(100, Math.round((evt.rsvpCount / Math.max(1, evt.capacity)) * 100));
                const isExpanded = Boolean(expandedSchedule[evt.id]);
                const status = getEventStatus(evt);
                const isHighlighted = selectedEventId === evt.id;

                return (
                  <EditorialStaggerItem key={evt.id}>
                    <article
                      id={`event-${evt.id}`}
                      className={`editorial-card bg-white dark:bg-[#0F1624] border rounded-lg overflow-hidden transition-colors ${
                        isHighlighted
                          ? 'border-[#1D5CE5] ring-2 ring-[#1D5CE5]/20'
                    : 'border-[#DFDCD2] dark:border-[#1E2638]'
                }`}
              >
                <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
                  {/* Photo Column */}
                  <div className="lg:col-span-5 relative min-h-[220px] bg-[#0B101B]">
                    {!failedImages[evt.id] ? (
                      <img
                        src={evt.coverImage}
                        alt={`${evt.title} — GDG ON CAMPUS-SVREC`}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedImages((prev) => ({ ...prev, [evt.id]: true }))
                        }
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full bg-[#0F1624] flex items-center justify-center p-6 text-center">
                        <span className="font-display text-sm font-semibold text-slate-200">
                          {evt.title}
                        </span>
                      </div>
                    )}
                    <div
                      className="absolute inset-0"
                      style={{
                        background:
                          'linear-gradient(to top, rgba(9, 9, 11, 0.88) 0%, rgba(9, 9, 11, 0.15) 65%)',
                      }}
                    />
                    <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between text-[13px] text-white">
                      <span className="font-semibold">{formatShortDate(evt.date)}</span>
                      {(!evt.isPast || evt.rsvpCount > 0) && (
                        <span className="font-mono tabular-nums">
                          {evt.isPast
                            ? `${evt.rsvpCount} participants`
                            : `${evt.rsvpCount} / ${evt.capacity} seats filled`}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Details Column */}
                  <div className="lg:col-span-7 p-6 sm:p-7 flex flex-col justify-between gap-5">
                    <div className="space-y-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center gap-2 text-[13px]">
                            <span
                              className={`px-2.5 py-0.5 rounded-sm font-semibold ${status.toneClass}`}
                            >
                              {status.label}
                            </span>
                            <span className={`font-semibold ${DOMAIN_ACCENT[evt.domain]}`}>
                              {evt.domain}
                            </span>
                            <span className="text-slate-400" aria-hidden="true">
                              ·
                            </span>
                            <span className="font-mono tabular-nums text-xs text-slate-600 dark:text-[#9CA3AF]">
                              {evt.startTime} – {evt.endTime}
                            </span>
                          </div>
                          <h2 className="font-display text-xl font-bold text-[#141824] dark:text-[#F5F3EB] leading-snug">
                            {evt.title}
                          </h2>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleCopyEventLink(evt)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1E1E26] transition-colors"
                            title="Copy direct link for WhatsApp"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Copy Link</span>
                          </button>

                          {isAdmin && (
                            <>
                              {!evt.isPast && (
                                <div
                                  className="inline-flex items-center p-0.5 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] bg-[#F5F3EB] dark:bg-[#0B101B]"
                                  role="group"
                                  aria-label="Registration status control"
                                >
                                  <button
                                    type="button"
                                    onClick={() => handleSetRegistrationClosed(evt, false)}
                                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-sm text-[11px] font-semibold transition-colors ${
                                      !evt.registrationClosed
                                        ? 'bg-[#34A853] text-white shadow-xs'
                                        : 'text-slate-600 dark:text-[#9CA3AF] hover:text-[#141824] dark:hover:text-[#F5F3EB]'
                                    }`}
                                    title="Keep event registration Open"
                                  >
                                    <Unlock className="w-3 h-3" />
                                    <span>Open</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleSetRegistrationClosed(evt, true)}
                                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-sm text-[11px] font-semibold transition-colors ${
                                      evt.registrationClosed
                                        ? 'bg-[#EA4335] text-white shadow-xs'
                                        : 'text-slate-600 dark:text-[#9CA3AF] hover:text-[#141824] dark:hover:text-[#F5F3EB]'
                                    }`}
                                    title="Set event registration Closed"
                                  >
                                    <Lock className="w-3 h-3" />
                                    <span>Closed</span>
                                  </button>
                                </div>
                              )}
                              <button
                                type="button"
                                onClick={() => handleDeleteEvent(evt)}
                                className="p-1.5 rounded-md text-slate-500 hover:text-[#EA4335] hover:bg-slate-100 dark:hover:bg-[#1E1E26]"
                                aria-label={`Delete ${evt.title}`}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                        {evt.description}
                      </p>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[13px] text-slate-700 dark:text-slate-300 pt-1">
                        <div className="flex items-center gap-2">
                          <MapPin className="w-4 h-4 text-slate-500 shrink-0" />
                          <span>{evt.venue}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <User className="w-4 h-4 text-slate-500 shrink-0" />
                          <span>
                            {evt.speakerName}
                            {evt.speakerRole ? ` — ${evt.speakerRole}` : ''}
                          </span>
                        </div>
                      </div>

                      {/* Capacity / Attendance bar */}
                      {(!evt.isPast || evt.rsvpCount > 0) && (
                        <div className="space-y-1.5 pt-1">
                          <div className="flex items-center justify-between text-[13px]">
                            <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-[#9CA3AF]">
                              <Users className="w-4 h-4" />
                              <span>{evt.isPast ? 'Total Attendance' : 'Seats Registered'}</span>
                            </span>
                            <span className="font-mono tabular-nums font-semibold text-[#141824] dark:text-[#F5F3EB]">
                              {evt.rsvpCount} of {evt.capacity} ({pct}%)
                            </span>
                          </div>
                          <div className="w-full h-1.5 bg-slate-100 dark:bg-[#1E1E26] rounded-full overflow-hidden">
                            <div
                              className="h-full bg-[#34A853] rounded-full transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Action Footer */}
                    <div className="pt-4 border-t border-[#DFDCD2] dark:border-[#1E2638] flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedSchedule((prev) => ({
                            ...prev,
                            [evt.id]: !prev[evt.id],
                          }))
                        }
                        className="inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-700 dark:text-slate-300 hover:text-[#1D5CE5] transition-colors"
                      >
                        <Clock className="w-4 h-4" />
                        <span>
                          {isExpanded
                            ? 'Hide Schedule'
                            : `View Schedule (${evt.schedule.length} sessions)`}
                        </span>
                      </button>

                      {evt.isPast ? (
                        <span className="text-xs font-medium text-slate-600 dark:text-[#9CA3AF]">
                          Completed · SVREC Archive
                        </span>
                      ) : evt.hasRsvped ? (
                        <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#1E8E3E] dark:text-[#34A853]">
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Registered</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={submitting || !status.canRegister}
                          onClick={() => openRsvpModal(evt)}
                          className="px-4 py-2 rounded-md bg-[#1D5CE5] hover:bg-[#174BB8] disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-medium transition-colors whitespace-nowrap"
                        >
                          {status.canRegister ? 'Register Seat' : status.label}
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Expandable Event Schedule Timeline */}
                {isExpanded && evt.schedule.length > 0 && (
                  <div className="px-6 sm:px-7 py-5 border-t border-[#DFDCD2] dark:border-[#1E2638] bg-[#F5F3EB] dark:bg-[#0B101B]">
                    <h3 className="flex items-center gap-2 text-[13px] font-semibold text-[#141824] dark:text-[#F5F3EB] mb-3.5">
                      <Calendar className="w-4 h-4 text-[#1D5CE5]" />
                      <span>{evt.isPast ? 'Session Highlights' : 'Event Schedule'}</span>
                    </h3>
                    <div className="divide-y divide-[#DFDCD2] dark:divide-[#1E2638]">
                      {evt.schedule.map((slot, idx) => (
                        <div
                          key={idx}
                          className="py-2.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-4"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-5">
                            <span className="font-mono tabular-nums text-xs font-semibold text-[#1D5CE5] w-32 shrink-0">
                              {slot.time}
                            </span>
                            <span className="text-sm font-medium text-[#141824] dark:text-[#F5F3EB]">
                              {slot.title}
                            </span>
                          </div>
                          <span className="text-[13px] text-slate-600 dark:text-[#9CA3AF] shrink-0">
                            {slot.speaker}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                    </article>
                  </EditorialStaggerItem>
                );
              })}
            </EditorialStagger>
          </motion.div>
        </AnimatePresence>
      )}

      {/* Student Registration Modal, Slip Modal & Publish Event Modal (Portaled to document.body) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <>
            {rsvpTarget && (
              <div
                className="fixed inset-0 z-[110] flex items-center justify-center bg-[#0F1624]/75 backdrop-blur-sm p-4 font-ui-sans"
                role="dialog"
          aria-modal="true"
          aria-labelledby="rsvp-modal-title"
          onClick={() => setRsvpTarget(null)}
        >
          <div
            className="w-full max-w-lg bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-lg shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#DFDCD2] dark:border-[#1E2638]">
              <div>
                <h2
                  id="rsvp-modal-title"
                  className="font-display text-base font-semibold text-[#141824] dark:text-[#F5F3EB]"
                >
                  Register for Event
                </h2>
                <p className="text-[13px] text-slate-600 dark:text-[#9CA3AF] truncate max-w-[340px]">
                  {rsvpTarget.title} · {formatShortDate(rsvpTarget.date)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRsvpTarget(null)}
                aria-label="Close registration modal"
                className="p-1.5 rounded-md text-slate-500 hover:text-[#141824] dark:hover:text-[#F5F3EB]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleRsvpSubmit} className="p-6 overflow-y-auto space-y-4">
              {rsvpError && (
                <div className="px-3.5 py-2.5 rounded-md bg-[#EA4335]/10 border border-[#EA4335]/30 text-[13px] text-[#EA4335]">
                  {rsvpError}
                </div>
              )}

              {/* Attendee Type Switcher: SVREC Student vs Other College vs Outsider */}
              <div className="space-y-1.5">
                <span className="block text-[13px] font-medium text-slate-700 dark:text-slate-300">
                  Participant Type
                </span>
                <div className="grid grid-cols-3 gap-1.5 p-1 rounded-lg bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638]">
                  <button
                    type="button"
                    onClick={() => setRsvpAttendeeType('svrec')}
                    className={`py-2 px-2 rounded-md text-xs font-semibold transition-colors ${
                      rsvpAttendeeType === 'svrec'
                        ? 'bg-[#1D5CE5] text-white shadow-xs'
                        : 'text-slate-700 dark:text-[#9CA3AF] hover:text-[#141824] dark:hover:text-[#F5F3EB]'
                    }`}
                  >
                    SVREC Student
                  </button>
                  <button
                    type="button"
                    onClick={() => setRsvpAttendeeType('other_college')}
                    className={`py-2 px-2 rounded-md text-xs font-semibold transition-colors ${
                      rsvpAttendeeType === 'other_college'
                        ? 'bg-[#1D5CE5] text-white shadow-xs'
                        : 'text-slate-700 dark:text-[#9CA3AF] hover:text-[#141824] dark:hover:text-[#F5F3EB]'
                    }`}
                  >
                    Other College
                  </button>
                  <button
                    type="button"
                    onClick={() => setRsvpAttendeeType('outsider')}
                    className={`py-2 px-2 rounded-md text-xs font-semibold transition-colors ${
                      rsvpAttendeeType === 'outsider'
                        ? 'bg-[#1D5CE5] text-white shadow-xs'
                        : 'text-slate-700 dark:text-[#9CA3AF] hover:text-[#141824] dark:hover:text-[#F5F3EB]'
                    }`}
                  >
                    Outsider
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="rsvp-name"
                    className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Full Name
                  </label>
                  <input
                    id="rsvp-name"
                    type="text"
                    required
                    minLength={2}
                    value={rsvpName}
                    onChange={(e) => setRsvpName(e.target.value)}
                    placeholder="Your full name"
                    className="w-full px-3.5 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                  />
                </div>
                {rsvpAttendeeType === 'svrec' ? (
                  <div>
                    <label
                      htmlFor="rsvp-roll"
                      className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      SVREC Roll Number *
                    </label>
                    <input
                      id="rsvp-roll"
                      type="text"
                      required
                      value={rsvpRollNumber}
                      onChange={(e) => setRsvpRollNumber(e.target.value.toUpperCase())}
                      placeholder="e.g. 22AM1A0542"
                      className="w-full px-3.5 py-2 text-sm font-mono uppercase rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                    />
                  </div>
                ) : rsvpAttendeeType === 'other_college' ? (
                  <div>
                    <label
                      htmlFor="rsvp-college"
                      className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      College Name *
                    </label>
                    <input
                      id="rsvp-college"
                      type="text"
                      required
                      minLength={2}
                      value={rsvpCollegeName}
                      onChange={(e) => setRsvpCollegeName(e.target.value)}
                      placeholder="Enter your college name"
                      className="w-full px-3.5 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                    />
                  </div>
                ) : (
                  <div>
                    <label
                      htmlFor="rsvp-company"
                      className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Company / Organization Name *
                    </label>
                    <input
                      id="rsvp-company"
                      type="text"
                      required
                      minLength={2}
                      value={rsvpCompany}
                      onChange={(e) => setRsvpCompany(e.target.value)}
                      placeholder="e.g. Google, TCS, Startup"
                      className="w-full px-3.5 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                    />
                  </div>
                )}
              </div>

              <EmailReviewField
                id="rsvp-email"
                label={
                  rsvpAttendeeType === 'outsider'
                    ? 'Gmail / Email Address'
                    : 'Email Address (Gmail or @svrec.ac.in)'
                }
                value={rsvpEmail}
                onChange={setRsvpEmail}
                placeholder={
                  rsvpAttendeeType === 'outsider' ? 'yourname@gmail.com' : 'student@svrec.ac.in'
                }
                compact
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className={rsvpAttendeeType === 'outsider' ? 'sm:col-span-2' : ''}>
                  <label
                    htmlFor="rsvp-phone"
                    className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    10-Digit Mobile Number
                  </label>
                  <input
                    id="rsvp-phone"
                    type="tel"
                    required
                    inputMode="numeric"
                    maxLength={14}
                    value={rsvpPhone}
                    onChange={(e) => setRsvpPhone(e.target.value)}
                    placeholder="9876543210"
                    className="w-full px-3.5 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                  />
                </div>
                {rsvpAttendeeType !== 'outsider' && (
                  <div>
                    <label
                      htmlFor="rsvp-program"
                      className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Academic Program
                    </label>
                    <select
                      id="rsvp-program"
                      required
                      value={rsvpDept}
                      onChange={(e) => setRsvpDept(e.target.value)}
                      className="w-full px-3.5 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                    >
                      <option value="">Select Academic Program</option>
                      {ACADEMIC_PROGRAMS.map((prog) => (
                        <option key={prog} value={prog}>
                          {prog}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Privacy Note */}
              <div className="p-3.5 rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] flex items-start gap-2.5 text-xs text-slate-600 dark:text-[#9CA3AF] leading-relaxed">
                <ShieldCheck className="w-4 h-4 text-[#1D5CE5] shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold text-[#141824] dark:text-[#F5F3EB]">
                    Privacy Note:
                  </span>{' '}
                  We collect your roll number and mobile number only to verify SVREC student
                  attendance, prevent duplicate registrations, and send urgent room or timing
                  updates. Only GDG ON CAMPUS-SVREC Organizers can view this list—your contact details are
                  never displayed publicly.
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setRsvpTarget(null)}
                  className="px-4 py-2 rounded-md text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1E1E26]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-md bg-[#1D5CE5] hover:bg-[#174BB8] disabled:opacity-60 text-white text-sm font-medium"
                >
                  {submitting ? 'Confirming...' : 'Confirm Registration'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Downloadable Registration Confirmation Slip Modal with Check-In QR Pass & Add to Google Calendar */}
      {receipt && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-[#0F1624]/75 backdrop-blur-sm p-4 font-ui-sans"
          role="dialog"
          aria-modal="true"
          aria-labelledby="slip-modal-title"
          onClick={() => setReceipt(null)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-lg shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-[#34A853]/10 border-b border-[#DFDCD2] dark:border-[#1E2638] flex items-center justify-between">
              <div className="flex items-center gap-2 text-[#1E8E3E] dark:text-[#34A853]">
                <CheckCircle2 className="w-5 h-5" />
                <h2 id="slip-modal-title" className="font-display text-base font-bold">
                  Registration Confirmation Pass
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setReceipt(null)}
                aria-label="Close confirmation slip"
                className="p-1.5 rounded-md text-slate-500 hover:text-[#141824] dark:hover:text-[#F5F3EB]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-sm">
              <div className="p-3.5 rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] flex items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-xs text-slate-600 dark:text-[#9CA3AF]">
                    Check-In Pass ID
                  </div>
                  <div className="font-mono text-base font-bold text-[#1D5CE5]">
                    {receipt.registrationId}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-[#9CA3AF]">
                    Show QR &amp; College ID at desk
                  </div>
                </div>
                <CheckInQrPass code={receipt.registrationId} />
              </div>

              <dl className="grid grid-cols-2 gap-y-2.5 gap-x-4 text-[13px]">
                <dt className="text-slate-600 dark:text-[#9CA3AF]">Event</dt>
                <dd className="font-semibold text-[#141824] dark:text-[#F5F3EB] text-right">
                  {receipt.eventTitle}
                </dd>
                <dt className="text-slate-600 dark:text-[#9CA3AF]">Date &amp; Time</dt>
                <dd className="text-slate-800 dark:text-slate-200 text-right">
                  {formatShortDate(receipt.eventDate)} · {receipt.eventTime}
                </dd>
                <dt className="text-slate-600 dark:text-[#9CA3AF]">Venue</dt>
                <dd className="text-slate-800 dark:text-slate-200 text-right">
                  {receipt.eventVenue}
                </dd>
                <dt className="text-slate-600 dark:text-[#9CA3AF]">Student</dt>
                <dd className="font-semibold text-[#141824] dark:text-[#F5F3EB] text-right">
                  {receipt.attendeeName}
                </dd>
                <dt className="text-slate-600 dark:text-[#9CA3AF]">Roll Number</dt>
                <dd className="font-mono text-[#141824] dark:text-[#F5F3EB] text-right">
                  {receipt.rollNumber}
                </dd>
                <dt className="text-slate-600 dark:text-[#9CA3AF]">Program</dt>
                <dd className="text-slate-800 dark:text-slate-200 text-right">
                  {receipt.department}
                </dd>
              </dl>

              {receipt.emailNotification && (
                <div
                  className={`px-3.5 py-2.5 rounded-md border flex items-start gap-2.5 text-xs leading-relaxed ${
                    receipt.emailNotification.status === 'sent'
                      ? 'bg-[#34A853]/10 border-[#34A853]/30 text-[#1E8E3E] dark:text-[#34A853]'
                      : 'bg-[#1D5CE5]/10 border-[#1D5CE5]/30 text-[#1A73E8] dark:text-[#1D5CE5]'
                  }`}
                >
                  <Mail className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{receipt.emailNotification.message}</span>
                </div>
              )}

              <div className="pt-2 flex flex-col gap-2">
                <a
                  href={buildGoogleCalendarUrl(receipt)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-md border border-[#1D5CE5]/40 bg-[#1D5CE5]/8 hover:bg-[#1D5CE5]/15 text-[#1A73E8] dark:text-[#1D5CE5] text-xs font-semibold transition-colors"
                >
                  <CalendarPlus className="w-4 h-4" />
                  <span>Add to Google Calendar</span>
                </a>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1E1E26]"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadSlip(receipt)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-xs font-medium"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Slip</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Admin Publish Event Modal */}
      {createOpen && isAdmin && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-[#0F1624]/75 backdrop-blur-sm p-4 font-ui-sans"
          role="dialog"
          aria-modal="true"
          onClick={() => setCreateOpen(false)}
        >
          <div
            className="w-full max-w-2xl bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-lg shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#DFDCD2] dark:border-[#1E2638]">
              <h2 className="font-display text-base font-semibold text-[#141824] dark:text-[#F5F3EB]">
                Publish Campus Event
              </h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                aria-label="Close publish event modal"
                className="p-1.5 rounded-md text-slate-500 hover:text-[#141824] dark:hover:text-[#F5F3EB]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateEvent} className="p-6 overflow-y-auto space-y-4">
              <div>
                <label className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Event Title
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                />
              </div>

              <div>
                <label className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Tagline
                </label>
                <input
                  type="text"
                  required
                  value={tagline}
                  onChange={(e) => setTagline(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Date
                  </label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                  />
                </div>
                <div>
                  <label className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Start Time
                  </label>
                  <input
                    type="text"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                  />
                </div>
                <div>
                  <label className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                    End Time
                  </label>
                  <input
                    type="text"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                  />
                </div>
                <div>
                  <label className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Capacity
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={2000}
                    value={capacity}
                    onChange={(e) => setCapacity(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Venue
                  </label>
                  <input
                    type="text"
                    required
                    value={venue}
                    onChange={(e) => setVenue(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                  />
                </div>
                <div>
                  <label className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Speaker Name
                  </label>
                  <input
                    type="text"
                    required
                    value={speakerName}
                    onChange={(e) => setSpeakerName(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                  />
                </div>
                <div>
                  <label className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Speaker Role
                  </label>
                  <input
                    type="text"
                    value={speakerRole}
                    onChange={(e) => setSpeakerRole(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Event Description
                </label>
                <textarea
                  rows={3}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                />
              </div>

              <div className="p-3.5 rounded-lg bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-[13px] font-medium text-slate-700 dark:text-slate-300">
                    Event Cover Photo / Poster (Shown as Cover Page · ≤5 MB or Link)
                  </label>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-[11px] font-medium cursor-pointer">
                    <span>Upload Photo (≤5 MB)</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleCoverPhotoUpload}
                      className="hidden"
                    />
                  </label>
                </div>
                <input
                  type="text"
                  value={coverImage}
                  onChange={(e) => setCoverImage(e.target.value)}
                  placeholder="Paste image URL or upload a cover photo above"
                  className="w-full px-3 py-2 text-sm rounded-md bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                />
                {coverImage && (
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <img
                      src={coverImage}
                      alt="Event cover preview"
                      className="h-20 w-32 object-cover rounded-md border border-[#DFDCD2] dark:border-[#1E2638]"
                    />
                    <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={alsoAddToGallery}
                        onChange={(e) => setAlsoAddToGallery(e.target.checked)}
                        className="rounded border-slate-300"
                      />
                      <span>Also add to Photo Gallery</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setCoverImage('')}
                      className="text-xs text-[#EA4335] hover:underline"
                    >
                      Remove Photo
                    </button>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Schedule Timeline (one slot per line: Time | Session Title | Speaker)
                </label>
                <textarea
                  rows={3}
                  value={scheduleText}
                  onChange={(e) => setScheduleText(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 rounded-md text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1E1E26]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-md bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-xs font-medium"
                >
                  {submitting ? 'Publishing...' : 'Publish Event'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
          </>,
          document.body
        )}
    </div>
  );
}
