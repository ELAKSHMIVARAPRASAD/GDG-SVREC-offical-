import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PartyPopper, Rocket, Sparkles, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { apiRequest } from '../lib/api';
import type { LaunchState } from '../types';
import { EDITORIAL_EASE } from './MotionPrimitives';
import { GdgVectorLogo } from './BrandMark';

const CELEBRATED_KEY = 'gdg_svrec_launch_celebrated_at';
const INTRO_FOR_LAUNCH_KEY = 'gdg_svrec_intro_played_for_launch';
const GOOGLE_COLORS = ['#1D5CE5', '#EA4335', '#FABB05', '#34A853', '#60A5FA', '#FFFFFF'];

interface ConfettiPiece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  color: string;
  rotation: number;
  vRot: number;
  alpha: number;
  wobble: number;
}

interface FireworkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  radius: number;
  alpha: number;
  decay: number;
}

function formatCountdown(ms: number): { days: number; hours: string; minutes: string; seconds: string } {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  return {
    days,
    hours: String(hours).padStart(2, '0'),
    minutes: String(minutes).padStart(2, '0'),
    seconds: String(seconds).padStart(2, '0'),
  };
}

export function LaunchCelebrationOverlay({
  isAdmin = false,
  isAdminRoute = false,
  onLaunchGateChange,
  onLaunchChecked,
  onPlayIntroAfterBlast,
}: {
  isAdmin?: boolean;
  isAdminRoute?: boolean;
  onLaunchGateChange?: (blocked: boolean) => void;
  onLaunchChecked?: () => void;
  onPlayIntroAfterBlast?: () => void;
}) {
  const [launch, setLaunch] = useState<LaunchState | null>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [remainingMs, setRemainingMs] = useState<number>(0);
  const [celebrating, setCelebrating] = useState(false);
  const [postBlastHold, setPostBlastHold] = useState(false);
  const [showLaunchedBanner, setShowLaunchedBanner] = useState(false);
  const [adminMinimized, setAdminMinimized] = useState(isAdmin && isAdminRoute);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const prevStatusRef = useRef<LaunchState['status'] | null>(null);
  const notifiedCheckedRef = useRef(false);
  const lastBlastAtRef = useRef<number>(0);

  useEffect(() => {
    setAdminMinimized(isAdmin && isAdminRoute);
  }, [isAdmin, isAdminRoute]);

  const triggerBlast = useCallback(
    (launchedAt?: string | null, playIntroAfter = false) => {
      const nowMs = Date.now();
      if (nowMs - lastBlastAtRef.current < 5000) {
        return;
      }
      lastBlastAtRef.current = nowMs;
      if (launchedAt) {
        try {
          window.sessionStorage.setItem(CELEBRATED_KEY, launchedAt);
        } catch {
          // ignore
        }
      }
      setCelebrating(true);
      setShowLaunchedBanner(true);
      if (playIntroAfter) {
        setPostBlastHold(true);
        try {
          window.sessionStorage.removeItem('gdg_svrec_intro_seen');
        } catch {
          // ignore
        }
        window.setTimeout(() => {
          setPostBlastHold(false);
          onPlayIntroAfterBlast?.();
        }, 3200);
      }
    },
    [onPlayIntroAfterBlast]
  );

  const fetchLaunch = useCallback(async () => {
    try {
      const res = await apiRequest<{ launchState: LaunchState; serverTime: string }>(
        `/api/launch?t=${Date.now()}`,
        { cache: 'no-store' }
      );
      const serverMs = Date.parse(res.serverTime);
      if (Number.isFinite(serverMs)) {
        setClockOffsetMs(serverMs - Date.now());
      }
      const next = res.launchState;
      setLaunch(next);

      if (next.status === 'launched' && next.launchedAt) {
        let alreadySeen = '';
        let introPlayedFor = '';
        try {
          alreadySeen = window.sessionStorage.getItem(CELEBRATED_KEY) || '';
          introPlayedFor = window.localStorage.getItem(INTRO_FOR_LAUNCH_KEY) || '';
        } catch {
          // ignore
        }
        const launchedAgeMs = Date.now() + (Number.isFinite(serverMs) ? serverMs - Date.now() : 0) - Date.parse(next.launchedAt);
        const withinFreshWindow = Number.isFinite(launchedAgeMs) && launchedAgeMs < 120_000;
        // Celebrate if we transitioned from counting -> launched OR launched within last 2 minutes and not yet celebrated
        if (
          (alreadySeen !== next.launchedAt || introPlayedFor !== next.launchedAt) &&
          (prevStatusRef.current === 'counting' || withinFreshWindow)
        ) {
          try {
            window.localStorage.setItem(INTRO_FOR_LAUNCH_KEY, next.launchedAt);
            window.sessionStorage.removeItem('gdg_svrec_intro_seen');
          } catch {
            // ignore
          }
          triggerBlast(next.launchedAt, true);
        }
      } else if (next.status === 'counting') {
        try {
          window.sessionStorage.removeItem('gdg_svrec_intro_seen');
          window.localStorage.removeItem(INTRO_FOR_LAUNCH_KEY);
        } catch {
          // ignore
        }
      } else if (next.status === 'idle') {
        setCelebrating(false);
        setShowLaunchedBanner(false);
      }
      prevStatusRef.current = next.status;
      if (!notifiedCheckedRef.current) {
        notifiedCheckedRef.current = true;
        onLaunchChecked?.();
      }
    } catch {
      window.setTimeout(() => {
        void fetchLaunch();
      }, 1000);
    }
  }, [triggerBlast, onLaunchChecked, isAdminRoute]);

  useEffect(() => {
    void fetchLaunch();
    const onCustomUpdate = (e: Event) => {
      const detail = (e as CustomEvent<LaunchState>).detail;
      if (detail) {
        setLaunch(detail);
        if (detail.status === 'counting') {
          setAdminMinimized(false);
          try {
            window.sessionStorage.removeItem('gdg_svrec_intro_seen');
            window.localStorage.removeItem(INTRO_FOR_LAUNCH_KEY);
          } catch {
            // ignore
          }
        } else if (detail.status === 'launched' && detail.launchedAt) {
          setAdminMinimized(false);
          try {
            window.localStorage.setItem(INTRO_FOR_LAUNCH_KEY, detail.launchedAt);
            window.sessionStorage.removeItem('gdg_svrec_intro_seen');
          } catch {
            // ignore
          }
          triggerBlast(detail.launchedAt, true);
        } else if (detail.status === 'idle') {
          setCelebrating(false);
          setPostBlastHold(false);
          setShowLaunchedBanner(false);
        }
        prevStatusRef.current = detail.status;
      } else {
        void fetchLaunch();
      }
    };
    const onPreviewGate = () => setAdminMinimized(false);
    window.addEventListener('gdg:launch-updated', onCustomUpdate);
    window.addEventListener('gdg:preview-visitor-gate', onPreviewGate);
    return () => {
      window.removeEventListener('gdg:launch-updated', onCustomUpdate);
      window.removeEventListener('gdg:preview-visitor-gate', onPreviewGate);
    };
  }, [fetchLaunch, triggerBlast]);

  // Poll interval adapts to current status
  useEffect(() => {
    const intervalMs =
      launch?.status === 'counting' ? 1500 : launch?.status === 'idle' ? 4000 : 12000;
    const id = window.setInterval(() => {
      void fetchLaunch();
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [launch?.status, fetchLaunch]);

  // Live 250ms countdown ticker
  useEffect(() => {
    if (launch?.status !== 'counting' || !launch.targetAt) {
      setRemainingMs(0);
      return;
    }
    const targetMs = Date.parse(launch.targetAt);
    const tick = () => {
      const nowSynced = Date.now() + clockOffsetMs;
      const diff = targetMs - nowSynced;
      if (diff <= 0) {
        setRemainingMs(0);
        const stamped = launch.targetAt || new Date().toISOString();
        setLaunch((prev) =>
          prev ? { ...prev, status: 'launched', launchedAt: stamped } : prev
        );
        prevStatusRef.current = 'launched';
        triggerBlast(stamped, true);
        void fetchLaunch();
      } else {
        setRemainingMs(diff);
      }
    };
    tick();
    const id = window.setInterval(tick, 200);
    return () => window.clearInterval(id);
  }, [launch?.status, launch?.targetAt, clockOffsetMs, triggerBlast, fetchLaunch, isAdminRoute]);

  // Auto-hide launched banner after 10 seconds
  useEffect(() => {
    if (!showLaunchedBanner) return;
    const t = window.setTimeout(() => setShowLaunchedBanner(false), 10_000);
    return () => window.clearTimeout(t);
  }, [showLaunchedBanner]);

  // Full-screen Canvas Fireworks + Paper Confetti Blast
  useEffect(() => {
    if (!celebrating) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const confetti: ConfettiPiece[] = [];
    const particles: FireworkParticle[] = [];

    const spawnPaperBlast = (originX: number, originY: number, dirX: number, count: number) => {
      for (let i = 0; i < count; i++) {
        const angle = (Math.random() - 0.5) * 1.1 + (dirX > 0 ? -0.55 : dirX < 0 ? -2.59 : -Math.PI / 2);
        const speed = 7 + Math.random() * 11;
        confetti.push({
          x: originX,
          y: originY,
          vx: Math.cos(angle) * speed + dirX * 2,
          vy: Math.sin(angle) * speed - 3,
          w: 7 + Math.random() * 7,
          h: 4 + Math.random() * 5,
          color: GOOGLE_COLORS[Math.floor(Math.random() * (GOOGLE_COLORS.length - 1))],
          rotation: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 0.28,
          alpha: 1,
          wobble: Math.random() * 10,
        });
      }
    };

    const spawnFireworkBurst = (cx: number, cy: number, count = 48) => {
      const baseColor = GOOGLE_COLORS[Math.floor(Math.random() * (GOOGLE_COLORS.length - 1))];
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.16;
        const speed = 2.2 + Math.random() * 5.8;
        particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          color: i % 4 === 0 ? '#FFFFFF' : baseColor,
          radius: 1.8 + Math.random() * 2.2,
          alpha: 1,
          decay: 0.012 + Math.random() * 0.01,
        });
      }
    };

    // Initial grand paper blasts from bottom-left, bottom-right, and top-center
    spawnPaperBlast(40, canvas.height - 20, 1, 75);
    spawnPaperBlast(canvas.width - 40, canvas.height - 20, -1, 75);
    spawnPaperBlast(canvas.width / 2, 20, 0, 50);

    // Staggered firework bursts over the first 5 seconds
    const burstTimers: number[] = [];
    const burstOffsets = [0, 350, 750, 1250, 1850, 2500, 3200, 4000, 4800];
    burstOffsets.forEach((delay, idx) => {
      const t = window.setTimeout(() => {
        const x = canvas.width * (0.18 + Math.random() * 0.64);
        const y = canvas.height * (0.16 + Math.random() * 0.36);
        spawnFireworkBurst(x, y, 44);
        if (idx % 3 === 1) {
          spawnPaperBlast(canvas.width * 0.15, canvas.height - 10, 0.7, 35);
          spawnPaperBlast(canvas.width * 0.85, canvas.height - 10, -0.7, 35);
        }
      }, delay);
      burstTimers.push(t);
    });

    const stopTimer = window.setTimeout(() => {
      setCelebrating(false);
    }, 8200);

    let rafId = 0;
    const render = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.065; // gravity
        p.vx *= 0.985;
        p.alpha -= p.decay;
        if (p.alpha <= 0) {
          particles.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      for (let i = confetti.length - 1; i >= 0; i--) {
        const c = confetti[i];
        c.wobble += 0.08;
        c.x += c.vx + Math.sin(c.wobble) * 0.9;
        c.y += c.vy;
        c.vy += 0.18; // paper gravity
        c.vx *= 0.99;
        c.rotation += c.vRot;
        if (c.y > canvas.height + 30) {
          confetti.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.rotate(c.rotation);
        ctx.scale(1, Math.cos(c.wobble));
        ctx.fillStyle = c.color;
        ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
        ctx.restore();
      }

      rafId = window.requestAnimationFrame(render);
    };
    rafId = window.requestAnimationFrame(render);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      burstTimers.forEach((t) => window.clearTimeout(t));
      window.clearTimeout(stopTimer);
    };
  }, [celebrating]);

  // Lock background page scroll while full-screen Launch Gate is active for visitors
  const showFullScreenGate =
    (launch?.status === 'counting' || postBlastHold) && (!isAdmin || !adminMinimized || postBlastHold);

  useEffect(() => {
    onLaunchGateChange?.(Boolean(showFullScreenGate));
  }, [showFullScreenGate, onLaunchGateChange]);

  useEffect(() => {
    if (!showFullScreenGate) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [showFullScreenGate]);

  if (typeof document === 'undefined') return null;

  const { days, hours, minutes, seconds } = formatCountdown(remainingMs);
  const isFinalTen = launch?.status === 'counting' && remainingMs <= 10_500;

  return createPortal(
    <>
      {/* Full-Screen Fireworks & Paper Confetti Canvas */}
      {celebrating && (
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="fixed inset-0 z-[125] pointer-events-none w-full h-full"
        />
      )}

      {/* Full-Screen Launch Gate Curtain (Blocks website access until countdown completes & fireworks blast) */}
      <AnimatePresence>
        {showFullScreenGate && launch && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, scale: 1.03 }}
            transition={{ duration: 0.65, ease: EDITORIAL_EASE }}
            className="fixed inset-0 z-[115] bg-[#0B101B] text-[#F5F3EB] flex flex-col items-center justify-center p-6 overflow-hidden select-none touch-none font-ui-sans"
            role="dialog"
            aria-modal="true"
            aria-label="Website Launch Countdown"
          >
            {/* Top 4-color accent bar */}
            <div className="color-divider fixed top-0 left-0 right-0">
              <span />
              <span />
              <span />
              <span />
            </div>

            {/* Ambient glow orbs */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 -left-24 w-80 h-80 rounded-full bg-[#1D5CE5]/20 blur-3xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-24 -right-24 w-80 h-80 rounded-full bg-[#34A853]/15 blur-3xl"
            />

            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, ease: EDITORIAL_EASE }}
              className="relative z-10 w-full max-w-2xl text-center space-y-7"
            >
              <div className="flex flex-col items-center gap-3">
                <div className="w-24 h-16 rounded-2xl bg-white p-2.5 shadow-2xl ring-2 ring-white/25 flex items-center justify-center">
                  <GdgVectorLogo className="w-full h-full" />
                </div>
                <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#60A5FA]">
                  GDG ON CAMPUS · SVREC, NANDYAL
                </div>
              </div>

              <div className="space-y-2">
                <h1 className="font-serif text-3xl sm:text-5xl font-bold text-white leading-tight">
                  {postBlastHold ? 'We Are Live!' : launch.title}
                </h1>
                {launch.subtitle && (
                  <p className="text-sm sm:text-base text-[#9CA3AF] max-w-xl mx-auto">
                    {postBlastHold
                      ? 'Launching GDG ON CAMPUS-SVREC — Welcome!'
                      : launch.subtitle}
                  </p>
                )}
              </div>

              {/* Big Countdown Clock */}
              <div className="flex items-center justify-center gap-1.5 sm:gap-4 font-mono tabular-nums">
                {days > 0 && (
                  <div className="w-[62px] sm:w-[96px] py-3 sm:py-4 rounded-xl sm:rounded-2xl bg-white/[0.06] border border-white/15 backdrop-blur-md">
                    <div className="text-2xl sm:text-5xl font-bold text-white">{days}</div>
                    <div className="text-[9px] sm:text-[10px] uppercase tracking-[0.14em] text-[#9CA3AF] mt-1">
                      Days
                    </div>
                  </div>
                )}
                <div className="w-[62px] sm:w-[96px] py-3 sm:py-4 rounded-xl sm:rounded-2xl bg-white/[0.06] border border-white/15 backdrop-blur-md">
                  <div className="text-2xl sm:text-5xl font-bold text-white">{hours}</div>
                  <div className="text-[9px] sm:text-[10px] uppercase tracking-[0.14em] text-[#9CA3AF] mt-1">
                    Hours
                  </div>
                </div>
                <span className="text-xl sm:text-4xl font-bold text-white/40">:</span>
                <div className="w-[62px] sm:w-[96px] py-3 sm:py-4 rounded-xl sm:rounded-2xl bg-white/[0.06] border border-white/15 backdrop-blur-md">
                  <div className="text-2xl sm:text-5xl font-bold text-white">{minutes}</div>
                  <div className="text-[9px] sm:text-[10px] uppercase tracking-[0.14em] text-[#9CA3AF] mt-1">
                    Mins
                  </div>
                </div>
                <span className="text-xl sm:text-4xl font-bold text-white/40">:</span>
                <div
                  className={`w-[62px] sm:w-[96px] py-3 sm:py-4 rounded-xl sm:rounded-2xl border backdrop-blur-md transition-colors ${
                    isFinalTen
                      ? 'bg-[#EA4335]/25 border-[#EA4335] ring-2 ring-[#EA4335]/40'
                      : 'bg-[#1D5CE5]/25 border-[#1D5CE5]/60'
                  }`}
                >
                  <div className="text-2xl sm:text-5xl font-bold text-white">{seconds}</div>
                  <div className="text-[9px] sm:text-[10px] uppercase tracking-[0.14em] text-[#D6E4FF] mt-1">
                    Secs
                  </div>
                </div>
              </div>

              <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/[0.06] border border-white/10 text-xs text-[#D6E4FF]">
                <Rocket className="w-3.5 h-3.5 text-[#FABB05] animate-pulse" />
                <span>Website will unlock automatically with fireworks when the timer ends</span>
              </div>

              {isAdmin && (
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => setAdminMinimized(true)}
                    className="px-4 py-2 rounded-full border border-white/20 text-xs font-medium text-[#9CA3AF] hover:text-white hover:border-white/40 transition-colors"
                  >
                    Admin: Minimize to Control Panel
                  </button>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Compact Floating Countdown Widget (shown to Admin when minimized) */}
      <AnimatePresence>
        {launch?.status === 'counting' && isAdmin && adminMinimized && (
          <motion.div
            initial={{ opacity: 0, y: -24, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            transition={{ duration: 0.35, ease: EDITORIAL_EASE }}
            className="fixed top-20 right-4 z-[95] w-[calc(100%-2rem)] max-w-sm pointer-events-auto font-ui-sans"
          >
            <div
              className={`rounded-2xl bg-[#0F1624]/95 text-[#F5F3EB] border shadow-2xl backdrop-blur-md overflow-hidden ${
                isFinalTen
                  ? 'border-[#FABB05] ring-2 ring-[#FABB05]/40'
                  : 'border-white/15'
              }`}
            >
              <div className="color-divider">
                <span />
                <span />
                <span />
                <span />
              </div>
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0 flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-[#1D5CE5]/20 border border-[#1D5CE5]/40 flex items-center justify-center shrink-0">
                    <Rocket className="w-4 h-4 text-[#60A5FA] animate-pulse" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#FABB05]">
                      Visitors Locked · Counting
                    </div>
                    <button
                      type="button"
                      onClick={() => setAdminMinimized(false)}
                      className="text-[11px] text-[#60A5FA] hover:underline"
                    >
                      Preview Full-Screen Gate
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-1 font-mono tabular-nums shrink-0">
                  {days > 0 && (
                    <span className="px-1.5 py-1 rounded bg-white/10 text-xs font-bold">{days}d</span>
                  )}
                  <span className="px-1.5 py-1 rounded bg-white/10 text-xs font-bold">{hours}</span>
                  <span className="text-xs font-bold text-white/60">:</span>
                  <span className="px-1.5 py-1 rounded bg-white/10 text-xs font-bold">{minutes}</span>
                  <span className="text-xs font-bold text-white/60">:</span>
                  <span
                    className={`px-1.5 py-1 rounded text-xs font-bold ${
                      isFinalTen ? 'bg-[#EA4335] text-white' : 'bg-[#1D5CE5] text-white'
                    }`}
                  >
                    {seconds}
                  </span>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Post-Launch Celebration Banner */}
      <AnimatePresence>
        {showLaunchedBanner && launch?.status === 'launched' && (
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 12 }}
            transition={{ duration: 0.4, ease: EDITORIAL_EASE }}
            className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[126] w-[calc(100%-2rem)] max-w-lg font-ui-sans"
          >
            <div className="rounded-2xl bg-[#0F1624]/95 text-[#F5F3EB] border border-[#FABB05]/50 shadow-2xl backdrop-blur-md overflow-hidden">
              <div className="color-divider">
                <span />
                <span />
                <span />
                <span />
              </div>
              <div className="p-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-full bg-[#34A853]/20 border border-[#34A853]/40 flex items-center justify-center shrink-0">
                    <PartyPopper className="w-5 h-5 text-[#FABB05]" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#34A853] flex items-center gap-1">
                      <Sparkles className="w-3 h-3" />
                      <span>Officially Launched!</span>
                    </div>
                    <div className="text-sm font-semibold text-white truncate">
                      {launch.title}
                    </div>
                    {launch.subtitle && (
                      <div className="text-xs text-[#9CA3AF] truncate">{launch.subtitle}</div>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => triggerBlast()}
                    className="px-3 py-1.5 rounded-full bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-xs font-medium whitespace-nowrap"
                  >
                    Blast Again
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowLaunchedBanner(false)}
                    className="p-1.5 rounded-full text-[#9CA3AF] hover:text-white hover:bg-white/10"
                    aria-label="Dismiss launch banner"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>,
    document.body
  );
}
