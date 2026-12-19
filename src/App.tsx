import React, { useEffect, useRef, useState } from 'react';
import {
  CalendarDays,
  CheckSquare,
  ExternalLink,
  FileText,
  Home,
  Image as ImageIcon,
  KeyRound,
  LayoutDashboard,
  LogIn,
  LogOut,
  Mail,
  Menu,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { AuthModal } from './components/AuthModal';
import type { AuthModalTab } from './components/AuthModal';
import { BrandMark } from './components/BrandMark';
import { CodeOfConductModal } from './components/CodeOfConductModal';
import { IntroMotionOverlay } from './components/IntroMotionOverlay';
import { LaunchCelebrationOverlay } from './components/LaunchCelebrationOverlay';
import { ScrollProgressBar } from './components/MotionPrimitives';
import { AdminPanelView } from './components/modules/AdminPanelView';
import { CalendarView } from './components/modules/CalendarView';
import { DashboardView } from './components/modules/DashboardView';
import { EventsView } from './components/modules/EventsView';
import { GalleryView } from './components/modules/GalleryView';
import { MeetingsView } from './components/modules/MeetingsView';
import { MembersView } from './components/modules/MembersView';
import { TasksView } from './components/modules/TasksView';
import { apiRequest, setAuthToken } from './lib/api';
import {
  googleSignOut,
  initGoogleAuth,
  subscribeMyFirebasePermissions,
} from './lib/firebase';
import type { FirebaseTeamPermissions } from './lib/firebase';
import { getInitials } from './lib/format';
import type { AuthUser, ModuleId } from './types';

interface NavItem {
  id: ModuleId;
  label: string;
  shortLabel: string;
  path: string;
  pageTitle: string;
  icon: React.ComponentType<{ className?: string }>;
  teamOnly?: boolean;
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  {
    id: 'dashboard',
    label: 'Home',
    shortLabel: 'Home',
    path: '/',
    pageTitle: 'GDG ON CAMPUS-SVREC | Student Developer Community',
    icon: LayoutDashboard,
  },
  {
    id: 'events',
    label: 'Campus Events',
    shortLabel: 'Events',
    path: '/events',
    pageTitle: 'Campus Events & Workshops — GDG ON CAMPUS-SVREC',
    icon: Sparkles,
  },
  {
    id: 'calendar',
    label: 'Calendar',
    shortLabel: 'Calendar',
    path: '/calendar',
    pageTitle: 'Calendar — GDG ON CAMPUS-SVREC',
    icon: CalendarDays,
    teamOnly: true,
  },
  {
    id: 'members',
    label: 'Team Directory',
    shortLabel: 'Team',
    path: '/members',
    pageTitle: 'Team Directory — GDG ON CAMPUS-SVREC',
    icon: Users,
  },
  {
    id: 'gallery',
    label: 'Photo Gallery',
    shortLabel: 'Gallery',
    path: '/gallery',
    pageTitle: 'Photo Gallery & Posters — GDG ON CAMPUS-SVREC',
    icon: ImageIcon,
  },
  {
    id: 'tasks',
    label: 'Work & Progress',
    shortLabel: 'Work',
    path: '/tasks',
    pageTitle: 'Work Allotment & Progress — GDG ON CAMPUS-SVREC',
    icon: CheckSquare,
    teamOnly: true,
  },
  {
    id: 'meetings',
    label: 'Meeting Minutes',
    shortLabel: 'Meetings',
    path: '/meetings',
    pageTitle: 'Meeting Minutes — GDG ON CAMPUS-SVREC',
    icon: FileText,
    teamOnly: true,
  },
  {
    id: 'admin',
    label: 'Admin Control',
    shortLabel: 'Admin',
    path: '/admin',
    pageTitle: 'Admin Control — GDG ON CAMPUS-SVREC',
    icon: ShieldCheck,
    adminOnly: true,
  },
];

interface ParsedRoute {
  module: ModuleId | 'not-found';
  eventId: string | null;
}

function parseRouteFromPath(pathname: string): ParsedRoute {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/' || clean === '/home') return { module: 'dashboard', eventId: null };
  if (clean === '/events' || clean === '/past-events') return { module: 'events', eventId: null };
  if (clean.startsWith('/events/')) {
    const id = decodeURIComponent(clean.slice('/events/'.length));
    if (id && !id.includes('/')) {
      return { module: 'events', eventId: id };
    }
    return { module: 'not-found', eventId: null };
  }
  if (clean === '/members' || clean === '/team') return { module: 'members', eventId: null };
  if (clean === '/gallery') return { module: 'gallery', eventId: null };
  if (clean === '/tasks') return { module: 'tasks', eventId: null };
  if (clean === '/meetings') return { module: 'meetings', eventId: null };
  if (clean === '/calendar' || clean === '/roadmap') return { module: 'calendar', eventId: null };
  if (clean === '/admin') return { module: 'admin', eventId: null };
  return { module: 'not-found', eventId: null };
}

function pathForModule(mod: ModuleId, eventId?: string | null): string {
  if (mod === 'events' && eventId) {
    return `/events/${encodeURIComponent(eventId)}`;
  }
  return NAV_ITEMS.find((item) => item.id === mod)?.path ?? '/';
}

function resetScrollTopInstant(): void {
  window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
  document.documentElement.scrollTop = 0;
  document.body.scrollTop = 0;
}

export default function App() {
  const initialRoute = parseRouteFromPath(window.location.pathname);
  const [activeRoute, setActiveRoute] = useState<ModuleId | 'not-found'>(initialRoute.module);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(initialRoute.eventId);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [sessionChecked, setSessionChecked] = useState(false);
  // Light mode default with a crisp dark mode switch
  const [darkMode, setDarkMode] = useState(false);
  const [introCompleted, setIntroCompleted] = useState(() => {
    try {
      return window.sessionStorage.getItem('gdg_svrec_intro_seen') === '1';
    } catch {
      return false;
    }
  });
  const [launchGateBlocking, setLaunchGateBlocking] = useState(false);
  const [launchChecked, setLaunchChecked] = useState(false);
  const [introRunKey, setIntroRunKey] = useState(0);
  const isInitialRouteMount = useRef(true);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalTab, setAuthModalTab] = useState<AuthModalTab>('login');
  const [cocModalOpen, setCocModalOpen] = useState(false);

  function openAuthPortal(tab: AuthModalTab = 'login') {
    setAuthModalTab(tab);
    setAuthModalOpen(true);
  }
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'error' } | null>(null);
  const [fbAuthUid, setFbAuthUid] = useState<string | null>(null);
  const [fbPerms, setFbPerms] = useState<FirebaseTeamPermissions | null>(null);

  const isEligibleTeamRole = Boolean(
    user &&
      (user.role === 'admin' ||
        user.title === 'Organizer' ||
        user.title === 'Core Member' ||
        user.title === 'Associate Team')
  );

  const hasWorkAccess = Boolean(
    user &&
      (user.role === 'admin' ||
        (isEligibleTeamRole && (fbPerms !== null ? fbPerms.enabled : Boolean(user.workHubAccess))))
  );

  const hasMeetingsAccess = Boolean(
    user &&
      (user.role === 'admin' ||
        (isEligibleTeamRole &&
          (fbPerms !== null ? fbPerms.meetingsEnabled : Boolean(user.meetingsAccess))))
  );

  // Track Firebase Auth user state
  useEffect(() => {
    return initGoogleAuth((fbUser) => {
      setFbAuthUid(fbUser?.uid ?? null);
    });
  }, []);

  // Keep desktop/mobile navigation drawers cleanly synchronized across viewport resizes
  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth >= 1024) {
        setMobileNavOpen(false);
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Real-time Firestore listener so enabling Work, Meetings, or Roadmap in Firebase unlocks tabs automatically
  useEffect(() => {
    if (!user || user.role === 'admin' || !isEligibleTeamRole || !fbAuthUid) {
      setFbPerms(null);
      return;
    }
    return subscribeMyFirebasePermissions(user.email, (nextPerms) => {
      setFbPerms(nextPerms);
    });
  }, [user?.id, user?.email, user?.role, isEligibleTeamRole, fbAuthUid]);

  // Refresh server-side permission flags on window focus for email/password sessions
  useEffect(() => {
    if (!user) return;
    function onFocus() {
      void apiRequest<{ user: AuthUser | null }>('/api/auth/me')
        .then((res) => {
          if (res.user) setUser(res.user);
        })
        .catch(() => {});
    }
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [user?.id]);

  // Sync Tailwind v4 .dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [darkMode]);

  // Persist scroll position per path so page refresh continues right where the user left off
  useEffect(() => {
    let timer: number | undefined;
    const saveScroll = () => {
      if (timer !== undefined) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        try {
          window.sessionStorage.setItem(
            `gdg_svrec_scroll_${window.location.pathname}`,
            String(Math.round(window.scrollY))
          );
        } catch {
          // ignore
        }
      }, 100);
    };
    window.addEventListener('scroll', saveScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', saveScroll);
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, []);

  // Dynamic <title> + scroll restoration on refresh vs scroll-to-top on tab switch
  useEffect(() => {
    const navMatch = NAV_ITEMS.find((n) => n.id === activeRoute);
    document.title =
      activeRoute === 'not-found'
        ? 'Page Not Found — GDG ON CAMPUS-SVREC'
        : (navMatch?.pageTitle ?? 'GDG ON CAMPUS-SVREC');

    if (isInitialRouteMount.current) {
      isInitialRouteMount.current = false;
      try {
        const raw = window.sessionStorage.getItem(`gdg_svrec_scroll_${window.location.pathname}`);
        const savedY = raw ? Number(raw) : 0;
        if (Number.isFinite(savedY) && savedY > 0) {
          const restore = () => window.scrollTo({ top: savedY, left: 0, behavior: 'instant' as ScrollBehavior });
          window.requestAnimationFrame(restore);
          const t1 = window.setTimeout(restore, 120);
          const t2 = window.setTimeout(restore, 380);
          return () => {
            window.clearTimeout(t1);
            window.clearTimeout(t2);
          };
        }
      } catch {
        // ignore
      }
      return;
    }

    if (!selectedEventId) {
      resetScrollTopInstant();
    }
  }, [activeRoute, selectedEventId]);

  // Listen to browser Back / Forward navigation
  useEffect(() => {
    function handlePopState() {
      const parsed = parseRouteFromPath(window.location.pathname);
      setActiveRoute(parsed.module);
      setSelectedEventId(parsed.eventId);
      resetScrollTopInstant();
    }
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Close mobile drawer on Escape
  useEffect(() => {
    if (!mobileNavOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setMobileNavOpen(false);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileNavOpen]);

  // Restore existing authenticated session via HttpOnly cookie; otherwise remain Guest
  useEffect(() => {
    let mounted = true;
    async function restoreSession() {
      try {
        const res = await apiRequest<{ user: AuthUser | null }>('/api/auth/me');
        if (mounted && res.user) {
          setUser(res.user);
        }
      } catch {
        // Stay in Guest view cleanly
      } finally {
        if (mounted) setSessionChecked(true);
      }
    }
    restoreSession();
    return () => {
      mounted = false;
    };
  }, []);

  function notify(message: string, tone: 'success' | 'error' = 'success') {
    setToast({ message, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3800);
  }

  function handleNavigate(mod: ModuleId, eventId?: string | null) {
    if (mod === 'admin' && user?.role !== 'admin') {
      notify('Administrator sign-in is required to open Admin Control.', 'error');
      return;
    }
    if (mod === 'tasks' && !hasWorkAccess) {
      notify(
        user
          ? 'Work Allotment & Progress is restricted to Admin-selected Organizers, Core Team, and Associate Team members.'
          : 'Sign in with an Admin-enabled GDG ON CAMPUS-SVREC team account to access Work & Progress.',
        'error'
      );
      if (!user) setAuthModalOpen(true);
      return;
    }
    if (mod === 'meetings' && !hasMeetingsAccess) {
      notify(
        user
          ? 'Meeting Minutes are restricted to Admin-enabled Organizers, Core Team, and Associate Team members.'
          : 'Sign in with an Admin-enabled GDG ON CAMPUS-SVREC team account to view Meeting Minutes.',
        'error'
      );
      if (!user) setAuthModalOpen(true);
      return;
    }
    const targetPath = pathForModule(mod, eventId);
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setActiveRoute(mod);
    setSelectedEventId(eventId ?? null);
    setMobileNavOpen(false);
    resetScrollTopInstant();
  }

  async function handleSignOut() {
    await apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => {});
    await googleSignOut().catch(() => {});
    setAuthToken(null);
    setUser(null);
    if (
      activeRoute === 'admin' ||
      activeRoute === 'tasks' ||
      activeRoute === 'meetings'
    ) {
      window.history.pushState({}, '', '/');
      setActiveRoute('dashboard');
      setSelectedEventId(null);
    }
    setMobileNavOpen(false);
    resetScrollTopInstant();
    notify('Signed out. Viewing as Guest Visitor.');
  }

  const visibleNavItems = NAV_ITEMS.filter((item) => {
    if (item.adminOnly) return user?.role === 'admin';
    if (item.id === 'tasks') return hasWorkAccess;
    if (item.id === 'meetings') return hasMeetingsAccess;
    if (item.id === 'calendar') return isEligibleTeamRole;
    return true;
  });

  const currentNavLabel =
    activeRoute === 'not-found'
      ? 'Page Not Found'
      : (NAV_ITEMS.find((n) => n.id === activeRoute)?.label ?? 'Home');

  const roleBadgeLabel = !user
    ? 'Guest'
    : user.role === 'admin'
      ? 'Admin'
      : user.title === 'Core Member'
        ? 'Core Team'
        : user.title === 'Organizer'
          ? 'Organizer'
          : user.title === 'Associate Team'
            ? 'Associate'
            : 'Member';

  const isRouteDenied =
    (activeRoute === 'tasks' && !hasWorkAccess) ||
    (activeRoute === 'meetings' && !hasMeetingsAccess) ||
    (activeRoute === 'calendar' && !isEligibleTeamRole);

  return (
    <div className="min-h-screen bg-[#F5F3EB] dark:bg-[#0B101B] text-[#141824] dark:text-[#F5F3EB] flex">
      <ScrollProgressBar />
      <LaunchCelebrationOverlay
        isAdmin={user?.role === 'admin'}
        isAdminRoute={activeRoute === 'admin'}
        onLaunchGateChange={setLaunchGateBlocking}
        onLaunchChecked={() => setLaunchChecked(true)}
        onPlayIntroAfterBlast={() => {
          if (activeRoute === 'admin') {
            window.history.pushState({}, '', '/');
            setActiveRoute('dashboard');
          }
          setIntroCompleted(false);
          setIntroRunKey((k) => k + 1);
        }}
      />
      {!launchChecked && activeRoute !== 'admin' && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-[114] bg-[#0B101B]"
        />
      )}
      {launchChecked && !launchGateBlocking && activeRoute !== 'admin' && (
        <IntroMotionOverlay key={introRunKey} onComplete={() => setIntroCompleted(true)} />
      )}
      {!((!launchChecked || launchGateBlocking) && activeRoute !== 'admin') && (
        <>
          {/* Desktop Slide Bar */}
      <aside
        className={`hidden lg:flex lg:flex-col lg:w-72 lg:fixed lg:inset-y-0 bg-[#F5F3EB] dark:bg-[#0F1624] border-r border-[#DFDCD2] dark:border-[#1E2638] z-30 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="color-divider shrink-0">
          <span />
          <span />
          <span />
          <span />
        </div>
        <div className="h-16 px-5 flex items-center justify-between gap-2 border-b border-[#DFDCD2] dark:border-[#1E2638] shrink-0">
          <button
            type="button"
            onClick={() => handleNavigate('dashboard')}
            className="flex items-center gap-3 text-left min-w-0"
          >
            <BrandMark className="w-12 h-9 shrink-0 shadow-xs" />
            <div className="min-w-0">
              <div className="font-ui-sans text-[14px] font-bold tracking-tight text-[#141824] dark:text-[#F5F3EB] whitespace-nowrap">
                GDG SVREC
              </div>
              <div className="font-ui-sans text-[11px] text-[#5C606B] dark:text-[#9CA3AF] whitespace-nowrap">
                Nandyal · AP-518502
              </div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="p-1.5 rounded-full text-[#5C606B] hover:text-[#141824] dark:text-[#9CA3AF] dark:hover:text-[#F5F3EB] hover:bg-white/60 dark:hover:bg-[#172033] transition-colors shrink-0"
            aria-label="Hide slide bar"
            title="Hide slide bar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Main navigation">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`relative w-full flex items-center gap-3 px-4 py-2.5 rounded-full text-[13px] font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'text-white'
                    : 'text-[#5C606B] dark:text-[#9CA3AF] hover:bg-white/60 dark:hover:bg-[#172033] hover:text-[#141824] dark:hover:text-[#F5F3EB]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="desktop-nav-pill"
                    transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                    className="absolute inset-0 rounded-full bg-[#1D5CE5] shadow-xs"
                  />
                )}
                <Icon
                  className={`relative z-10 w-4 h-4 shrink-0 ${
                    active ? 'text-white' : 'text-[#5C606B] dark:text-[#9CA3AF]'
                  }`}
                />
                <span className="relative z-10 truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Account Footer */}
        <div className="p-4 border-t border-[#DFDCD2] dark:border-[#1E2638] space-y-3 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-full bg-white dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] flex items-center justify-center font-sans text-xs font-semibold text-[#141824] dark:text-[#F5F3EB] shrink-0">
                {user ? getInitials(user.name) : 'GV'}
              </div>
              <div className="min-w-0">
                <div
                  title={user ? user.name : 'Student Visitor'}
                  className="font-ui-sans text-[13px] font-medium text-[#141824] dark:text-[#F5F3EB] truncate"
                >
                  {user ? user.name : 'Student Visitor'}
                </div>
                <div
                  title={user ? `${roleBadgeLabel} · ${user.domain}` : 'Events & Community'}
                  className="font-ui-sans text-xs text-[#5C606B] dark:text-[#9CA3AF] truncate"
                >
                  {user ? `${roleBadgeLabel} · ${user.domain}` : 'Events & Community'}
                </div>
              </div>
            </div>

            {user ? (
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => openAuthPortal('change-password')}
                  className="p-2 rounded-full text-[#5C606B] hover:text-[#1D5CE5] dark:text-[#9CA3AF] dark:hover:text-[#60A5FA] hover:bg-white/70 dark:hover:bg-[#172033] transition-colors"
                  aria-label="Change password"
                  title="Change Password"
                >
                  <KeyRound className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="p-2 rounded-full text-[#5C606B] hover:text-[#EA4335] dark:text-[#9CA3AF] dark:hover:text-[#EA4335] hover:bg-white/70 dark:hover:bg-[#172033] transition-colors"
                  aria-label="Sign out"
                  title="Sign Out"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => openAuthPortal('login')}
                className="p-2 rounded-full text-[#5C606B] hover:text-[#1D5CE5] dark:text-[#9CA3AF] dark:hover:text-[#60A5FA] hover:bg-white/70 dark:hover:bg-[#172033] transition-colors shrink-0"
                aria-label="Sign in or register"
                title="Sign In / Register"
              >
                <LogIn className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Mobile Slide-Over Navigation Drawer */}
      <AnimatePresence>
        {mobileNavOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileNavOpen(false)}
              className="fixed inset-0 bg-[#0F1624]/70 backdrop-blur-xs"
            />
            <motion.aside
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="relative w-72 max-w-[85vw] bg-[#F5F3EB] dark:bg-[#0F1624] border-r border-[#DFDCD2] dark:border-[#1E2638] flex flex-col h-full z-10"
            >
              <div className="color-divider shrink-0">
                <span />
                <span />
                <span />
                <span />
              </div>
              <div className="h-16 px-5 flex items-center justify-between border-b border-[#DFDCD2] dark:border-[#1E2638]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <BrandMark className="w-11 h-8 shrink-0 shadow-xs" />
                  <span className="font-sans text-[13px] font-semibold text-[#141824] dark:text-[#F5F3EB] truncate">
                    GDG on Campus · SVREC
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  className="p-2 rounded-full text-[#5C606B] hover:text-[#141824] dark:hover:text-[#F5F3EB]"
                  aria-label="Close navigation menu"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
                {visibleNavItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeRoute === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNavigate(item.id)}
                      className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-full text-[13px] font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#1D5CE5] text-white'
                          : 'text-[#5C606B] dark:text-[#9CA3AF] hover:bg-white/60 dark:hover:bg-[#172033]'
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          active ? 'text-white' : 'text-[#5C606B]'
                        }`}
                      />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>

              <div className="p-4 border-t border-[#DFDCD2] dark:border-[#1E2638] space-y-2.5">
                {user ? (
                  <>
                    <div className="text-xs">
                      <div className="font-semibold text-[#141824] dark:text-[#F5F3EB] truncate">
                        {user.name}
                      </div>
                      <div className="text-[#5C606B] dark:text-[#9CA3AF] truncate">
                        {roleBadgeLabel} · {user.domain}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setMobileNavOpen(false);
                          openAuthPortal('change-password');
                        }}
                        className="flex-1 py-2 px-3 rounded-full border border-[#DFDCD2] dark:border-[#1E2638] bg-white dark:bg-[#0B101B] text-[#141824] dark:text-[#F5F3EB] text-xs font-medium"
                      >
                        Change Password
                      </button>
                      <button
                        type="button"
                        onClick={handleSignOut}
                        className="py-2 px-3 rounded-full border border-[#DFDCD2] dark:border-[#1E2638] bg-white dark:bg-[#0B101B] text-[#EA4335] text-xs font-medium"
                      >
                        Sign Out
                      </button>
                    </div>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileNavOpen(false);
                      openAuthPortal('login');
                    }}
                    className="w-full py-2.5 px-4 rounded-full bg-[#1D5CE5] text-white text-[13px] font-medium"
                  >
                    Sign In / Register
                  </button>
                )}
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div
        className={`flex-1 ${
          sidebarOpen ? 'lg:pl-72' : 'lg:pl-0'
        } transition-[padding] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] flex flex-col min-w-0`}
      >
        {/* Top 4-Color Accent Bar */}
        <div className="color-divider">
          <span />
          <span />
          <span />
          <span />
        </div>

        {/* Clean One-Line Editorial Top Header */}
        <header className="sticky top-0 z-20 h-16 bg-[#F5F3EB]/95 dark:bg-[#0B101B]/95 backdrop-blur-md border-b border-[#DFDCD2] dark:border-[#1E2638] px-4 sm:px-8 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-1.5 -ml-1 rounded-full text-[#141824] dark:text-[#F5F3EB] hover:bg-white/60 dark:hover:bg-[#172033]"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setSidebarOpen((open) => !open)}
              className="hidden lg:inline-flex p-1.5 -ml-1 rounded-full text-[#141824] dark:text-[#F5F3EB] hover:bg-white/60 dark:hover:bg-[#172033] transition-colors"
              aria-label={sidebarOpen ? 'Close slide bar' : 'Open slide bar'}
              title={sidebarOpen ? 'Close slide bar' : 'Open slide bar'}
            >
              <Menu className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('dashboard')}
              className="flex items-center gap-2.5 min-w-0"
            >
              <BrandMark
                className={`w-11 h-8 shrink-0 shadow-xs ${sidebarOpen ? 'lg:hidden' : ''}`}
              />
              <span className="font-sans font-medium text-sm text-[#141824] dark:text-[#F5F3EB] truncate lg:hidden">
                GDG on Campus · SVREC
              </span>
              {!sidebarOpen && (
                <>
                  <span className="hidden lg:inline text-[11px] font-semibold uppercase tracking-[0.12em] text-[#5C606B] dark:text-[#9CA3AF]">
                    GDG on Campus · SVREC
                  </span>
                  <span className="hidden lg:inline text-[#DFDCD2] dark:text-[#1E2638]">/</span>
                </>
              )}
              <span className="hidden lg:inline font-serif text-base text-[#141824] dark:text-[#F5F3EB] truncate">
                {currentNavLabel}
              </span>
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              className="p-2 rounded-full border border-[#DFDCD2] dark:border-[#1E2638] bg-white/80 dark:bg-[#0F1624] text-[#141824] dark:text-[#F5F3EB] hover:border-[#1D5CE5]/50 transition-colors"
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              title={darkMode ? 'Light Mode' : 'Dark Mode'}
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <motion.button
              type="button"
              whileHover={{ scale: 1.03, y: -1 }}
              whileTap={{ scale: 0.96 }}
              onClick={() => openAuthPortal(user ? 'change-password' : 'login')}
              className="btn-sheen inline-flex items-center gap-1.5 px-4 py-1.5 sm:px-4.5 sm:py-2 rounded-full bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-[12px] font-medium whitespace-nowrap shrink-0"
            >
              <span>
                {user ? `${roleBadgeLabel}: ${user.name.split(' ')[0]}` : 'Sign In'}
              </span>
            </motion.button>
          </div>
        </header>

        {/* Compact Mobile Quick-Tab Strip */}
        <nav
          aria-label="Quick mobile navigation"
          className="lg:hidden bg-[#F5F3EB] dark:bg-[#0F1624] border-b border-[#DFDCD2] dark:border-[#1E2638] px-3 py-2 flex items-center gap-1.5 overflow-x-auto"
        >
          {visibleNavItems.map((item) => {
            const active = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`relative px-3.5 py-1.5 rounded-full text-[12px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'text-white'
                    : 'bg-white/80 dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#5C606B] dark:text-[#9CA3AF]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="mobile-nav-pill"
                    transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                    className="absolute inset-0 rounded-full bg-[#1D5CE5]"
                  />
                )}
                <span className="relative z-10">{item.shortLabel}</span>
              </button>
            );
          })}
        </nav>

        {/* Main Viewport */}
        <main className="flex-1 w-full max-w-[1120px] mx-auto px-4 sm:px-8 py-8 sm:py-10">
          <AnimatePresence mode="wait">
            <motion.div
              key={`${introCompleted ? 'entered' : 'intro'}-${activeRoute}-${selectedEventId ?? ''}`}
              initial={{ opacity: 0, y: 22, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.992 }}
              transition={{ duration: introCompleted ? 0.52 : 0.34, ease: [0.19, 1, 0.22, 1] }}
              className="will-change-transform"
            >
              {activeRoute === 'dashboard' && (
                <DashboardView
                  user={user}
                  onNavigate={handleNavigate}
                  onOpenAuth={() => setAuthModalOpen(true)}
                  onNotify={notify}
                />
              )}

              {activeRoute === 'members' && (
                <MembersView user={user} onNotify={notify} />
              )}

              {activeRoute === 'gallery' && <GalleryView user={user} onNotify={notify} />}

              {activeRoute === 'events' && (
                <EventsView
                  user={user}
                  selectedEventId={selectedEventId}
                  onNotify={notify}
                />
              )}

              {isRouteDenied && sessionChecked && (
                <div className="bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-[18px] p-10 max-w-lg mx-auto text-center space-y-4">
                  <div className="eyebrow">Restricted Access</div>
                  <h1 className="font-serif text-2xl text-[#141824] dark:text-[#F5F3EB]">
                    Enabled GDG ON CAMPUS-SVREC Team Access Only
                  </h1>
                  <p className="text-sm text-[#5C606B] dark:text-[#9CA3AF]">
                    {user
                      ? 'This internal section is restricted to Organizers, Core Team, and Associate Team members enabled by the Chapter Admin in Firebase.'
                      : 'This internal section is reserved for Admin-enabled GDG ON CAMPUS-SVREC Organizers, Core Team, and Associate Team members. Sign in to continue.'}
                  </p>
                  <div className="flex items-center justify-center gap-3 pt-1">
                    {!user && (
                      <button
                        type="button"
                        onClick={() => setAuthModalOpen(true)}
                        className="px-5 py-2.5 rounded-full bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-xs font-medium transition-all"
                      >
                        Sign In
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleNavigate('events')}
                      className="px-5 py-2.5 rounded-full bg-white dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-xs font-medium text-[#141824] dark:text-[#F5F3EB]"
                    >
                      Browse Campus Events
                    </button>
                  </div>
                </div>
              )}

              {activeRoute === 'tasks' && hasWorkAccess && (
                <TasksView
                  user={user}
                  hasAccess={hasWorkAccess}
                  onOpenAuth={() => setAuthModalOpen(true)}
                  onNotify={notify}
                />
              )}
              {activeRoute === 'meetings' && hasMeetingsAccess && (
                <MeetingsView
                  user={user}
                  hasAccess={hasMeetingsAccess}
                  onOpenAuth={() => setAuthModalOpen(true)}
                  onNotify={notify}
                />
              )}
              {activeRoute === 'calendar' && isEligibleTeamRole && (
                <CalendarView
                  user={user}
                  onNotify={notify}
                />
              )}

              {activeRoute === 'admin' && (
                <AdminPanelView user={user} onNotify={notify} />
              )}

              {activeRoute === 'not-found' && (
                <div className="bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-[18px] p-10 sm:p-14 max-w-xl mx-auto text-center space-y-4">
                  <div className="font-mono text-3xl font-bold text-[#1D5CE5]">404</div>
                  <h1 className="font-serif text-3xl text-[#141824] dark:text-[#F5F3EB]">
                    Page Not Found
                  </h1>
                  <p className="text-sm text-[#5C606B] dark:text-[#9CA3AF]">
                    We couldn&apos;t find the page you were looking for. It may have moved or the
                    link may have a typo.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => handleNavigate('dashboard')}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-xs font-medium transition-all"
                    >
                      <Home className="w-4 h-4" />
                      <span>Back to Home</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNavigate('events')}
                      className="px-5 py-2.5 rounded-full bg-white dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-xs font-medium text-[#141824] dark:text-[#F5F3EB] hover:border-[#1D5CE5]/50"
                    >
                      Browse Events
                    </button>
                  </div>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </main>

        {/* Editorial 4-Color Divider + Footer */}
        <div className="color-divider">
          <span />
          <span />
          <span />
          <span />
        </div>
        <footer className="bg-[#F5F3EB] dark:bg-[#0F1624] px-4 sm:px-8 py-8 text-[13px] text-[#5C606B] dark:text-[#9CA3AF]">
          <div className="max-w-[1120px] mx-auto space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="space-y-2">
                <div className="flex items-center gap-2.5">
                  <BrandMark className="w-11 h-8 shrink-0 shadow-xs" />
                  <span className="font-sans font-medium text-sm text-[#141824] dark:text-[#F5F3EB]">
                    GDG on Campus · SVREC
                  </span>
                </div>
                <p className="text-[13px] leading-relaxed">
                  Student-led developer community at SVR Engineering College, Ayyaluru, Nandyal,
                  AP-518502 in collaboration with the Career Development Centre (CDC). Open to
                  students from every engineering branch.
                </p>
              </div>

              <div className="space-y-2">
                <div className="font-semibold text-[11px] uppercase tracking-[0.1em] text-[#141824] dark:text-[#F5F3EB]">
                  Contact &amp; Collaboration
                </div>
                <div className="space-y-1">
                  <div>
                    <a
                      href="mailto:gdg@svrec.ac.in"
                      className="inline-flex items-center gap-1.5 text-[#141824] dark:text-[#F5F3EB] hover:text-[#1D5CE5]"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      <span>Chapter Desk: gdg@svrec.ac.in</span>
                    </a>
                  </div>
                  <div className="text-xs text-[#5C606B] dark:text-[#9CA3AF]">
                    Faculty Advisor &amp; Career Development Centre (CDC) Office — SVREC Main
                    Block, Nandyal, AP-518502
                  </div>
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="font-semibold text-[11px] uppercase tracking-[0.1em] text-[#141824] dark:text-[#F5F3EB]">
                  Official Links &amp; Policies
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <a
                    href="https://www.instagram.com/gdg_oncampus_svrec?dmpr=MTg2OXBkc2d5MzRyNw=="
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="GDG ON CAMPUS-SVREC on Instagram"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB] hover:border-[#E1306C] transition-colors"
                  >
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <defs>
                        <linearGradient id="ig-grad" x1="0%" y1="100%" x2="100%" y2="0%">
                          <stop offset="0%" stopColor="#FD5949" />
                          <stop offset="50%" stopColor="#D6249F" />
                          <stop offset="100%" stopColor="#285AEB" />
                        </linearGradient>
                      </defs>
                      <rect width="20" height="20" x="2" y="2" rx="5" fill="url(#ig-grad)" />
                      <circle cx="12" cy="12" r="4" fill="none" stroke="#FFFFFF" strokeWidth="1.8" />
                      <circle cx="17.2" cy="6.8" r="1.2" fill="#FFFFFF" />
                    </svg>
                    <span>Instagram</span>
                  </a>
                  <a
                    href="https://www.linkedin.com/in/svrec-gdg-oncampus-6b2a7644a"
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="GDG ON CAMPUS-SVREC on LinkedIn"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB] hover:border-[#0A66C2] transition-colors"
                  >
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <rect width="20" height="20" x="2" y="2" rx="3" fill="#0A66C2" />
                      <path
                        fill="#FFFFFF"
                        d="M7.5 10.2h2.1v6.8H7.5zm1.05-3.4a1.22 1.22 0 1 1 0 2.44 1.22 1.22 0 0 1 0-2.44zM11.1 10.2h2v.93h.03a2.2 2.2 0 0 1 1.98-1.09c2.12 0 2.51 1.39 2.51 3.2V17h-2.1v-3.32c0-.79-.01-1.81-1.1-1.81-1.1 0-1.27.86-1.27 1.75V17h-2.1v-6.8z"
                      />
                    </svg>
                    <span>LinkedIn</span>
                  </a>
                  <a
                    href="https://x.com/gdsc_svrec"
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="GDG ON CAMPUS-SVREC on X (Twitter)"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB] hover:border-[#141824] dark:hover:border-white transition-colors"
                  >
                    <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                    </svg>
                    <span>Twitter / X</span>
                  </a>
                  <a
                    href="https://www.facebook.com/share/1cWCx7RaUo/"
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="GDG ON CAMPUS-SVREC on Facebook"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB] hover:border-[#1877F2] transition-colors"
                  >
                    <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <circle cx="12" cy="12" r="10" fill="#1877F2" />
                      <path
                        fill="#FFFFFF"
                        d="M13.5 19v-6.2h2.08l.31-2.42H13.5V8.84c0-.7.2-1.18 1.2-1.18h1.28V5.5c-.22-.03-.98-.1-1.87-.1-1.85 0-3.11 1.13-3.11 3.2v1.78H8.9v2.42H11V19h2.5z"
                      />
                    </svg>
                    <span>Facebook</span>
                  </a>
                  <a
                    href="https://gdg.community.dev/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[#1D5CE5] font-semibold hover:underline"
                  >
                    <span>GDG Chapter</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  <button
                    type="button"
                    onClick={() => setCocModalOpen(true)}
                    className="px-2.5 py-1.5 text-[#141824] dark:text-[#F5F3EB] font-medium hover:text-[#1D5CE5] underline-offset-2 hover:underline"
                  >
                    Code of Conduct
                  </button>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-[#DFDCD2] dark:border-[#1E2638] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] uppercase tracking-[0.08em] text-[#5C606B] dark:text-[#9CA3AF]">
              <span>
                GDG ON CAMPUS · SVREC, NANDYAL — INDEPENDENT STUDENT GROUP
              </span>
              <span className="shrink-0 font-mono tabular-nums">GDG ON CAMPUS-SVREC · 2026–27</span>
            </div>
          </div>
        </footer>
      </div>

      {/* Sign In, Registration, Password Recovery & Change Password Portal */}
      <AuthModal
        isOpen={authModalOpen}
        initialTab={authModalTab}
        onClose={() => setAuthModalOpen(false)}
        currentUser={user}
        onNotify={notify}
        onAuthChange={(nextUser, msg) => {
          setUser(nextUser);
          const nextEligible = Boolean(
            nextUser &&
              (nextUser.role === 'admin' ||
                nextUser.title === 'Organizer' ||
                nextUser.title === 'Core Member' ||
                nextUser.title === 'Associate Team')
          );
          const nextHasWork = Boolean(
            nextUser && (nextUser.role === 'admin' || (nextEligible && nextUser.workHubAccess))
          );
          const nextHasMeetings = Boolean(
            nextUser && (nextUser.role === 'admin' || (nextEligible && nextUser.meetingsAccess))
          );
          if (!nextUser) {
            setFbPerms(null);
            if (
              activeRoute === 'admin' ||
              activeRoute === 'tasks' ||
              activeRoute === 'meetings'
            ) {
              window.history.pushState({}, '', '/');
              setActiveRoute('dashboard');
            }
          } else if (nextUser.role === 'admin') {
            window.history.pushState({}, '', '/admin');
            setActiveRoute('admin');
          } else if (activeRoute === 'admin') {
            window.history.pushState({}, '', '/');
            setActiveRoute('dashboard');
          } else if (
            (activeRoute === 'tasks' && !nextHasWork) ||
            (activeRoute === 'meetings' && !nextHasMeetings)
          ) {
            window.history.pushState({}, '', '/');
            setActiveRoute('dashboard');
          }
          notify(msg);
        }}
      />

      {/* Community Code of Conduct Modal */}
      <CodeOfConductModal
        isOpen={cocModalOpen}
        onClose={() => setCocModalOpen(false)}
      />
        </>
      )}

      {/* Clean Toast Feedback */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.16 }}
            role="status"
            className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-lg border shadow-lg text-[13px] font-medium max-w-sm ${
              toast.tone === 'error'
                ? 'bg-white dark:bg-[#121217] border-[#EA4335]/50 text-[#EA4335]'
                : 'bg-white dark:bg-[#121217] border-[#E5E7EB] dark:border-[#272730] text-[#111827] dark:text-[#F4F4F5]'
            }`}
          >
            {toast.message}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
