import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Calendar as CalendarIcon,
  ChevronDown,
  Image as ImageIcon,
  MapPin,
  Pin,
  Plus,
  Trash2,
} from 'lucide-react';
import { AnimatePresence, motion, useScroll, useSpring, useTransform } from 'motion/react';
import { apiRequest } from '../../lib/api';
import { CALENDAR_CATEGORY_COLOR, formatShortDate } from '../../lib/format';
import type { AuthUser, ModuleId, OverviewResponse } from '../../types';
import {
  AnimatedColorDivider,
  EDITORIAL_EASE,
  EditorialReveal,
  EditorialStagger,
  EditorialStaggerItem,
} from '../MotionPrimitives';
import { TeamShowcaseScroll } from '../TeamShowcaseScroll';

interface DashboardViewProps {
  user: AuthUser | null;
  onNavigate: (module: ModuleId, eventId?: string | null) => void;
  onOpenAuth: () => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

interface CountdownState {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

const STUDENT_FAQS = [
  {
    q: 'Do I need prior coding experience to join GDG ON CAMPUS-SVREC?',
    a: 'Not at all. Our study jams and workshops include beginner-friendly starter guides and hands-on mentorship from Core Team contributors so first-year students can build comfortably from day one.',
  },
  {
    q: 'Are GDG ON CAMPUS-SVREC workshops and study jams open to all engineering branches?',
    a: 'Yes! GDG ON CAMPUS-SVREC operates campus-wide in collaboration with the Career Development Centre (CDC), Nandyal. Students from every branch and academic year at SVR Engineering College are welcome.',
  },
  {
    q: 'Are campus events free to attend?',
    a: 'All regular GDG ON CAMPUS-SVREC workshops, study jams, and speaker sessions are free for SVREC students. If a special external hackathon ever has a registration fee, clear instructions will be listed directly on the event page.',
  },
  {
    q: 'How do I earn participation certificates or Google Cloud skill badges?',
    a: 'Register on the Events page with your verified SVREC roll number, check in at the venue desk using your Confirmation Pass ID, and complete the hands-on lab or project checkpoint.',
  },
  {
    q: 'How is my registration data protected?',
    a: 'Your mobile number and roll number are used solely to confirm auditorium seating, prevent duplicate sign-ups, and share urgent timing updates. They are never displayed on the public website and are visible only to Chapter Organizers.',
  },
];

const FOCUS_AREAS = [
  {
    num: '01',
    title: 'Learn Future-Ready Skills',
    desc: 'Master Cloud, AI/ML, Android, and modern web technologies with guided study jams.',
    cardClass: 'bg-[#D6E4FF] text-[#141824]',
  },
  {
    num: '02',
    title: 'Practical Knowledge',
    desc: 'Bridge classroom theory and real-world engineering through hands-on campus labs.',
    cardClass: 'bg-[#CCEBD9] text-[#141824]',
  },
  {
    num: '03',
    title: 'Networking',
    desc: 'Connect with student developers, Google Developer Experts, and tech mentors.',
    cardClass: 'bg-[#FEF0C3] text-[#141824]',
  },
  {
    num: '04',
    title: 'Building Projects',
    desc: 'Collaborate in hackathons and build real-world solutions for campus and community.',
    cardClass: 'bg-[#FADBD8] text-[#141824]',
  },
];

const MEMORY_PILLS = [
  { label: 'Event Gallery', module: 'gallery' as ModuleId },
  { label: 'Workshops', module: 'events' as ModuleId },
  { label: 'Hackathons', module: 'events' as ModuleId },
  { label: 'Study Jams', module: 'events' as ModuleId },
  { label: 'Networking', module: 'members' as ModuleId },
];

function computeCountdown(isoDate: string): CountdownState {
  const target = new Date(`${isoDate}T09:30:00+05:30`).getTime();
  const diff = Math.max(0, target - Date.now());
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
  const minutes = Math.floor((diff / (1000 * 60)) % 60);
  const seconds = Math.floor((diff / 1000) % 60);
  return { days, hours, minutes, seconds };
}

export function DashboardView({
  user,
  onNavigate,
  onOpenAuth,
  onNotify,
}: DashboardViewProps) {
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [slowLoad, setSlowLoad] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [countdown, setCountdown] = useState<CountdownState>({
    days: 0,
    hours: 0,
    minutes: 0,
    seconds: 0,
  });

  // Admin announcement form
  const [showAnnForm, setShowAnnForm] = useState(false);
  const [annTitle, setAnnTitle] = useState('');
  const [annMessage, setAnnMessage] = useState('');
  const [annPriority, setAnnPriority] = useState<'Important' | 'General'>('Important');
  const [submittingAnn, setSubmittingAnn] = useState(false);

  const { scrollYProgress } = useScroll();
  const smoothScroll = useSpring(scrollYProgress, {
    stiffness: 90,
    damping: 24,
    restDelta: 0.001,
  });
  const heroCardY = useTransform(smoothScroll, [0, 0.35], [0, -28]);
  const heroCardRotate = useTransform(smoothScroll, [0, 0.35], [0, -1.5]);
  const orb1Y = useTransform(smoothScroll, [0, 1], [0, 180]);
  const orb2Y = useTransform(smoothScroll, [0, 1], [40, -160]);
  const orbRotate = useTransform(smoothScroll, [0, 1], [0, 140]);

  const isAdmin = user?.role === 'admin';
  const isTeamMember = Boolean(user && (user.role === 'admin' || user.title !== 'Community Member'));

  async function loadOverview() {
    setLoading(true);
    setSlowLoad(false);
    const timer = window.setTimeout(() => setSlowLoad(true), 3000);
    try {
      const res = await apiRequest<OverviewResponse>('/api/overview');
      setData(res);
      if (res.nextEvent) {
        setCountdown(computeCountdown(res.nextEvent.date));
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load dashboard.', 'error');
    } finally {
      window.clearTimeout(timer);
      setSlowLoad(false);
      setLoading(false);
    }
  }

  useEffect(() => {
    loadOverview();
  }, [user?.id, user?.role]);

  useEffect(() => {
    if (!data?.nextEvent?.date) return;
    const dateStr = data.nextEvent.date;
    setCountdown(computeCountdown(dateStr));
    const id = window.setInterval(() => {
      setCountdown(computeCountdown(dateStr));
    }, 1000);
    return () => window.clearInterval(id);
  }, [data?.nextEvent?.date]);

  async function handlePinAnnouncement(e: React.FormEvent) {
    e.preventDefault();
    setSubmittingAnn(true);
    try {
      await apiRequest('/api/announcements', {
        method: 'POST',
        body: JSON.stringify({
          title: annTitle,
          message: annMessage,
          priority: annPriority,
        }),
      });
      setAnnTitle('');
      setAnnMessage('');
      setShowAnnForm(false);
      onNotify('Announcement pinned to Home page.');
      await loadOverview();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to pin announcement.', 'error');
    } finally {
      setSubmittingAnn(false);
    }
  }

  async function handleDeleteAnnouncement(id: string) {
    try {
      await apiRequest(`/api/announcements/${id}`, { method: 'DELETE' });
      onNotify('Announcement removed.');
      await loadOverview();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to remove announcement.', 'error');
    }
  }

  if (loading && !data) {
    return (
      <div className="space-y-8">
        {slowLoad && (
          <div className="px-4 py-3 rounded-2xl bg-[#1D5CE5]/10 border border-[#1D5CE5]/30 text-[13px] text-[#1D5CE5] dark:text-[#60A5FA]">
            Waking up the GDG ON CAMPUS-SVREC server — this can take a few seconds on first visit.
          </div>
        )}
        <div className="space-y-6 animate-pulse">
          <div className="h-72 rounded-[18px] bg-[#DFDCD2]/60 dark:bg-[#172033]" />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-28 rounded-[14px] bg-[#DFDCD2]/60 dark:bg-[#172033]" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  const nextEvent = data?.nextEvent;
  const stats = data?.stats;

  return (
    <div className="relative space-y-12">
      {/* Scroll-Driven Ambient Motion Graphics Layer */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0" aria-hidden="true">
        <motion.div
          style={{ y: orb1Y, rotate: orbRotate }}
          className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-[#1D5CE5]/[0.05] dark:bg-[#1D5CE5]/[0.09] blur-2xl"
        />
        <motion.div
          style={{ y: orb2Y, rotate: orbRotate }}
          className="absolute top-[42%] -left-24 w-64 h-64 rounded-tl-full rounded-br-full bg-[#FABB05]/[0.06] dark:bg-[#FABB05]/[0.08] blur-2xl"
        />
      </div>

      {/* Hero Section — Editorial Headline + Dark Navy Bauhaus Motion Graphic Card */}
      <section className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center pt-2">
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: EDITORIAL_EASE }}
          className="lg:col-span-7 space-y-5"
        >
          <div className="eyebrow">Google Developer Groups on Campus</div>
          <h1 className="font-serif text-[36px] sm:text-[48px] leading-[1.08] text-[#141824] dark:text-[#F5F3EB]">
            <span className="heading-highlight">Where students shape</span>{' '}
            <span>the future of tech.</span>
          </h1>
          <p className="text-[15.5px] sm:text-[16.5px] text-[#5C606B] dark:text-[#9CA3AF] leading-relaxed max-w-[460px]">
            Campus chapter at SVR Engineering College, Nandyal in collaboration with the Career
            Development Centre (CDC). Bridge theory and practice with peer-to-peer workshops,
            hackathons, and study jams.
          </p>
          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            {isTeamMember ? (
              <motion.button
                type="button"
                whileHover={{ scale: 1.03, y: -2 }}
                whileTap={{ scale: 0.96 }}
                onClick={() => onNavigate('tasks')}
                className="btn-sheen inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-xs font-medium shadow-sm whitespace-nowrap"
              >
                <span>{isAdmin ? 'Open Tasks' : 'My Works'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </motion.button>
            ) : (
              <motion.button
                type="button"
                whileHover={{ scale: 1.03, y: -2 }}
                whileTap={{ scale: 0.96 }}
                onClick={onOpenAuth}
                className="btn-sheen inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-xs font-medium shadow-sm whitespace-nowrap"
              >
                <span>{user ? 'My Account' : 'Join the chapter'}</span>
              </motion.button>
            )}
            <motion.button
              type="button"
              whileHover={{ scale: 1.03, y: -2 }}
              whileTap={{ scale: 0.96 }}
              onClick={() => onNavigate('events', nextEvent?.id)}
              className="btn-sheen inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB] text-xs font-medium hover:border-[#1D5CE5]/50 whitespace-nowrap"
            >
              <span>Explore events</span>
            </motion.button>
          </div>
        </motion.div>

        {/* Dark Navy Bauhaus Motion Graphic Card (Dispersed -> Converge + Scroll Parallax) */}
        <motion.div
          style={{ y: heroCardY, rotate: heroCardRotate }}
          initial={{ opacity: 0, scale: 0.94, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.8, delay: 0.12, ease: EDITORIAL_EASE }}
          className="lg:col-span-5"
        >
          <div className="editorial-card relative overflow-hidden bg-[#0F1624] rounded-[18px] p-5 text-white flex flex-col justify-between aspect-square max-w-[380px] mx-auto shadow-[0_18px_40px_rgba(15,22,36,0.16)] border border-[#1E2638]">
            <motion.div
              aria-hidden="true"
              animate={{ opacity: [0.25, 0.5, 0.25], scale: [1, 1.12, 1] }}
              transition={{ duration: 6.5, repeat: Infinity, ease: 'easeInOut' }}
              className="pointer-events-none absolute -top-12 -right-12 w-44 h-44 rounded-full bg-[#1D5CE5]/25 blur-2xl"
            />
            <div className="relative z-10 text-[9px] tracking-[0.14em] uppercase text-[#9CA3AF]">
              Fig. 01 / Build · Connect · Lead
            </div>
            <div className="relative z-10 grid grid-cols-3 gap-1.5 my-4 flex-1">
              <motion.div
                initial={{ x: -34, y: -34, rotate: -24, scale: 0.6, opacity: 0 }}
                animate={{ x: 0, y: 0, rotate: 0, scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 130, damping: 16, delay: 0.25 }}
                whileHover={{ scale: 1.08, rotate: -3 }}
                className="w-full h-full bg-[#3B82F6] rounded-tl-full"
              />
              <motion.div
                initial={{ x: 0, y: -40, scale: 0.6, opacity: 0 }}
                animate={{ x: 0, y: 0, scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 130, damping: 16, delay: 0.32 }}
                whileHover={{ scale: 1.08 }}
                className="w-full h-full bg-[#D6E4FF] rounded-t-[100px]"
              />
              <motion.div
                initial={{ x: 34, y: -34, scale: 0.5, opacity: 0 }}
                animate={{ x: 0, y: 0, scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 130, damping: 16, delay: 0.38 }}
                whileHover={{ scale: 1.1 }}
                className="w-full h-full bg-[#EA4335] rounded-full"
              />
              <motion.div
                initial={{ x: -34, y: 34, scale: 0.5, opacity: 0 }}
                animate={{ x: 0, y: 0, scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 130, damping: 16, delay: 0.44 }}
                whileHover={{ scale: 1.1 }}
                className="w-full h-full bg-[#34A853] rounded-full"
              />
              <motion.div
                initial={{ x: 0, y: 40, scale: 0.6, opacity: 0 }}
                animate={{ x: 0, y: 0, scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 130, damping: 16, delay: 0.5 }}
                whileHover={{ scale: 1.08 }}
                className="w-full h-full bg-[#FABB05] rounded-b-[100px]"
              />
              <motion.div
                initial={{ x: 34, y: 34, rotate: 24, scale: 0.6, opacity: 0 }}
                animate={{ x: 0, y: 0, rotate: 0, scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 130, damping: 16, delay: 0.56 }}
                whileHover={{ scale: 1.08, rotate: 3 }}
                className="w-full h-full bg-[#2563EB] rounded-br-full"
              />
            </div>
            <div className="relative z-10 text-[9px] tracking-[0.14em] uppercase text-[#9CA3AF]">
              SVREC / Nandyal, Andhra Pradesh
            </div>
          </div>
        </motion.div>
      </section>

      {/* 4-Color Divider + Meta Strip */}
      <div>
        <AnimatedColorDivider />
        <div className="meta-strip pt-3">
          <span>Build / Connect / Lead</span>
          <span>SVR Engineering College</span>
        </div>
      </div>

      {/* Next Upcoming Event Spotlight + Live Countdown */}
      {nextEvent && (
        <section className="bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-[18px] p-6 sm:p-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-7 space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <span className="eyebrow">Next Upcoming Event</span>
                <span className="px-2.5 py-0.5 rounded-full bg-[#F5F3EB] dark:bg-[#172033] text-[10px] font-semibold uppercase tracking-[0.1em] text-[#5C606B] dark:text-[#9CA3AF]">
                  {formatShortDate(nextEvent.date)}
                </span>
              </div>
              <h2 className="font-serif text-2xl sm:text-3xl text-[#141824] dark:text-[#F5F3EB] leading-snug">
                {nextEvent.title}
              </h2>
              <p className="text-[13.5px] text-[#5C606B] dark:text-[#9CA3AF] leading-relaxed">
                {nextEvent.tagline}
              </p>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-xs text-[#5C606B] dark:text-[#9CA3AF]">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#EA4335] shrink-0" />
                  <span>{nextEvent.venue}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                  <CalendarIcon className="w-3.5 h-3.5 text-[#34A853] shrink-0" />
                  <span>
                    {nextEvent.startTime} – {nextEvent.endTime} · {nextEvent.rsvpCount}/
                    {nextEvent.capacity} registered
                  </span>
                </span>
              </div>
            </div>

            <div className="lg:col-span-5 flex flex-col justify-between gap-4">
              <div className="grid grid-cols-4 gap-2">
                {[
                  { label: 'Days', value: countdown.days },
                  { label: 'Hours', value: countdown.hours },
                  { label: 'Mins', value: countdown.minutes },
                  { label: 'Secs', value: countdown.seconds },
                ].map((unit) => (
                  <div
                    key={unit.label}
                    className="py-3 px-2 rounded-[14px] bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-center"
                  >
                    <div className="font-mono tabular-nums text-xl font-bold text-[#141824] dark:text-[#F5F3EB]">
                      {String(unit.value).padStart(2, '0')}
                    </div>
                    <div className="text-[10px] uppercase tracking-[0.08em] text-[#5C606B] dark:text-[#9CA3AF] mt-0.5">
                      {unit.label}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="text-xs text-[#5C606B] dark:text-[#9CA3AF]">
                  {nextEvent.hasRsvped
                    ? 'Your seat is confirmed'
                    : nextEvent.registrationClosed
                      ? 'Registrations closed'
                      : 'Free for SVREC students'}
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('events', nextEvent.id)}
                  className="px-5 py-2.5 rounded-full bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-xs font-medium transition-all hover:-translate-y-0.5 whitespace-nowrap"
                >
                  {nextEvent.hasRsvped || nextEvent.registrationClosed ? 'View Event' : 'Register Seat'}
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Admin-Pinned Announcements Bar */}
      {(data?.announcements && data.announcements.length > 0) || isAdmin ? (
        <section className="bg-white/75 dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-[14px] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-[#DFDCD2] dark:border-[#1E2638]">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.1em] text-[#141824] dark:text-[#F5F3EB]">
              <Pin className="w-3.5 h-3.5 text-[#FABB05]" />
              <span>Chapter Announcements</span>
            </div>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setShowAnnForm((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium text-[#141824] dark:text-[#F5F3EB] bg-white dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] hover:border-[#1D5CE5]/50 transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{showAnnForm ? 'Close Form' : 'Pin Announcement'}</span>
              </button>
            )}
          </div>

          {showAnnForm && isAdmin && (
            <form
              onSubmit={handlePinAnnouncement}
              className="mt-4 pb-4 border-b border-[#DFDCD2] dark:border-[#1E2638] grid grid-cols-1 md:grid-cols-12 gap-3"
            >
              <input
                type="text"
                required
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                placeholder="Announcement headline"
                className="md:col-span-4 px-3.5 py-2 text-sm rounded-full bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB] focus:outline-none focus:border-[#1D5CE5]"
              />
              <input
                type="text"
                required
                value={annMessage}
                onChange={(e) => setAnnMessage(e.target.value)}
                placeholder="Short update for SVREC students"
                className="md:col-span-5 px-3.5 py-2 text-sm rounded-full bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB] focus:outline-none focus:border-[#1D5CE5]"
              />
              <select
                value={annPriority}
                onChange={(e) => setAnnPriority(e.target.value as 'Important' | 'General')}
                className="md:col-span-1 px-3 py-2 text-xs rounded-full bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
              >
                <option value="Important">Important</option>
                <option value="General">General</option>
              </select>
              <button
                type="submit"
                disabled={submittingAnn}
                className="md:col-span-2 py-2 px-4 rounded-full bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-xs font-medium transition-colors whitespace-nowrap"
              >
                {submittingAnn ? 'Pinning...' : 'Publish'}
              </button>
            </form>
          )}

          <div className="divide-y divide-[#DFDCD2] dark:divide-[#1E2638] mt-1">
            {data?.announcements && data.announcements.length > 0 ? (
              data.announcements.map((ann) => (
                <div
                  key={ann.id}
                  className="py-3.5 first:pt-3 last:pb-0 flex items-start justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[13px]">
                      <span
                        className={
                          ann.priority === 'Important'
                            ? 'font-semibold text-[#EA4335]'
                            : 'font-medium text-[#1D5CE5]'
                        }
                      >
                        {ann.priority}
                      </span>
                      <span className="text-[#DFDCD2] dark:text-[#1E2638]" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-semibold text-[#141824] dark:text-[#F5F3EB] text-sm">
                        {ann.title}
                      </span>
                      <span className="text-[#DFDCD2] dark:text-[#1E2638]" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-[#5C606B] dark:text-[#9CA3AF]">
                        Posted by {ann.pinnedBy}
                      </span>
                    </div>
                    <p className="text-sm text-[#5C606B] dark:text-[#9CA3AF] leading-relaxed">
                      {ann.message}
                    </p>
                  </div>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => handleDeleteAnnouncement(ann.id)}
                      className="p-1.5 rounded-full text-[#5C606B] hover:text-[#EA4335] hover:bg-white dark:hover:bg-[#172033] transition-colors shrink-0"
                      aria-label={`Remove announcement ${ann.title}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))
            ) : (
              <p className="pt-3 text-sm text-[#5C606B] dark:text-[#9CA3AF]">
                No active announcements pinned right now.
              </p>
            )}
          </div>
        </section>
      ) : null}

      {/* 01 / About & Chapter Snapshot */}
      <EditorialReveal className="space-y-6">
        <div>
          <div className="eyebrow mb-2">01 / About &amp; Legacy</div>
          <h2 className="font-serif text-3xl sm:text-4xl text-[#141824] dark:text-[#F5F3EB]">
            <span className="heading-highlight">Open to all skill levels.</span>
          </h2>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7 space-y-3 text-[14px] text-[#5C606B] dark:text-[#9CA3AF] leading-relaxed">
            <p>
              GDG on Campus helps students bridge the gap between classroom theory and real-world
              engineering. We learn Google technologies together—from Android &amp; Cloud to
              AI/ML—and build practical solutions.
            </p>
            <p>
              Every workshop, hackathon, and study jams is led by students, for students—welcoming
              first-time coders and experienced builders across every engineering branch at SVR
              Engineering College, Nandyal.
            </p>
          </div>

          <div className="lg:col-span-5 border border-[#DFDCD2] dark:border-[#1E2638] bg-white/55 dark:bg-[#0F1624] rounded-[14px] p-5">
            <div className="eyebrow text-[#5C606B]! dark:text-[#9CA3AF]! mb-2">
              Chapter Snapshot
            </div>
            <div className="divide-y divide-[#DFDCD2] dark:divide-[#1E2638] text-[13px]">
              <button
                type="button"
                onClick={() => onNavigate('members')}
                className="w-full py-2.5 flex items-center justify-between text-left hover:text-[#1D5CE5] transition-colors"
              >
                <span>Active Chapter Team</span>
                <span className="font-mono text-xs text-[#5C606B] dark:text-[#9CA3AF]">
                  {stats?.totalMembers ?? 0} Members →
                </span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('events')}
                className="w-full py-2.5 flex items-center justify-between text-left hover:text-[#1D5CE5] transition-colors"
              >
                <span>Upcoming Workshops</span>
                <span className="font-mono text-xs text-[#1D5CE5]">
                  {stats?.upcomingEvents ?? 0} Scheduled →
                </span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('gallery')}
                className="w-full py-2.5 flex items-center justify-between text-left hover:text-[#1D5CE5] transition-colors"
              >
                <span className="inline-flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5 text-[#FABB05]" />
                  <span>Posters &amp; Photo Gallery</span>
                </span>
                <span className="font-mono text-xs text-[#5C606B] dark:text-[#9CA3AF]">
                  Explore →
                </span>
              </button>
            </div>
          </div>
        </div>
      </EditorialReveal>

      {/* 02 / Focus Areas — Pastel Bento Grid */}
      <section className="space-y-6">
        <EditorialReveal>
          <div className="eyebrow mb-2">02 / Focus Areas</div>
          <h2 className="font-serif text-3xl sm:text-4xl text-[#141824] dark:text-[#F5F3EB]">
            <span className="heading-highlight">What we build with.</span>
          </h2>
        </EditorialReveal>

        <EditorialStagger className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {FOCUS_AREAS.map((area) => (
            <EditorialStaggerItem key={area.num}>
              <div
                className={`${area.cardClass} editorial-card rounded-[14px] p-5 flex flex-col justify-between min-h-[168px] h-full`}
              >
                <div className="text-[10px] font-semibold tracking-[0.1em] text-[#5C606B]">
                  {area.num}
                </div>
                <div>
                  <h3 className="font-serif text-[22px] text-[#141824] mb-1.5">{area.title}</h3>
                  <p className="text-[12.5px] text-[#374151] leading-snug">{area.desc}</p>
                </div>
              </div>
            </EditorialStaggerItem>
          ))}
        </EditorialStagger>
      </section>

      {/* 4-Color Divider + Meta Strip */}
      <div>
        <div className="color-divider">
          <span />
          <span />
          <span />
          <span />
        </div>
        <div className="meta-strip pt-3">
          <span>Schedule / 2026–27 Academic Year</span>
          <span>Hands-On Sessions</span>
        </div>
      </div>

      {/* 03 / Schedule & Calendar (Team Only: Organizers, Core Team, Associate Team) */}
      {isTeamMember &&
      ((data?.upcomingCalendar && data.upcomingCalendar.length > 0) ||
        (data?.recentMeetings && data.recentMeetings.length > 0)) ? (
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.1 }}
          transition={{ duration: 0.3 }}
          className="space-y-6"
        >
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="eyebrow mb-2">03 / Schedule</div>
              <h2 className="font-serif text-3xl sm:text-4xl text-[#141824] dark:text-[#F5F3EB]">
                Upcoming calendar.
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('calendar')}
              className="px-4 py-2 rounded-full bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] text-xs font-medium text-[#1D5CE5] hover:border-[#1D5CE5]/50 transition-colors whitespace-nowrap"
            >
              Open Full Calendar →
            </button>
          </div>

          <div
            className={`grid grid-cols-1 ${
              data?.recentMeetings && data.recentMeetings.length > 0 ? 'lg:grid-cols-12' : ''
            } gap-5`}
          >
            <div
              className={`${
                data?.recentMeetings && data.recentMeetings.length > 0 ? 'lg:col-span-7' : ''
              } bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-[14px] p-6`}
            >
              <div className="divide-y divide-[#DFDCD2] dark:divide-[#1E2638]">
                {data?.upcomingCalendar.map((item) => {
                  const style = CALENDAR_CATEGORY_COLOR[item.category];
                  return (
                    <div
                      key={item.id}
                      className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-sm font-medium text-[#141824] dark:text-[#F5F3EB] truncate">
                          {item.title}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 text-xs text-[#5C606B] dark:text-[#9CA3AF]">
                          <span className={`font-medium ${style.text}`}>{style.shortLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span>{item.location}</span>
                          <span aria-hidden="true">·</span>
                          <span>Lead: {item.lead}</span>
                        </div>
                      </div>
                      <div className="font-mono tabular-nums text-xs text-[#1D5CE5] shrink-0">
                        {formatShortDate(item.date)} · {item.time}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {data?.recentMeetings && data.recentMeetings.length > 0 && (
              <div className="lg:col-span-5 bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-[14px] p-6 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between pb-4 border-b border-[#DFDCD2] dark:border-[#1E2638]">
                    <h3 className="font-serif text-lg text-[#141824] dark:text-[#F5F3EB]">
                      Recent Meeting Summaries
                    </h3>
                    <button
                      type="button"
                      onClick={() => onNavigate('meetings')}
                      className="text-xs font-semibold text-[#1D5CE5] hover:underline whitespace-nowrap"
                    >
                      All Minutes →
                    </button>
                  </div>

                  <div className="divide-y divide-[#DFDCD2] dark:divide-[#1E2638]">
                    {data.recentMeetings.map((mtg) => (
                      <div key={mtg.id} className="py-4 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs text-[#5C606B] dark:text-[#9CA3AF]">
                          <span className="font-mono tabular-nums">{formatShortDate(mtg.date)}</span>
                          <span>{mtg.attendees.length} attendees</span>
                        </div>
                        <div className="text-sm font-semibold text-[#141824] dark:text-[#F5F3EB]">
                          {mtg.title}
                        </div>
                        <p className="text-xs text-[#5C606B] dark:text-[#9CA3AF] line-clamp-2">
                          {mtg.decisionsMade[0] || mtg.discussionPoints[0]}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-4 mt-4 border-t border-[#DFDCD2] dark:border-[#1E2638] flex items-center justify-between text-xs text-[#5C606B] dark:text-[#9CA3AF]">
                  <span>SVREC &amp; CDC, Ayyaluru</span>
                  <span className="font-mono tabular-nums">Nandyal, AP-518502</span>
                </div>
              </div>
            )}
          </div>
        </motion.section>
      ) : null}

      {/* 04 / Team & Memories */}
      <EditorialReveal className="space-y-5">
        <div>
          <div className="eyebrow mb-2">04 / Team 2026–27</div>
          <h2 className="font-serif text-3xl sm:text-4xl text-[#141824] dark:text-[#F5F3EB]">
            <span className="heading-highlight">Current leads &amp; memories.</span>
          </h2>
        </div>

        <TeamShowcaseScroll onNavigate={onNavigate} user={user} onNotify={onNotify} />

        <div className="flex flex-wrap gap-2 pt-1">
          {MEMORY_PILLS.map((pill) => (
            <button
              key={pill.label}
              type="button"
              onClick={() => onNavigate(pill.module)}
              className="px-3.5 py-2 rounded-full border border-[#DFDCD2] dark:border-[#1E2638] bg-white dark:bg-[#0F1624] text-xs text-[#5C606B] dark:text-[#9CA3AF] hover:text-[#141824] dark:hover:text-[#F5F3EB] hover:border-[#1D5CE5]/50 transition-colors"
            >
              {pill.label}
            </button>
          ))}
        </div>
      </EditorialReveal>

      {/* 05 / Dark Navy Community CTA Banner */}
      <EditorialReveal>
        <section className="editorial-card bg-[#0F1624] text-white rounded-[18px] p-8 sm:p-10 border border-[#1E2638]">
          <div className="eyebrow text-[#FABB05]! mb-2">05 / Community</div>
          <h2 className="font-serif text-3xl sm:text-[36px] text-white mb-2.5">
            Bring your curiosity.
          </h2>
          <p className="text-[14.5px] text-[#9CA3AF] max-w-[480px] leading-relaxed">
            Explore upcoming campus workshops, connect with student builders, or reach out to the
            chapter desk at gdg@svrec.ac.in.
          </p>
          <div className="flex flex-wrap items-center gap-3 mt-6">
            <button
              type="button"
              onClick={() => onNavigate('events')}
              className="btn-sheen inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-xs font-medium transition-all hover:-translate-y-0.5"
            >
              <span>Open chapter events</span>
            </button>
            <a
              href="mailto:gdg@svrec.ac.in"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-medium transition-all hover:-translate-y-0.5"
            >
              <span>Contact gdg@svrec.ac.in</span>
            </a>
          </div>
        </section>
      </EditorialReveal>

      {/* 06 / Got Questions? — Editorial FAQ (Last) */}
      <EditorialReveal className="space-y-6">
        <div>
          <div className="eyebrow mb-2">06 / Got Questions?</div>
          <h2 className="font-serif text-3xl sm:text-4xl text-[#141824] dark:text-[#F5F3EB]">
            <span className="heading-highlight">Frequently asked.</span>
          </h2>
        </div>

        <div className="border-t border-[#DFDCD2] dark:border-[#1E2638]">
          {STUDENT_FAQS.map((item, idx) => {
            const expanded = openFaq === idx;
            return (
              <div
                key={item.q}
                className="border-b border-[#DFDCD2] dark:border-[#1E2638] py-4"
              >
                <button
                  type="button"
                  onClick={() => setOpenFaq(expanded ? null : idx)}
                  aria-expanded={expanded}
                  className="w-full flex items-center justify-between gap-4 text-left group"
                >
                  <span className="font-serif text-[20px] text-[#141824] dark:text-[#F5F3EB] group-hover:text-[#1D5CE5] transition-colors">
                    {item.q}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-[#5C606B] shrink-0 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      expanded ? 'rotate-180 text-[#1D5CE5]' : ''
                    }`}
                  />
                </button>
                <AnimatePresence initial={false}>
                  {expanded && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.28, ease: EDITORIAL_EASE }}
                      className="overflow-hidden"
                    >
                      <p className="mt-2.5 text-[14.5px] text-[#5C606B] dark:text-[#9CA3AF] leading-relaxed pr-6">
                        {item.a}
                      </p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      </EditorialReveal>
    </div>
  );
}
