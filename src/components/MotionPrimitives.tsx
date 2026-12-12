import React, { useEffect, useRef } from 'react';
import { CheckCircle2, Info, X } from 'lucide-react';
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
} from 'motion/react';

export const SMOOTH_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const IOS_SPRING = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 34,
  mass: 0.8,
};

interface AnimatedNumberProps {
  value: number | null | undefined;
  format: (value: number) => string;
  fallback?: string;
  className?: string;
  duration?: number;
}

/**
 * Smoothly rolls numeric KPI/financial values when they change,
 * writing directly to textContent via ref for 60fps updates without React re-renders.
 */
export const AnimatedNumber: React.FC<AnimatedNumberProps> = ({
  value,
  format,
  fallback = '—',
  className,
  duration = 0.42,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const isValid = typeof value === 'number' && Number.isFinite(value);
  const initialVal = isValid ? value : 0;

  const motionVal = useMotionValue(initialVal);
  const spanRef = useRef<HTMLSpanElement | null>(null);
  const formatRef = useRef(format);
  formatRef.current = format;
  const lastRenderedRef = useRef<string>(isValid ? format(initialVal) : fallback);
  const hasMountedRef = useRef(false);

  useEffect(() => {
    const el = spanRef.current;
    if (!el) return;

    if (!isValid) {
      el.textContent = fallback;
      lastRenderedRef.current = fallback;
      return;
    }

    if (!hasMountedRef.current || prefersReducedMotion) {
      hasMountedRef.current = true;
      motionVal.jump(value);
      const formatted = formatRef.current(value);
      el.textContent = formatted;
      lastRenderedRef.current = formatted;
      return;
    }

    const controls = animate(motionVal, value, {
      duration,
      ease: SMOOTH_EASE,
      onUpdate: (latest) => {
        const node = spanRef.current;
        if (!node) return;
        const formatted = formatRef.current(latest);
        if (formatted !== lastRenderedRef.current) {
          node.textContent = formatted;
          lastRenderedRef.current = formatted;
        }
      },
      onComplete: () => {
        const node = spanRef.current;
        if (!node) return;
        const exact = formatRef.current(value);
        node.textContent = exact;
        lastRenderedRef.current = exact;
      },
    });

    return () => {
      controls.stop();
    };
  }, [value, isValid, fallback, duration, prefersReducedMotion, motionVal]);

  useEffect(() => {
    const el = spanRef.current;
    if (!el || !isValid) return;
    const formatted = format(value);
    if (formatted !== lastRenderedRef.current) {
      el.textContent = formatted;
      lastRenderedRef.current = formatted;
    }
  }, [format, isValid, value]);

  return (
    <span ref={spanRef} className={className}>
      {isValid ? format(value) : fallback}
    </span>
  );
};

interface CollapsibleContentProps {
  isOpen: boolean;
  children: React.ReactNode;
  className?: string;
}

/**
 * Smooth height + opacity accordion wrapper respecting user reduced-motion preferences.
 */
export const CollapsibleContent: React.FC<CollapsibleContentProps> = ({
  isOpen,
  children,
  className = '',
}) => {
  return (
    <AnimatePresence initial={false}>
      {isOpen && (
        <motion.div
          key="collapsible-body"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{
            height: { duration: 0.24, ease: SMOOTH_EASE },
            opacity: { duration: 0.18, ease: 'easeOut' },
          }}
          className={`overflow-hidden ${className}`}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export interface ToastNotice {
  id: number;
  text: string;
  tone?: 'success' | 'info';
}

interface ToastBannerProps {
  toast: ToastNotice | null;
  onDismiss: () => void;
}

export const ToastBanner: React.FC<ToastBannerProps> = ({ toast, onDismiss }) => {
  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 inset-x-0 z-50 flex justify-center px-4 pointer-events-none print:hidden"
    >
      <AnimatePresence mode="wait">
        {toast && (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ duration: 0.2, ease: SMOOTH_EASE }}
            role="status"
            className="pointer-events-auto max-w-md flex items-center gap-2.5 pl-3.5 pr-2.5 py-2.5 rounded-2xl bg-[#1C1C1E]/95 dark:bg-[#2C2C2E]/95 text-white backdrop-blur-xl border border-white/10 shadow-[0_12px_32px_rgba(0,0,0,0.28)] text-xs sm:text-sm font-medium"
          >
            {toast.tone === 'info' ? (
              <Info className="w-4 h-4 text-[#64D2FF] shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-[#30D158] shrink-0" aria-hidden="true" />
            )}
            <span className="min-w-0">{toast.text}</span>
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Tutup notifikasi"
              className="p-1 rounded-lg text-white/60 hover:text-white hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

interface RevealSectionProps {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}

/**
 * Subtle viewport scroll-reveal wrapper for long analysis sections.
 * Triggers early (amount: 0.02) so tall tables/charts always reveal reliably.
 */
export const RevealSection: React.FC<RevealSectionProps> = ({
  children,
  className,
  delay = 0,
}) => {
  const prefersReducedMotion = useReducedMotion();

  return (
    <motion.div
      initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.02 }}
      transition={{ duration: 0.24, delay, ease: SMOOTH_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
};

