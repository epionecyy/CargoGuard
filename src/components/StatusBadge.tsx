import React from 'react';
import { AlertOctagon, CheckCircle2, Clock, Lock, ShieldAlert, Truck } from 'lucide-react';

type BadgeTone = 'emerald' | 'amber' | 'crimson' | 'slate';

const TONE_CLASSES: Record<BadgeTone, string> = {
  emerald: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  amber: 'bg-amber-50 text-amber-800 border-amber-200',
  crimson: 'bg-red-50 text-red-800 border-red-200',
  slate: 'bg-slate-100 text-slate-700 border-slate-200',
};

function resolveTone(status: string): { tone: BadgeTone; icon: React.ReactNode } {
  switch (status) {
    case 'Active':
    case 'Verified & Completed':
    case 'VERIFIED RELEASED':
    case 'Resolved':
      return { tone: 'emerald', icon: <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> };
    case 'In Transit':
      return { tone: 'amber', icon: <Truck className="w-3.5 h-3.5 shrink-0" /> };
    case 'At Gate - Pending Verification':
    case 'Suspended':
    case 'LOCKED':
      return { tone: 'amber', icon: <Clock className="w-3.5 h-3.5 shrink-0" /> };
    case 'Security Alert':
    case 'Revoked':
    case 'HANDOFF BLOCKED':
    case 'CRITICAL':
    case 'HIGH':
    case 'Open':
      return { tone: 'crimson', icon: <AlertOctagon className="w-3.5 h-3.5 shrink-0" /> };
    default:
      return { tone: 'slate', icon: <Lock className="w-3.5 h-3.5 shrink-0" /> };
  }
}

const DISPLAY_LABELS: Record<string, string> = {
  'At Gate - Pending Verification': 'Waiting for Check',
  'Verified & Completed': 'Completed',
  'In Transit': 'On the Way',
  'Security Alert': 'Alert',
  'VERIFIED RELEASED': 'Verified',
  'HANDOFF BLOCKED': 'Blocked',
  LOCKED: 'Locked',
};

export function StatusBadge({
  status,
  label,
  className = '',
}: {
  status: string;
  label?: string;
  className?: string;
}) {
  const { tone, icon } = resolveTone(status);
  const displayLabel = label ?? DISPLAY_LABELS[status] ?? status;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-medium border rounded whitespace-nowrap shrink-0 ${TONE_CLASSES[tone]} ${className}`}
    >
      {icon}
      <span>{displayLabel}</span>
    </span>
  );
}

export function GateLockIndicator({
  lockState,
}: {
  lockState: 'LOCKED' | 'HANDOFF BLOCKED' | 'VERIFIED RELEASED';
}) {
  const styles =
    lockState === 'VERIFIED RELEASED'
      ? 'bg-emerald-950 text-emerald-100 border-emerald-700'
      : lockState === 'HANDOFF BLOCKED'
        ? 'bg-red-950 text-red-100 border-red-700'
        : 'bg-slate-900 text-amber-200 border-amber-600/60';

  const Icon =
    lockState === 'VERIFIED RELEASED'
      ? CheckCircle2
      : lockState === 'HANDOFF BLOCKED'
        ? ShieldAlert
        : Lock;

  const badgeTitle = lockState === 'VERIFIED RELEASED' ? 'DELIVERY VERIFIED' : 'DELIVERY LOCKED';

  return (
    <div
      data-testid="gate-lock-banner"
      className={`flex items-center justify-between gap-3 px-4 py-3 border rounded-md ${styles}`}
    >
      <div className="flex items-center gap-2.5">
        <Icon className="w-5 h-5 shrink-0" />
        <span className="font-mono text-sm font-semibold tracking-wide">{badgeTitle}</span>
      </div>
      <span className="text-xs opacity-85">
        {lockState === 'VERIFIED RELEASED'
          ? 'Face check and 2-step details confirmed'
          : 'Complete the face check and 2-step details to finish delivery'}
      </span>
    </div>
  );
}
