'use client';

import { useId, useMemo, useState, type KeyboardEvent } from 'react';
import type { Airport } from '../../types/flights';

const MAX_OPTIONS = 8;

export function airportLabel(airport: Airport): string {
  return `${airport.city.name} (${airport.iata_code}) – ${airport.name}`;
}

/** Matches IATA code, airport name and city name, case-insensitively; exact code matches first. */
export function filterAirports(airports: Airport[], text: string): Airport[] {
  const needle = text.trim().toLowerCase();
  if (!needle) return airports.slice(0, MAX_OPTIONS);
  const scored = airports
    .map((airport) => {
      const code = airport.iata_code.toLowerCase();
      const fields = [airport.name, airport.city.name, airport.country.name].map((value) => value.toLowerCase());
      const rank = code === needle ? 0 : code.startsWith(needle) ? 1 : fields.some((value) => value.startsWith(needle)) ? 2 : fields.some((value) => value.includes(needle)) ? 3 : -1;
      return { airport, rank };
    })
    .filter((entry) => entry.rank >= 0)
    .sort((a, b) => a.rank - b.rank || a.airport.iata_code.localeCompare(b.airport.iata_code));
  return scored.slice(0, MAX_OPTIONS).map((entry) => entry.airport);
}

/**
 * Accessible airport combobox (WAI-ARIA combobox + listbox). The visible input is free text; the selected IATA
 * code is submitted through a hidden input named `name`, so a plain GET submit sends the IATA code.
 */
export function AirportPicker({
  id,
  name,
  label,
  airports,
  value,
  onChange,
  error,
  hint,
}: {
  id: string;
  name: string;
  label: string;
  airports: Airport[];
  value: string;
  onChange: (code: string) => void;
  error?: string;
  hint?: string;
}) {
  const selected = airports.find((airport) => airport.iata_code === value);
  const [text, setText] = useState(selected ? airportLabel(selected) : value);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const options = useMemo(() => filterAirports(airports, open && selected && text === airportLabel(selected) ? '' : text), [airports, text, open, selected]);
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;

  function choose(airport: Airport) {
    onChange(airport.iata_code);
    setText(airportLabel(airport));
    setOpen(false);
  }

  function keyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
      setActive((index) => Math.min(index + 1, Math.max(options.length - 1, 0)));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Enter' && open && options[active]) {
      event.preventDefault();
      choose(options[active]);
    } else if (event.key === 'Escape') {
      setOpen(false);
    }
  }

  return (
    <div className="relative flex flex-1 flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-zinc-800 dark:text-zinc-200">{label}</label>
      <input
        id={id}
        type="text"
        role="combobox"
        autoComplete="off"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open && options[active] ? `${listId}-${options[active].iata_code}` : undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        value={text}
        placeholder="City, airport or IATA code"
        onChange={(event) => {
          setText(event.target.value);
          setOpen(true);
          setActive(0);
          // A typed exact code is accepted; anything else clears the choice until an option is picked.
          const typed = event.target.value.trim().toUpperCase();
          onChange(airports.some((airport) => airport.iata_code === typed) ? typed : '');
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={keyDown}
        className="min-h-10 rounded-lg border border-zinc-300 bg-surface px-3 py-2 text-sm text-zinc-900 shadow-sm outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
      />
      <input type="hidden" name={name} value={value} />
      {open && (
        <ul id={listId} role="listbox" aria-label={`${label} options`} className="absolute top-full z-20 mt-1 max-h-72 w-full overflow-auto rounded-lg border border-zinc-200 bg-surface py-1 shadow-lg dark:border-zinc-700 dark:bg-zinc-900">
          {options.length === 0 && <li className="px-3 py-2 text-sm text-zinc-500" role="presentation">No airport matches “{text}”.</li>}
          {options.map((airport, index) => (
            <li
              key={airport.iata_code}
              id={`${listId}-${airport.iata_code}`}
              role="option"
              aria-selected={airport.iata_code === value}
              // mousedown, not click: it fires before the input's blur closes the list.
              onMouseDown={(event) => {
                event.preventDefault();
                choose(airport);
              }}
              onMouseEnter={() => setActive(index)}
              className={`cursor-pointer px-3 py-2 text-sm ${index === active ? 'bg-blue-50 text-blue-900 dark:bg-blue-950 dark:text-blue-100' : 'text-zinc-800 dark:text-zinc-200'}`}
            >
              <span className="font-semibold">{airport.iata_code}</span> {airport.name}
              <span className="block text-xs text-zinc-500 dark:text-zinc-400">{airport.city.name}, {airport.country.name}</span>
            </li>
          ))}
        </ul>
      )}
      {hint && <p id={`${id}-hint`} className="text-xs text-zinc-500 dark:text-zinc-400">{hint}</p>}
      {error && <p id={`${id}-error`} role="alert" className="text-xs text-red-700 dark:text-red-300">{error}</p>}
    </div>
  );
}
