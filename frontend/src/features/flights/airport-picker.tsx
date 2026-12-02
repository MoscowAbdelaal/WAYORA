'use client';

import type { Airport } from '../../types/flights';
import { AirportOrCityPicker } from '../../components/ui/reference-pickers';

const MAX_OPTIONS = 8;

export function airportLabel(airport: Airport): string {
  return `${airport.city.name} (${airport.iata_code}) – ${airport.name}`;
}

/** Matches city/country names, airport name, and IATA code for the readable airport choice list. */
export function filterAirports(airports: Airport[], text: string): Airport[] {
  const needle = text.trim().toLowerCase();
  if (!needle) return airports.slice(0, MAX_OPTIONS);
  return airports.filter((airport) => [airport.iata_code, airport.name, airport.city.name, airport.country.name]
    .some((value) => value.toLowerCase().includes(needle))).slice(0, MAX_OPTIONS);
}

/** Flight forms submit the chosen IATA code; travelers see the airport and city labels only. */
export function AirportPicker({
  id, name, label, airports, value, onChange, error, hint, excludeCityId,
}: {
  id: string;
  name: string;
  label: string;
  airports: Airport[];
  value: string;
  onChange: (code: string) => void;
  error?: string;
  hint?: string;
  excludeCityId?: string;
}) {
  return <AirportOrCityPicker airports={airports} id={id} name={name} label={label} value={value} onChange={onChange} error={error} hint={hint} excludeCityId={excludeCityId} />;
}
