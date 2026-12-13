'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Button } from './button';

export function ConfirmDialog({ open, title, children, busy = false, confirmLabel = 'Confirm', onCancel, onConfirm }: { open: boolean; title: string; children: ReactNode; busy?: boolean; confirmLabel?: string; onCancel: () => void; onConfirm: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return <dialog ref={ref} aria-labelledby={titleId} onCancel={(event) => { event.preventDefault(); if (!busy) onCancel(); }} onClick={(event) => { if (event.target === ref.current && !busy) onCancel(); }} className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[min(92vw,34rem)] max-w-[calc(100vw-2rem)] overflow-y-auto rounded-card border border-line bg-surface p-0 text-foreground shadow-menu backdrop:bg-foreground/45">
    <div className="grid gap-4 p-6 sm:p-8"><div><h2 id={titleId} className="text-2xl font-semibold">{title}</h2><div className="mt-3 text-sm leading-6 text-muted">{children}</div></div><div className="flex flex-col-reverse justify-end gap-3 sm:flex-row"><Button variant="outline" onClick={onCancel} disabled={busy}>Cancel</Button><Button variant="danger" onClick={onConfirm} isLoading={busy}>{busy ? 'Working…' : confirmLabel}</Button></div></div>
  </dialog>;
}
