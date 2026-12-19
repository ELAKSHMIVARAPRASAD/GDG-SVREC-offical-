import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Volume2, VolumeX } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { GdgVectorLogo } from './BrandMark';
import { EDITORIAL_EASE } from './MotionPrimitives';

interface IntroMotionOverlayProps {
  onComplete?: () => void;
}

const INTRO_SEEN_KEY = 'gdg_svrec_intro_seen';

export function IntroMotionOverlay({ onComplete }: IntroMotionOverlayProps) {
  const [phase, setPhase] = useState<'playing' | 'curtain' | 'done'>(() => {
    try {
      return window.sessionStorage.getItem(INTRO_SEEN_KEY) === '1' ? 'done' : 'playing';
    } catch {
      return 'playing';
    }
  });
  const [muted, setMuted] = useState(true);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (phase === 'done') {
      onComplete?.();
      return;
    }
    if (phase === 'playing' && videoRef.current) {
      videoRef.current.currentTime = 0;
      void videoRef.current.play().catch(() => {
        // Autoplay may be blocked on some devices; user can click Skip/Enter
      });
    }
  }, [phase]);

  function triggerTransition() {
    if (phase !== 'playing') return;
    try {
      window.sessionStorage.setItem(INTRO_SEEN_KEY, '1');
    } catch {
      // ignore storage errors
    }
    setPhase('curtain');
  }

  useEffect(() => {
    if (phase !== 'curtain') return;
    const t1 = window.setTimeout(() => {
      onComplete?.();
    }, 320);
    const t2 = window.setTimeout(() => {
      setPhase('done');
    }, 950);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [phase, onComplete]);

  function toggleMute(e: React.MouseEvent) {
    e.stopPropagation();
    const nextMuted = !muted;
    setMuted(nextMuted);
    if (videoRef.current) {
      videoRef.current.muted = nextMuted;
    }
  }

  return (
    <AnimatePresence>
      {phase !== 'done' && (
        <motion.div
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, y: -28, scale: 1.02 }}
          transition={{ duration: 0.85, ease: EDITORIAL_EASE }}
          className="fixed inset-0 z-[100] bg-[#0F1624] flex items-center justify-center overflow-hidden select-none"
        >
          {/* Intro Video Layer */}
          <motion.video
            ref={videoRef}
            src="/intro-video.mp4"
            autoPlay
            muted={muted}
            playsInline
            preload="auto"
            onEnded={triggerTransition}
            onError={triggerTransition}
            animate={
              phase === 'curtain'
                ? { scale: 1.07, opacity: 0.12, filter: 'blur(10px)' }
                : { scale: 1, opacity: 1, filter: 'blur(0px)' }
            }
            transition={{ duration: 0.75, ease: EDITORIAL_EASE }}
            className="w-full h-full object-contain sm:object-cover contrast-[1.03] saturate-[1.06]"
          />

          {/* Classic Curtain & Logo Handoff Layer (appears as video finishes) */}
          <AnimatePresence>
            {phase === 'curtain' && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.4, ease: EDITORIAL_EASE }}
                className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-[#0F1624]/65 backdrop-blur-md"
              >
                <motion.div
                  initial={{ scale: 0.72, opacity: 0, rotate: -10 }}
                  animate={{ scale: 1, opacity: 1, rotate: 0 }}
                  transition={{ type: 'spring', stiffness: 150, damping: 18 }}
                  className="relative flex items-center justify-center"
                >
                  <motion.div
                    initial={{ scale: 0.6, opacity: 0 }}
                    animate={{ scale: 1.35, opacity: 0.35 }}
                    transition={{ duration: 0.7, ease: EDITORIAL_EASE }}
                    className="absolute w-32 h-32 rounded-full bg-[#1D5CE5]/40 blur-2xl"
                  />
                  <div
                    role="img"
                    aria-label="GDG on Campus · SVREC"
                    className="relative z-10 w-40 h-28 rounded-2xl bg-white p-3 ring-2 ring-white/40 shadow-2xl flex items-center justify-center"
                  >
                    <GdgVectorLogo className="w-full h-full" />
                  </div>
                </motion.div>

                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.5, delay: 0.08, ease: EDITORIAL_EASE }}
                  className="mt-5 text-center space-y-1"
                >
                  <div className="font-serif text-lg sm:text-xl tracking-[0.1em] text-[#F5F3EB]">
                    GDG ON CAMPUS · SVREC
                  </div>
                  <div className="text-[10px] tracking-[0.22em] uppercase text-[#9CA3AF]">
                    Welcome to the Chapter
                  </div>
                </motion.div>

                <motion.div
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 0.6, delay: 0.05, ease: EDITORIAL_EASE }}
                  style={{ transformOrigin: 'center' }}
                  className="color-divider max-w-xs mt-5 rounded-full overflow-hidden"
                >
                  <span />
                  <span />
                  <span />
                  <span />
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Top-left crisp brand badge */}
          {phase === 'playing' && (
            <div className="pointer-events-none absolute top-5 left-5 sm:top-7 sm:left-7 flex items-center gap-3 px-4 py-2 rounded-full bg-[#0F1624]/85 backdrop-blur-md border border-white/20 shadow-lg">
              <span
                role="img"
                aria-label="GDG on Campus · SVREC"
                className="inline-flex items-center justify-center w-12 h-8 rounded-md bg-white px-1 py-0.5 shadow-xs"
              >
                <GdgVectorLogo className="w-full h-full" />
              </span>
              <span className="font-serif text-xs sm:text-sm tracking-[0.08em] text-[#F5F3EB]">
                GDG ON CAMPUS · SVREC
              </span>
            </div>
          )}

          {/* Bottom-right Sound & Skip Intro controls */}
          {phase === 'playing' && (
            <div className="absolute bottom-6 right-6 flex items-center gap-2.5">
              <motion.button
                type="button"
                whileHover={{ scale: 1.04 }}
                whileTap={{ scale: 0.96 }}
                onClick={toggleMute}
                className="p-2.5 rounded-full bg-[#0F1624]/75 hover:bg-[#0F1624] text-white border border-white/20 backdrop-blur-md transition-colors"
                aria-label={muted ? 'Unmute intro video' : 'Mute intro video'}
                title={muted ? 'Unmute' : 'Mute'}
              >
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </motion.button>

              <motion.button
                type="button"
                whileHover={{ scale: 1.04, y: -1 }}
                whileTap={{ scale: 0.96 }}
                onClick={triggerTransition}
                className="btn-sheen inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-xs font-medium shadow-lg"
              >
                <span>Skip Intro</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </motion.button>
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
