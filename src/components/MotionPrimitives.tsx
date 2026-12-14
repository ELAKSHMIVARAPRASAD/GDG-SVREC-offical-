import React, { useRef } from 'react';
import { motion, useScroll, useSpring, useTransform } from 'motion/react';

export const EDITORIAL_EASE: [number, number, number, number] = [0.19, 1, 0.22, 1];

export function ScrollProgressBar() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 160,
    damping: 28,
    restDelta: 0.001,
  });

  return (
    <motion.div
      aria-hidden="true"
      style={{ scaleX, transformOrigin: '0% 50%' }}
      className="fixed top-0 left-0 right-0 h-[3px] z-50 bg-gradient-to-r from-[#1D5CE5] via-[#EA4335] via-60% to-[#34A853] pointer-events-none"
    />
  );
}

interface EditorialRevealProps {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  y?: number;
}

export function EditorialReveal({
  children,
  className,
  delay = 0,
  y = 24,
}: EditorialRevealProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y, scale: 0.985 }}
      whileInView={{ opacity: 1, y: 0, scale: 1 }}
      viewport={{ once: true, amount: 0.08 }}
      transition={{ duration: 0.68, delay, ease: EDITORIAL_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

interface EditorialStaggerProps {
  children: React.ReactNode;
  className?: string;
  stagger?: number;
  immediate?: boolean;
}

export function EditorialStagger({
  children,
  className,
  stagger = 0.065,
  immediate = false,
}: EditorialStaggerProps) {
  return (
    <motion.div
      initial="hidden"
      {...(immediate
        ? { animate: 'visible' }
        : { whileInView: 'visible', viewport: { once: true, amount: 0.04 } })}
      variants={{
        hidden: {},
        visible: {
          transition: {
            staggerChildren: stagger,
          },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function EditorialStaggerItem({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <motion.div
      variants={{
        hidden: { opacity: 0, y: 22, scale: 0.97 },
        visible: {
          opacity: 1,
          y: 0,
          scale: 1,
          transition: { duration: 0.62, ease: EDITORIAL_EASE },
        },
      }}
      whileHover={{ y: -4, transition: { duration: 0.25, ease: EDITORIAL_EASE } }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function ClassicParallaxBanner({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start end', 'end start'],
  });
  const smooth = useSpring(scrollYProgress, { stiffness: 120, damping: 24 });
  const orbY = useTransform(smooth, [0, 1], [-18, 18]);
  const ringRotate = useTransform(smooth, [0, 1], [-25, 35]);

  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.65, ease: EDITORIAL_EASE }}
      className={`relative ${className}`}
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-xl">
        <motion.div
          style={{ rotate: ringRotate }}
          className="absolute -top-16 -right-16 w-48 h-48 rounded-full border border-dashed border-[#1D5CE5]/15 dark:border-[#60A5FA]/15"
        />
        <motion.div
          style={{ y: orbY }}
          className="absolute -bottom-10 right-16 w-28 h-28 rounded-full bg-[#FABB05]/10 blur-2xl"
        />
      </div>
      <div className="relative z-10">{children}</div>
    </motion.div>
  );
}

export function AnimatedColorDivider({ className = '' }: { className?: string }) {
  return (
    <motion.div
      initial={{ scaleX: 0, opacity: 0.4 }}
      whileInView={{ scaleX: 1, opacity: 1 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.75, ease: EDITORIAL_EASE }}
      style={{ transformOrigin: 'left center' }}
      className={`color-divider ${className}`}
    >
      <span />
      <span />
      <span />
      <span />
    </motion.div>
  );
}
