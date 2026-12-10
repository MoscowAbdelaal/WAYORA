'use client';

export function NumberStepper({ id, name, label, value, onChange, min, max = 20, error, hint }: {
  id: string; name: string; label: string; value: string; onChange: (value: string) => void; min: number; max?: number; error?: string; hint?: string;
}) {
  const number = Number(value || min);
  const change = (next: number) => onChange(String(Math.max(min, Math.min(max, next))));
  return <div className="grid w-full min-w-0 gap-1.5">
    <label id={`${id}-label`} htmlFor={id} className="text-sm font-semibold text-foreground">{label}</label>
    <div className="flex h-11 w-full min-w-0 items-center gap-3 rounded-control border border-line bg-surface px-2">
      <button type="button" aria-label={`Decrease ${label.toLowerCase()}`} disabled={number <= min} onClick={() => change(number - 1)} className="grid size-10 shrink-0 place-items-center rounded-full border border-line text-lg text-foreground hover:bg-surface-muted disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">−</button>
      <input id={id} name={name} type="number" min={min} max={max} step={1} inputMode="numeric" required value={value} onChange={(event) => onChange(event.target.value)} onBlur={() => { if (value && Number.isFinite(Number(value))) change(Number(value)); }} aria-invalid={error ? true : undefined} aria-describedby={[hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined} className="appearance-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none min-w-0 w-full border-0 bg-transparent text-center font-semibold text-foreground outline-none focus-visible:ring-2 focus-visible:ring-brand" />
      <button type="button" aria-label={`Increase ${label.toLowerCase()}`} disabled={number >= max} onClick={() => change(number + 1)} className="grid size-10 shrink-0 place-items-center rounded-full border border-line text-lg text-foreground hover:bg-surface-muted disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">+</button>
    </div>
    {hint && <p id={`${id}-hint`} className="text-sm text-muted">{hint}</p>}
    {error && <p id={`${id}-error`} role="alert" className="text-sm text-danger">{error}</p>}
  </div>;
}
