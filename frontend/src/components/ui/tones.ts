export type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

/** Shared semantic color mapping for alerts, badges and status indicators. */
export const toneClasses: Record<Tone, string> = {
  neutral: 'bg-surface-muted text-muted',
  info: 'bg-brand-soft text-brand-soft-fg',
  success: 'bg-success-soft text-success',
  warning: 'bg-warning-soft text-warning',
  danger: 'bg-danger-soft text-danger',
};
