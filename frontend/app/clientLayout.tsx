'use client'

import { Toaster, toast as hotToast, type Toast } from 'react-hot-toast';
import { motion } from 'framer-motion';
import { Check, AlertCircle, Info, Loader2, X } from 'lucide-react';
import { UserProvider } from '@/context/UserContext';

export default function ClientLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <Toaster
        position="top-right"
        gutter={10}
        containerStyle={{ top: 68, right: 16 }}
        toastOptions={{
          duration: 4000,
          style: {
            background: 'transparent',
            boxShadow: 'none',
            padding: 0,
            margin: 0,
            maxWidth: 'none',
            color: 'inherit',
          },
        }}
      >
        {(t) => <D2Toast t={t} />}
      </Toaster>
      <div className="w-full justify-self-center">
        <UserProvider>
          {children}
        </UserProvider>
      </div>
    </>
  );
}

type ToastType = 'success' | 'error' | 'loading' | 'blank' | 'custom'

const TOAST_PALETTES: Record<
  Exclude<ToastType, 'custom'>,
  {
    color: string
    Icon: React.ComponentType<{ size?: number; strokeWidth?: number; style?: React.CSSProperties; className?: string }>
    spin?: boolean
  }
> = {
  success: { color: '#34d399', Icon: Check },
  error:   { color: '#f87171', Icon: AlertCircle },
  loading: { color: '#a89bff', Icon: Loader2, spin: true },
  blank:   { color: '#a89bff', Icon: Info },
}

function D2Toast({ t }: { t: Toast }) {
  const key = (t.type === 'custom' ? 'blank' : t.type) as keyof typeof TOAST_PALETTES
  const palette = TOAST_PALETTES[key] ?? TOAST_PALETTES.blank
  const Icon = palette.Icon

  const rawMsg = t.message
  const message =
    typeof rawMsg === 'function'
      ? (rawMsg as (tt: Toast) => React.ReactNode)(t)
      : rawMsg

  const canDismiss = key !== 'loading'
  const showProgress = key !== 'loading'
  const durationSec = (t.duration ?? 4000) / 1000

  return (
    <motion.div
      layout
      initial={{ opacity: 0, x: 20, scale: 0.97 }}
      animate={{
        opacity: t.visible ? 1 : 0,
        x: t.visible ? 0 : 20,
        scale: t.visible ? 1 : 0.97,
      }}
      transition={{ type: 'spring', stiffness: 400, damping: 34 }}
      className="relative overflow-hidden rounded-lg pointer-events-auto flex items-center gap-2.5 pl-3 pr-1.5 py-2"
      style={{
        minWidth: 220,
        maxWidth: 360,
        background: 'var(--d2-card)',
        border: '1px solid var(--d2-border)',
        boxShadow: 'var(--d2-card-shadow)',
        backdropFilter: 'blur(22px)',
        WebkitBackdropFilter: 'blur(22px)',
      }}
      role={key === 'error' ? 'alert' : 'status'}
      aria-live={key === 'error' ? 'assertive' : 'polite'}
    >
      <Icon
        size={13}
        strokeWidth={2.4}
        style={{ color: palette.color, flexShrink: 0 }}
        className={palette.spin ? 'animate-spin' : undefined}
      />

      <div
        className="flex-1 min-w-0 text-[12.5px] font-medium leading-[1.35]"
        style={{
          color: 'var(--d2-text)',
          letterSpacing: '-0.005em',
          display: '-webkit-box',
          WebkitLineClamp: 2,
          WebkitBoxOrient: 'vertical',
          overflow: 'hidden',
        }}
      >
        {message}
      </div>

      {canDismiss && (
        <button
          type="button"
          onClick={() => hotToast.dismiss(t.id)}
          aria-label="Dismiss notification"
          className="flex items-center justify-center w-6 h-6 rounded-md flex-shrink-0 transition-colors"
          style={{ color: 'var(--d2-text-faint)' }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = 'var(--d2-surface-hover)'
            e.currentTarget.style.color = 'var(--d2-text)'
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = 'transparent'
            e.currentTarget.style.color = 'var(--d2-text-faint)'
          }}
        >
          <X size={10} strokeWidth={2.5} />
        </button>
      )}

      {showProgress && (
        <motion.div
          initial={{ scaleX: 0 }}
          animate={{ scaleX: t.visible ? 1 : 1 }}
          transition={{ duration: durationSec, ease: 'linear' }}
          className="absolute bottom-0 left-0 right-0 h-[1.5px] origin-left pointer-events-none"
          style={{ background: 'var(--d2-primary, #7c6bff)' }}
        />
      )}
    </motion.div>
  )
}

