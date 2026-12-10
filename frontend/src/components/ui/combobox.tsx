'use client';

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';

export interface ChoiceOption {
  value: string;
  label: string;
  description?: string;
  disabled?: boolean;
  reason?: string;
}

export interface ComboboxProps {
  id: string;
  label: string;
  name?: string;
  value: string;
  onChange: (value: string) => void;
  options: ChoiceOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  disabled?: boolean;
  clearable?: boolean;
  loading?: boolean;
  loadingMessage?: string;
  loadError?: string;
  onRetry?: () => void;
  emptyMessage?: (query: string) => string;
  className?: string;
  labelClassName?: string;
}

/** Tokenized, keyboard accessible picker. The displayed value is always a label; only its value is submitted. */
export function Combobox({
  id, label, name, value, onChange, options, placeholder = 'Choose an option', searchPlaceholder = 'Search options',
  hint, error, required, disabled, clearable = true, loading, loadingMessage = 'Loading options…', loadError, onRetry,
  emptyMessage = (query) => query ? `No matches for “${query}”.` : 'No options are available.', className = '', labelClassName = '',
}: ComboboxProps) {
  const listId = useId();
  const wrapper = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const restoreFocus = useRef(false);
  const selected = options.find((option) => option.value === value);
  const hasValidSelection = Boolean(selected && !selected.disabled);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [text, setText] = useState(selected?.label ?? '');
  const [active, setActive] = useState(0);
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;
  const matches = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return options.filter((option) => !needle || `${option.label} ${option.description ?? ''}`.toLocaleLowerCase().includes(needle));
  }, [options, query]);
  const enabled = matches.filter((option) => !option.disabled);

  useEffect(() => {
    inputRef.current?.setCustomValidity(
      required && !hasValidSelection ? 'Choose an option from the list.' : '',
    );
  }, [required, hasValidSelection]);

  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !wrapper.current?.contains(event.target)) close(false);
    }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  function close(restore: boolean) {
    setOpen(false);
    setQuery('');
    if (restore && document.activeElement !== inputRef.current) {
      restoreFocus.current = true;
      inputRef.current?.focus();
    }
  }

  function choose(option: ChoiceOption) {
    if (option.disabled) return;
    onChange(option.value);
    setText(option.label);
    setQuery('');
    setOpen(false);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) setOpen(true);
      if (enabled.length) setActive((current) => event.key === 'ArrowDown'
        ? (current + 1) % enabled.length
        : (current - 1 + enabled.length) % enabled.length);
    } else if (event.key === 'Enter' && open && enabled[active]) {
      event.preventDefault();
      choose(enabled[active]);
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      close(true);
    }
  }

  const activeOption = enabled[active];
  return (
    <div ref={wrapper} className={`relative grid w-full min-w-0 gap-1.5 ${className}`}>
      <label htmlFor={id} className={`text-sm font-semibold text-foreground ${labelClassName}`}>{label}{required && <span aria-hidden="true"> *</span>}</label>
      <div className="relative min-w-0">
        <input
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={open && activeOption ? `${listId}-${encodeURIComponent(activeOption.value)}` : undefined}
          aria-invalid={error || (required && !hasValidSelection) ? true : undefined}
          aria-describedby={describedBy}
          aria-required={required || undefined}
          autoComplete="off"
          disabled={disabled}
          value={open ? text : selected?.label ?? ''}
          placeholder={open ? searchPlaceholder : placeholder}
          onFocus={() => {
            if (restoreFocus.current) { restoreFocus.current = false; return; }
            setText(''); setOpen(true); setQuery(''); setActive(0);
          }}
          onChange={(event) => {
            setText(event.target.value);
            setQuery(event.target.value);
            setActive(0);
            setOpen(true);
            if (value) onChange('');
          }}
          onKeyDown={onKeyDown}
          className="h-11 w-full min-w-0 rounded-control border border-line bg-surface px-3.5 py-2.5 pr-11 text-sm text-foreground shadow-sm outline-none placeholder:text-muted focus:border-brand focus:ring-2 focus:ring-brand/25 disabled:cursor-not-allowed disabled:bg-surface-muted"
        />
        {clearable && value && !disabled && (
          <button type="button" aria-label={`Clear ${label.toLowerCase()}`} onClick={() => { onChange(''); setText(''); setQuery(''); setOpen(true); inputRef.current?.focus(); }} className="absolute right-1 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full text-muted hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
            <svg viewBox="0 0 20 20" aria-hidden="true" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m5 5 10 10M15 5 5 15" strokeLinecap="round" /></svg>
          </button>
        )}
      </div>
      {name && <input type="hidden" name={name} value={value} />}
      {hint && <p id={`${id}-hint`} className="text-sm text-muted">{hint}</p>}
      {error && <p id={`${id}-error`} role="alert" className="text-sm text-danger">{error}</p>}
      {open && (
        <>
          <button type="button" tabIndex={-1} aria-label={`Close ${label.toLowerCase()} choices`} onClick={() => close(false)} className="fixed inset-0 z-40 cursor-default bg-foreground/20 sm:hidden" />
          <div className="absolute left-0 right-0 top-full z-50 mt-1 overflow-hidden rounded-card border border-line bg-surface shadow-[var(--shadow-menu)] max-sm:fixed max-sm:inset-x-3 max-sm:bottom-3 max-sm:top-auto max-sm:mt-0 max-sm:max-h-[min(70dvh,34rem)] max-sm:rounded-card">
            <div className="flex min-h-11 items-center justify-between border-b border-line px-4 sm:hidden">
              <span className="text-sm font-semibold text-foreground">{label}</span>
              <button type="button" onClick={() => close(true)} className="min-h-11 px-2 text-sm font-semibold text-brand">Done</button>
            </div>
            {loading ? <p role="status" className="px-4 py-4 text-sm text-muted">{loadingMessage}</p>
              : loadError ? <div className="grid gap-2 p-4"><p role="alert" className="text-sm text-danger">{loadError}</p>{onRetry && <button type="button" onClick={onRetry} className="min-h-11 justify-self-start font-semibold text-brand underline underline-offset-4">Retry</button>}</div>
                : <ul id={listId} role="listbox" aria-label={`${label} choices`} className="max-h-72 overflow-y-auto overscroll-contain p-1 max-sm:max-h-[calc(min(70dvh,34rem)-3rem)]">
                  {matches.length === 0 ? <li role="presentation" className="px-3 py-4 text-sm text-muted">{emptyMessage(query)}</li> : matches.map((option) => {
                    const index = enabled.indexOf(option);
                    return <li
                      key={option.value}
                      id={`${listId}-${encodeURIComponent(option.value)}`}
                      role="option"
                      aria-selected={option.value === value}
                      aria-disabled={option.disabled || undefined}
                      onMouseEnter={() => { if (!option.disabled) setActive(index); }}
                      onMouseDown={(event) => { if (event.button === 0) event.preventDefault(); }}
                      onClick={() => choose(option)}
                      className={`flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-control px-3 py-2 text-sm ${option.disabled ? 'cursor-not-allowed opacity-50' : index === active ? 'bg-surface-muted text-foreground' : 'text-foreground hover:bg-surface-muted'}`}
                    >
                      <span className="min-w-0"><span className="block truncate font-medium">{option.label}</span>{option.description && <span className="block truncate text-xs text-muted">{option.description}</span>}{option.disabled && option.reason && <span className="block text-xs text-muted">{option.reason}</span>}</span>
                      {option.value === value && <span aria-hidden="true" className="font-bold text-brand">✓</span>}
                    </li>;
                  })}
                </ul>}
          </div>
        </>
      )}
    </div>
  );
}
