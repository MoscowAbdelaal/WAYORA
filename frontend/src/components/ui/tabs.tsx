'use client';

import { useState, type ReactNode } from 'react';

export function Tabs({ items, label = 'Sections' }: { items: { id: string; label: string; content: ReactNode }[]; label?: string }) {
  const [active, setActive] = useState(items[0]?.id ?? '');
  return <div><div role="tablist" aria-label={label} className="flex gap-1 overflow-x-auto border-b border-line">{items.map((item) => <button type="button" role="tab" id={`${item.id}-tab`} aria-selected={active === item.id} aria-controls={`${item.id}-panel`} key={item.id} onClick={() => setActive(item.id)} className={`min-h-11 shrink-0 border-b-2 px-4 text-sm font-semibold ${active === item.id ? 'border-brand text-brand' : 'border-transparent text-muted hover:text-foreground'}`}>{item.label}</button>)}</div>{items.map((item) => active === item.id && <div role="tabpanel" id={`${item.id}-panel`} aria-labelledby={`${item.id}-tab`} key={item.id} className="pt-5">{item.content}</div>)}</div>;
}
