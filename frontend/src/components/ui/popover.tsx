'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

export function Popover({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    function onPointerDown(event: PointerEvent) {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);
  return <div ref={rootRef} className="relative inline-block"><button ref={triggerRef} type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((value) => !value)} className="min-h-11 rounded-control border border-line bg-surface px-4 text-sm font-semibold">{label}</button>{open && <div id={id} role="dialog" aria-label={label} className="absolute right-0 top-full z-40 mt-2 min-w-64 origin-top-right rounded-card border border-line bg-surface p-4 shadow-menu">{children}<button type="button" className="mt-3 inline-flex min-h-11 items-center rounded-control px-3 text-sm font-semibold text-brand underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-brand" onClick={() => { setOpen(false); triggerRef.current?.focus(); }}>Close</button></div>}</div>;
}
