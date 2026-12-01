import { useId, type ReactNode } from 'react';

export function Tooltip({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  return <span className="group/tooltip relative inline-flex" tabIndex={0} aria-describedby={id}><span>{children}</span><span role="tooltip" id={id} className="pointer-events-none absolute bottom-full left-1/2 z-50 mb-2 w-max max-w-56 -translate-x-1/2 rounded-control bg-foreground px-3 py-2 text-xs text-background opacity-0 shadow-soft transition-opacity group-hover/tooltip:opacity-100 group-focus-visible/tooltip:opacity-100 motion-reduce:transition-none">{label}</span></span>;
}
