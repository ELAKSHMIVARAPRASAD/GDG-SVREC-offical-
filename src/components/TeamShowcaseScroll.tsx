import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, Mail, Pencil, ShieldCheck, Sparkles, Upload, X } from 'lucide-react';
import {
  AnimatePresence,
  motion,
  useScroll,
  useSpring,
  useTransform,
} from 'motion/react';
import { apiRequest } from '../lib/api';
import type { AuthUser, ModuleId, TeamSpotlightProfile } from '../types';
import { EDITORIAL_EASE } from './MotionPrimitives';

interface TeamShowcaseScrollProps {
  onNavigate: (module: ModuleId) => void;
  user?: AuthUser | null;
  onNotify?: (message: string, tone?: 'success' | 'error') => void;
}

interface TeamProfile {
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

const TEAM_PROFILES: TeamProfile[] = [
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

function maskEmailForPublic(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return 'Members-only contact';
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}${'*'.repeat(Math.max(3, Math.min(6, local.length - visible.length)))}@${domain}`;
}

function TeamSpotlightCard({
  person,
  onSelect,
  isAdmin,
  isAuthenticated,
  onEdit,
}: {
  person: TeamProfile;
  onSelect: (profile: TeamProfile) => void;
  isAdmin?: boolean;
  isAuthenticated?: boolean;
  onEdit?: (profile: TeamProfile) => void;
}) {
  const cardRef = useRef<HTMLElement | null>(null);
  const { scrollYProgress } = useScroll({
    target: cardRef,
    offset: ['start end', 'center center', 'end start'],
  });
  const smooth = useSpring(scrollYProgress, {
    stiffness: 110,
    damping: 24,
    restDelta: 0.001,
  });

  // Scroll-linked face emergence & classic motion graphics
  const faceScale = useTransform(smooth, [0, 0.5, 1], [0.85, 1.03, 0.94]);
  const faceY = useTransform(smooth, [0, 0.5, 1], [34, 0, -22]);
  const imgZoom = useTransform(smooth, [0, 0.5, 1], [1.1, 1.0, 1.04]);
  const ringRotate = useTransform(smooth, [0, 1], [-35, 55]);
  const orbDriftY = useTransform(smooth, [0, 1], [28, -28]);
  const boxX = useTransform(smooth, [0, 0.45], [22, 0]);

  return (
    <motion.article
      ref={cardRef}
      initial={{ opacity: 0, y: 36 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.15 }}
      transition={{ duration: 0.7, ease: EDITORIAL_EASE }}
      className="editorial-card relative bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-[18px] overflow-hidden"
    >
      <div className="grid grid-cols-1 md:grid-cols-12 items-stretch">
        {/* Scroll-Driven Portrait Stage with Classic Motion Graphics */}
        <div className="md:col-span-5 relative bg-[#F5F3EB] dark:bg-[#0B101B] border-b md:border-b-0 md:border-r border-[#DFDCD2] dark:border-[#1E2638] p-6 sm:p-8 flex items-center justify-center overflow-hidden">
          {/* Scroll-Driven Orbiting Geometric Motion Graphics */}
          <motion.div
            aria-hidden="true"
            style={{ rotate: ringRotate }}
            className="pointer-events-none absolute w-[290px] h-[290px] rounded-full border border-dashed border-[#1D5CE5]/25 dark:border-[#60A5FA]/20"
          />
          <motion.div
            aria-hidden="true"
            style={{ y: orbDriftY }}
            className="pointer-events-none absolute -bottom-8 -right-8 w-28 h-28 rounded-tl-full opacity-25"
          >
            <div
              className="w-full h-full rounded-tl-full"
              style={{ backgroundColor: person.accentHex }}
            />
          </motion.div>
          <motion.div
            aria-hidden="true"
            animate={{ scale: [1, 1.12, 1], opacity: [0.16, 0.28, 0.16] }}
            transition={{ duration: 5.5, repeat: Infinity, ease: 'easeInOut' }}
            className="pointer-events-none absolute w-48 h-48 rounded-full blur-2xl"
            style={{ backgroundColor: person.accentHex }}
          />

          {/* Face Frame Coming Forward on Scroll */}
          <motion.div
            style={{ scale: faceScale, y: faceY }}
            whileHover={{ scale: 1.05 }}
            transition={{ duration: 0.35, ease: EDITORIAL_EASE }}
            className="relative z-10 w-full max-w-[255px] aspect-[4/4.35] rounded-[16px] overflow-hidden border-2 border-white dark:border-[#1E2638] bg-white shadow-[0_22px_45px_-12px_rgba(15,22,36,0.24)] will-change-transform group"
          >
            <motion.img
              style={{ scale: imgZoom }}
              src={person.photo}
              alt={`${person.name} — ${person.role} (${person.track})`}
              className="w-full h-full object-cover object-top will-change-transform"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0F1624]/35 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300"
            />
            <span
              className={`absolute top-3 left-3 px-2.5 py-1 rounded-full text-[10px] font-semibold uppercase tracking-[0.08em] shadow-xs ${person.badgeBg}`}
            >
              {person.badge}
            </span>
          </motion.div>
        </div>

        {/* Details Box + More Details Button */}
        <motion.div
          style={{ x: boxX }}
          className="md:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-5 will-change-transform"
        >
          <div className="space-y-3.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-mono tabular-nums font-semibold text-[#1D5CE5]">
                {person.order} / {person.group.toUpperCase()}
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#5C606B] dark:text-[#9CA3AF]">
                <span className={`w-2 h-2 rounded-full ${person.accentBar}`} />
                <span>{person.track}</span>
              </span>
            </div>

            <div>
              <h4 className="font-serif text-2xl sm:text-[27px] text-[#141824] dark:text-[#F5F3EB] leading-snug">
                <span className="heading-highlight">{person.name}</span>
              </h4>
              <p className="mt-1.5 text-xs font-semibold uppercase tracking-[0.1em] text-[#5C606B] dark:text-[#9CA3AF]">
                {person.role} · {person.track}
              </p>
            </div>

            <motion.div
              initial={{ scaleX: 0 }}
              whileInView={{ scaleX: 1 }}
              viewport={{ once: true, amount: 0.4 }}
              transition={{ duration: 0.65, ease: EDITORIAL_EASE }}
              style={{ transformOrigin: 'left center', backgroundColor: person.accentHex }}
              className="h-[2px] w-16 rounded-full opacity-75"
            />

            <p className="text-[15px] text-[#5C606B] dark:text-[#9CA3AF] leading-relaxed">
              {person.summary}
            </p>

            <div className="flex flex-wrap gap-1.5 pt-1">
              {person.skills.map((skill) => (
                <span
                  key={skill}
                  className="px-3 py-1 rounded-full bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[11.5px] text-[#5C606B] dark:text-[#9CA3AF]"
                >
                  {skill}
                </span>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-[#DFDCD2] dark:border-[#1E2638] flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 font-mono text-xs text-[#5C606B] dark:text-[#9CA3AF]">
                <Mail className="w-3.5 h-3.5 text-[#1D5CE5]" />
                <span>{isAuthenticated ? person.email : maskEmailForPublic(person.email)}</span>
              </span>
              {person.linkedinUrl && (
                <a
                  href={person.linkedinUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${person.name} on LinkedIn`}
                  title="LinkedIn Profile"
                  className="inline-flex items-center justify-center w-7 h-7 rounded-full border border-[#DFDCD2] dark:border-[#1E2638] bg-[#F5F3EB] dark:bg-[#0B101B] hover:border-[#0A66C2] transition-colors"
                >
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" aria-hidden="true">
                    <rect width="20" height="20" x="2" y="2" rx="3" fill="#0A66C2" />
                    <path
                      fill="#FFFFFF"
                      d="M7.5 10.2h2.1v6.8H7.5zm1.05-3.4a1.22 1.22 0 1 1 0 2.44 1.22 1.22 0 0 1 0-2.44zM11.1 10.2h2v.93h.03a2.2 2.2 0 0 1 1.98-1.09c2.12 0 2.51 1.39 2.51 3.2V17h-2.1v-3.32c0-.79-.01-1.81-1.1-1.81-1.1 0-1.27.86-1.27 1.75V17h-2.1v-6.8z"
                    />
                  </svg>
                </a>
              )}
              {person.githubUrl && (
                <a
                  href={person.githubUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${person.name} on GitHub`}
                  title="GitHub Profile"
                  className="inline-flex items-center justify-center w-7 h-7 rounded-full border border-[#DFDCD2] dark:border-[#1E2638] bg-[#F5F3EB] dark:bg-[#0B101B] text-[#141824] dark:text-[#F5F3EB] hover:border-[#141824] dark:hover:border-white transition-colors"
                >
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2z" />
                  </svg>
                </a>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isAdmin && onEdit && (
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.04, y: -2 }}
                  whileTap={{ scale: 0.96 }}
                  onClick={() => onEdit(person)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[#DFDCD2] dark:border-[#1E2638] bg-[#F5F3EB] dark:bg-[#0B101B] text-[#141824] dark:text-[#F5F3EB] hover:border-[#1D5CE5] text-xs font-medium whitespace-nowrap"
                >
                  <Pencil className="w-3.5 h-3.5 text-[#1D5CE5]" />
                  <span>Edit</span>
                </motion.button>
              )}
              <motion.button
                type="button"
                whileHover={{ scale: 1.04, y: -2 }}
                whileTap={{ scale: 0.96 }}
                onClick={() => onSelect(person)}
                className="btn-sheen inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-xs font-medium shadow-xs whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>More Details</span>
              </motion.button>
            </div>
          </div>
        </motion.div>
      </div>
    </motion.article>
  );
}

export function TeamShowcaseScroll({ onNavigate, user, onNotify }: TeamShowcaseScrollProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [profiles, setProfiles] = useState<TeamProfile[]>(TEAM_PROFILES);
  const [selectedProfile, setSelectedProfile] = useState<TeamProfile | null>(null);
  const [editingProfile, setEditingProfile] = useState<TeamSpotlightProfile | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const isAdmin = user?.role === 'admin';
  const isAuthenticated = Boolean(user);

  useEffect(() => {
    if (!selectedProfile && !editingProfile) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (editingProfile && !savingEdit) {
          setEditingProfile(null);
        } else if (selectedProfile) {
          setSelectedProfile(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [selectedProfile, editingProfile, savingEdit]);

  useEffect(() => {
    let active = true;
    apiRequest<{ profiles: TeamSpotlightProfile[] }>('/api/team-spotlights')
      .then((res) => {
        if (!active || !Array.isArray(res.profiles) || res.profiles.length === 0) return;
        setProfiles(res.profiles as TeamProfile[]);
      })
      .catch(() => {
        // Keep local fallback profiles if backend is unreachable
      });
    return () => {
      active = false;
    };
  }, []);

  const handleOpenEdit = (profile: TeamProfile) => {
    setEditError(null);
    setEditingProfile({ ...profile });
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setEditError('Please choose a photo smaller than 5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setEditError(null);
        setEditingProfile((prev) => (prev ? { ...prev, photo: reader.result as string } : null));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProfile) return;
    setSavingEdit(true);
    setEditError(null);
    try {
      const res = await apiRequest<{ profile: TeamSpotlightProfile }>(
        `/api/team-spotlights/${encodeURIComponent(editingProfile.id)}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            name: editingProfile.name.trim(),
            badge: editingProfile.badge.trim(),
            role: editingProfile.role.trim(),
            track: editingProfile.track.trim(),
            email: editingProfile.email.trim(),
            summary: editingProfile.summary.trim(),
            linkedinUrl: editingProfile.linkedinUrl?.trim() || '',
            githubUrl: editingProfile.githubUrl?.trim() || '',
            photo: editingProfile.photo.trim(),
          }),
        }
      );
      const updated = res.profile as TeamProfile;
      setProfiles((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setSelectedProfile((prev) => (prev?.id === updated.id ? updated : prev));
      setEditingProfile(null);
      onNotify?.(`Updated ${updated.name} profile.`, 'success');
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Failed to update lead profile.');
    } finally {
      setSavingEdit(false);
    }
  };

  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ['start end', 'end start'],
  });
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 120,
    damping: 26,
    restDelta: 0.001,
  });

  return (
    <section
      ref={containerRef}
      aria-label="Meet GDG ON CAMPUS-SVREC Organizers and Core Team"
      className="space-y-6"
    >
      {/* Header + Scroll Progress Track */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <p className="eyebrow">
              GDG ON CAMPUS-SVREC · Organizers &amp; Core Team
            </p>
            <h3 className="font-serif text-xl sm:text-2xl text-[#141824] dark:text-[#F5F3EB]">
              Meet Our Leadership — Individual Spotlights
            </h3>
          </div>
          <motion.button
            type="button"
            whileHover={{ scale: 1.03, y: -1 }}
            whileTap={{ scale: 0.96 }}
            onClick={() => onNavigate('members')}
            className="btn-sheen inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[#DFDCD2] dark:border-[#1E2638] bg-white dark:bg-[#0F1624] text-xs font-medium text-[#1D5CE5] hover:border-[#1D5CE5]/50 whitespace-nowrap"
          >
            <span>Full Team Directory</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </motion.button>
        </div>

        <div className="h-[3px] w-full bg-[#DFDCD2] dark:bg-[#1E2638] rounded-full overflow-hidden">
          <motion.div
            style={{ scaleX: smoothProgress, transformOrigin: '0% 50%' }}
            className="h-full bg-gradient-to-r from-[#1D5CE5] via-[#FABB05] to-[#34A853]"
          />
        </div>
      </div>

      {/* Individual Scroll-Forward Spotlight Cards (Starting with Bayatigeri Basavaraju Admin) */}
      <div className="space-y-6">
        {profiles.map((person) => (
          <TeamSpotlightCard
            key={person.id}
            person={person}
            onSelect={setSelectedProfile}
            isAdmin={isAdmin}
            isAuthenticated={isAuthenticated}
            onEdit={handleOpenEdit}
          />
        ))}
      </div>

      {/* Individual Member Details Modal & Admin Edit Lead Modal (Portaled to document.body) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <>
            <AnimatePresence>
              {selectedProfile && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.22 }}
            className="fixed inset-0 z-[110] flex items-center justify-center bg-[#0F1624]/75 backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="team-detail-title"
            onClick={() => setSelectedProfile(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              transition={{ duration: 0.3, ease: EDITORIAL_EASE }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xl bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-[18px] shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
            >
              <div className="color-divider shrink-0">
                <span />
                <span />
                <span />
                <span />
              </div>

              <div className="flex items-center justify-between px-6 py-4 border-b border-[#DFDCD2] dark:border-[#1E2638]">
                <span className="eyebrow">{selectedProfile.badge}</span>
                <button
                  type="button"
                  onClick={() => setSelectedProfile(null)}
                  className="p-1.5 rounded-full text-[#5C606B] hover:text-[#141824] dark:hover:text-[#F5F3EB] hover:bg-[#F5F3EB] dark:hover:bg-[#172033]"
                  aria-label="Close member details"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="overflow-y-auto p-6 space-y-5 font-ui-sans">
                <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5">
                  <div className="w-32 h-36 rounded-[14px] overflow-hidden border border-[#DFDCD2] dark:border-[#1E2638] shrink-0 bg-[#F5F3EB]">
                    <img
                      src={selectedProfile.photo}
                      alt={selectedProfile.name}
                      className="w-full h-full object-cover object-top"
                    />
                  </div>
                  <div className="space-y-2 text-center sm:text-left">
                    <h3
                      id="team-detail-title"
                      className="font-serif text-2xl text-[#141824] dark:text-[#F5F3EB]"
                    >
                      <span className="heading-highlight">{selectedProfile.name}</span>
                    </h3>
                    <div className="text-xs font-semibold uppercase tracking-[0.08em] text-[#1D5CE5]">
                      {selectedProfile.role} · {selectedProfile.track}
                    </div>
                    <div className="inline-flex items-center gap-1.5 text-xs text-[#5C606B] dark:text-[#9CA3AF]">
                      <Mail className="w-3.5 h-3.5 text-[#1D5CE5]" />
                      <span>
                        {isAuthenticated
                          ? selectedProfile.email
                          : `${maskEmailForPublic(selectedProfile.email)} (Sign in to view)`}
                      </span>
                    </div>
                    {(selectedProfile.linkedinUrl || selectedProfile.githubUrl) && (
                      <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
                        {selectedProfile.linkedinUrl && (
                          <a
                            href={selectedProfile.linkedinUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-[#DFDCD2] dark:border-[#1E2638] bg-[#F5F3EB] dark:bg-[#0B101B] text-xs font-medium text-[#141824] dark:text-[#F5F3EB] hover:border-[#0A66C2]"
                          >
                            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" aria-hidden="true">
                              <rect width="20" height="20" x="2" y="2" rx="3" fill="#0A66C2" />
                              <path
                                fill="#FFFFFF"
                                d="M7.5 10.2h2.1v6.8H7.5zm1.05-3.4a1.22 1.22 0 1 1 0 2.44 1.22 1.22 0 0 1 0-2.44zM11.1 10.2h2v.93h.03a2.2 2.2 0 0 1 1.98-1.09c2.12 0 2.51 1.39 2.51 3.2V17h-2.1v-3.32c0-.79-.01-1.81-1.1-1.81-1.1 0-1.27.86-1.27 1.75V17h-2.1v-6.8z"
                              />
                            </svg>
                            <span>LinkedIn</span>
                          </a>
                        )}
                        {selectedProfile.githubUrl && (
                          <a
                            href={selectedProfile.githubUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-[#DFDCD2] dark:border-[#1E2638] bg-[#F5F3EB] dark:bg-[#0B101B] text-xs font-medium text-[#141824] dark:text-[#F5F3EB] hover:border-[#141824] dark:hover:border-white"
                          >
                            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                              <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2z" />
                            </svg>
                            <span>GitHub</span>
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <p className="text-[14.5px] text-[#5C606B] dark:text-[#9CA3AF] leading-relaxed">
                  {selectedProfile.summary}
                </p>

                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.1em] text-[#141824] dark:text-[#F5F3EB]">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#34A853]" />
                    <span>Key Responsibilities</span>
                  </div>
                  <ul className="space-y-1.5 text-sm text-[#5C606B] dark:text-[#9CA3AF] list-disc pl-5">
                    {selectedProfile.responsibilities.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {selectedProfile.skills.map((skill) => (
                    <span
                      key={skill}
                      className="px-3 py-1 rounded-full bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-xs text-[#141824] dark:text-[#F5F3EB]"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              </div>

              <div className="px-6 py-4 border-t border-[#DFDCD2] dark:border-[#1E2638] bg-[#F5F3EB]/60 dark:bg-[#0B101B] flex flex-wrap items-center justify-between gap-3 font-ui-sans">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedProfile(null);
                    onNavigate('members');
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-xs font-semibold shadow-xs transition-colors"
                >
                  <span>View in Team Directory →</span>
                </button>
                <div className="flex items-center gap-2">
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = selectedProfile;
                        setSelectedProfile(null);
                        handleOpenEdit(target);
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[#DFDCD2] dark:border-[#1E2638] bg-white dark:bg-[#0F1624] text-xs font-medium text-[#141824] dark:text-[#F5F3EB] hover:border-[#1D5CE5]"
                    >
                      <Pencil className="w-3.5 h-3.5 text-[#1D5CE5]" />
                      <span>Edit Lead</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedProfile(null)}
                    className="px-4 py-2 rounded-full border border-[#DFDCD2] dark:border-[#1E2638] bg-transparent hover:bg-white dark:hover:bg-[#172033] text-[#5C606B] dark:text-[#9CA3AF] text-xs font-medium transition-colors"
                  >
                    Close
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Admin Edit Lead Modal */}
      <AnimatePresence>
        {editingProfile && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
            className="fixed inset-0 z-[110] flex items-center justify-center bg-[#0F1624]/75 backdrop-blur-sm p-4 font-ui-sans"
            role="dialog"
            aria-modal="true"
            aria-labelledby="team-edit-title"
            onClick={() => setEditingProfile(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              transition={{ duration: 0.28, ease: EDITORIAL_EASE }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xl bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-[18px] shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
            >
              <div className="color-divider shrink-0">
                <span />
                <span />
                <span />
                <span />
              </div>

              <div className="flex items-center justify-between px-6 py-4 border-b border-[#DFDCD2] dark:border-[#1E2638]">
                <span id="team-edit-title" className="eyebrow">
                  Admin Edit · Current Lead Profile
                </span>
                <button
                  type="button"
                  onClick={() => setEditingProfile(null)}
                  className="p-1.5 rounded-full text-[#5C606B] hover:text-[#141824] dark:hover:text-[#F5F3EB] hover:bg-[#F5F3EB] dark:hover:bg-[#172033]"
                  aria-label="Close edit modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSaveEdit} className="overflow-y-auto p-6 space-y-4">
                {editError && (
                  <div className="px-3.5 py-2.5 rounded-xl bg-[#FCE8E6] text-[#B3261E] text-xs font-medium">
                    {editError}
                  </div>
                )}

                <div className="flex flex-col sm:flex-row items-center gap-4">
                  <div className="w-24 h-28 rounded-[12px] overflow-hidden border border-[#DFDCD2] dark:border-[#1E2638] shrink-0 bg-[#F5F3EB]">
                    <img
                      src={editingProfile.photo}
                      alt={editingProfile.name}
                      className="w-full h-full object-cover object-top"
                    />
                  </div>
                  <div className="flex-1 w-full space-y-2">
                    <label className="block text-xs font-semibold uppercase tracking-wider text-[#5C606B] dark:text-[#9CA3AF]">
                      Photo (Upload up to 5 MB or Image Link)
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[#DFDCD2] dark:border-[#1E2638] bg-[#F5F3EB] dark:bg-[#0B101B] text-xs font-medium text-[#141824] dark:text-[#F5F3EB] cursor-pointer hover:border-[#1D5CE5]">
                        <Upload className="w-3.5 h-3.5 text-[#1D5CE5]" />
                        <span>Upload Photo</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handlePhotoUpload}
                          className="sr-only"
                        />
                      </label>
                      <span className="text-[11px] text-[#5C606B] dark:text-[#9CA3AF]">
                        Max 5 MB
                      </span>
                    </div>
                    <input
                      type="text"
                      value={editingProfile.photo}
                      onChange={(e) =>
                        setEditingProfile((prev) => (prev ? { ...prev, photo: e.target.value } : null))
                      }
                      placeholder="https://... or /assets/team/..."
                      className="w-full px-3 py-2 rounded-xl border border-[#DFDCD2] dark:border-[#1E2638] bg-[#F5F3EB]/60 dark:bg-[#0B101B] text-xs text-[#141824] dark:text-[#F5F3EB]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold uppercase tracking-wider text-[#5C606B] dark:text-[#9CA3AF]">
                      Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={editingProfile.name}
                      onChange={(e) =>
                        setEditingProfile((prev) => (prev ? { ...prev, name: e.target.value } : null))
                      }
                      className="w-full px-3 py-2 rounded-xl border border-[#DFDCD2] dark:border-[#1E2638] bg-[#F5F3EB]/60 dark:bg-[#0B101B] text-sm text-[#141824] dark:text-[#F5F3EB]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold uppercase tracking-wider text-[#5C606B] dark:text-[#9CA3AF]">
                      Badge
                    </label>
                    <input
                      type="text"
                      required
                      value={editingProfile.badge}
                      onChange={(e) =>
                        setEditingProfile((prev) => (prev ? { ...prev, badge: e.target.value } : null))
                      }
                      className="w-full px-3 py-2 rounded-xl border border-[#DFDCD2] dark:border-[#1E2638] bg-[#F5F3EB]/60 dark:bg-[#0B101B] text-sm text-[#141824] dark:text-[#F5F3EB]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold uppercase tracking-wider text-[#5C606B] dark:text-[#9CA3AF]">
                      Role
                    </label>
                    <input
                      type="text"
                      required
                      value={editingProfile.role}
                      onChange={(e) =>
                        setEditingProfile((prev) => (prev ? { ...prev, role: e.target.value } : null))
                      }
                      className="w-full px-3 py-2 rounded-xl border border-[#DFDCD2] dark:border-[#1E2638] bg-[#F5F3EB]/60 dark:bg-[#0B101B] text-sm text-[#141824] dark:text-[#F5F3EB]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold uppercase tracking-wider text-[#5C606B] dark:text-[#9CA3AF]">
                      Track / Designation
                    </label>
                    <input
                      type="text"
                      required
                      value={editingProfile.track}
                      onChange={(e) =>
                        setEditingProfile((prev) => (prev ? { ...prev, track: e.target.value } : null))
                      }
                      className="w-full px-3 py-2 rounded-xl border border-[#DFDCD2] dark:border-[#1E2638] bg-[#F5F3EB]/60 dark:bg-[#0B101B] text-sm text-[#141824] dark:text-[#F5F3EB]"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#5C606B] dark:text-[#9CA3AF]">
                    Gmail / Email
                  </label>
                  <input
                    type="email"
                    required
                    value={editingProfile.email}
                    onChange={(e) =>
                      setEditingProfile((prev) => (prev ? { ...prev, email: e.target.value } : null))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-[#DFDCD2] dark:border-[#1E2638] bg-[#F5F3EB]/60 dark:bg-[#0B101B] text-sm text-[#141824] dark:text-[#F5F3EB]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold uppercase tracking-wider text-[#5C606B] dark:text-[#9CA3AF]">
                      LinkedIn URL
                    </label>
                    <input
                      type="url"
                      value={editingProfile.linkedinUrl || ''}
                      onChange={(e) =>
                        setEditingProfile((prev) =>
                          prev ? { ...prev, linkedinUrl: e.target.value } : null
                        )
                      }
                      placeholder="https://www.linkedin.com/in/..."
                      className="w-full px-3 py-2 rounded-xl border border-[#DFDCD2] dark:border-[#1E2638] bg-[#F5F3EB]/60 dark:bg-[#0B101B] text-xs text-[#141824] dark:text-[#F5F3EB]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold uppercase tracking-wider text-[#5C606B] dark:text-[#9CA3AF]">
                      GitHub URL
                    </label>
                    <input
                      type="url"
                      value={editingProfile.githubUrl || ''}
                      onChange={(e) =>
                        setEditingProfile((prev) =>
                          prev ? { ...prev, githubUrl: e.target.value } : null
                        )
                      }
                      placeholder="https://github.com/..."
                      className="w-full px-3 py-2 rounded-xl border border-[#DFDCD2] dark:border-[#1E2638] bg-[#F5F3EB]/60 dark:bg-[#0B101B] text-xs text-[#141824] dark:text-[#F5F3EB]"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#5C606B] dark:text-[#9CA3AF]">
                    Summary
                  </label>
                  <textarea
                    rows={3}
                    value={editingProfile.summary}
                    onChange={(e) =>
                      setEditingProfile((prev) => (prev ? { ...prev, summary: e.target.value } : null))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-[#DFDCD2] dark:border-[#1E2638] bg-[#F5F3EB]/60 dark:bg-[#0B101B] text-sm text-[#141824] dark:text-[#F5F3EB]"
                  />
                </div>

                <div className="pt-2 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingProfile(null)}
                    className="px-4 py-2 rounded-full border border-[#DFDCD2] dark:border-[#1E2638] text-xs font-medium text-[#5C606B] dark:text-[#9CA3AF]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingEdit}
                    className="px-5 py-2 rounded-full bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-xs font-medium disabled:opacity-60"
                  >
                    {savingEdit ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
          </>,
          document.body
        )}
    </section>
  );
}
