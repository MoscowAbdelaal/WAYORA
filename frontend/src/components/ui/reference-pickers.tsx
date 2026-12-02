'use client';

import { Combobox, type ChoiceOption } from './combobox';
import type { AdminSelectionOptions } from '../../types/dashboard';
import type { Airport, CabinType } from '../../types/flights';
import { CABIN_TYPES } from '../../types/flights';
import type { ReferenceCatalog, ReferenceCity, ReferenceCountry } from '../../types/reference-data';

function countryFor(code: string, countries: ReferenceCountry[]) {
  return countries.find((country) => country.code === code)?.name ?? code;
}

export function CountryPicker({ catalog, value, onChange, name, label = 'Country', id = 'country', error }: {
  catalog: ReferenceCatalog; value: string; onChange: (value: string) => void; name?: string; label?: string; id?: string; error?: string;
}) {
  return <Combobox id={id} name={name} label={label} value={value} onChange={onChange} error={error} placeholder="Choose a country" searchPlaceholder="Search countries" options={catalog.countries.map((item) => ({ value: item.code, label: item.name, description: item.code }))} emptyMessage={(query) => `No countries match “${query}”.`} />;
}

export function CityPicker({ catalog, value, onChange, name, label = 'City', id = 'city', countryCode, error, disabled, excludeCityId }: {
  catalog: ReferenceCatalog; value: string; onChange: (value: string) => void; name?: string; label?: string; id?: string; countryCode?: string; error?: string; disabled?: boolean; excludeCityId?: string;
}) {
  const options = catalog.cities
    .filter((city) => !countryCode || city.country_code === countryCode)
    .map((city) => ({
      value: city.city_id,
      label: `${city.name}, ${countryFor(city.country_code, catalog.countries)}`,
      disabled: city.city_id === excludeCityId,
      reason: city.city_id === excludeCityId ? 'Choose a different destination city.' : undefined,
    }));
  return <Combobox id={id} name={name} label={label} value={value} onChange={onChange} options={options} error={error} disabled={disabled} placeholder="Choose a city" searchPlaceholder="Search cities" emptyMessage={(query) => `No cities match “${query}”.`} />;
}

export function CountryMultiPicker({ catalog, values, onChange, label = 'Countries', id = 'countries', error }: {
  catalog: ReferenceCatalog; values: string[]; onChange: (values: string[]) => void; label?: string; id?: string; error?: string;
}) {
  const pending = '';
  return <fieldset className="grid gap-2" aria-describedby={error ? `${id}-error` : undefined}>
    <legend className="text-sm font-semibold text-foreground">{label}</legend>
    <Combobox id={id} label="Add a country" value={pending} onChange={(value) => { if (value && !values.includes(value)) onChange([...values, value]); }} options={catalog.countries.filter((country) => !values.includes(country.code)).map((country) => ({ value: country.code, label: country.name, description: country.code }))} placeholder="Choose a country" searchPlaceholder="Search countries" />
    {values.length > 0 && <ul aria-label="Selected countries" className="flex flex-wrap gap-2">{values.map((code) => {
      const country = catalog.countries.find((item) => item.code === code);
      return <li key={code} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-surface px-3 text-sm text-foreground"><span>{country?.name ?? code}</span><button type="button" aria-label={`Remove ${country?.name ?? code}`} onClick={() => onChange(values.filter((item) => item !== code))} className="grid size-8 place-items-center rounded-full text-muted hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">×</button></li>;
    })}</ul>}
    {error && <p id={`${id}-error`} role="alert" className="text-sm text-danger">{error}</p>}
  </fieldset>;
}

export function AirportOrCityPicker({ airports, value, onChange, name, id, label, error, hint, excludeCityId }: {
  airports: Airport[]; value: string; onChange: (value: string) => void; name?: string; id: string; label: string; error?: string; hint?: string; excludeCityId?: string;
}) {
  const options: ChoiceOption[] = airports.map((airport) => ({
    value: airport.iata_code,
    label: `${airport.city.name} (${airport.iata_code})`,
    description: `${airport.name} · ${airport.country.name}`,
    disabled: airport.city_id === excludeCityId,
    reason: airport.city_id === excludeCityId ? 'Choose a different destination city.' : undefined,
  }));
  return <Combobox id={id} name={name} label={label} value={value} onChange={onChange} options={options} error={error} hint={hint} placeholder="City, airport or code" searchPlaceholder="Search airports and cities" emptyMessage={(query) => `No airports or cities match “${query}”.`} />;
}

export function AirlinePicker({ options, value, onChange, id, name, label = 'Airline', error }: {
  options: AdminSelectionOptions['airlines']; value: string; onChange: (value: string) => void; id: string; name?: string; label?: string; error?: string;
}) {
  return <Combobox id={id} name={name} label={label} value={value} onChange={onChange} error={error} placeholder="Choose an airline" searchPlaceholder="Search airlines" options={options.map((item) => ({ value: item.id, label: item.name, description: `${item.code} · ${item.status}` }))} />;
}

export function HotelPicker({ options, value, onChange, id, name, label = 'Hotel', error }: {
  options: AdminSelectionOptions['hotels']; value: string; onChange: (value: string) => void; id: string; name?: string; label?: string; error?: string;
}) {
  return <Combobox id={id} name={name} label={label} value={value} onChange={onChange} error={error} placeholder="Choose a hotel" searchPlaceholder="Search hotels" options={options.map((item) => ({ value: item.id, label: item.name, description: [item.cityName, item.countryCode, item.status].filter(Boolean).join(' · ') }))} />;
}

export function RoomTypeSelect({ options, value, onChange, id = 'room-type', name = 'type', label = 'Room type', error, allowNew = false }: {
  options: string[]; value: string; onChange: (value: string) => void; id?: string; name?: string; label?: string; error?: string; allowNew?: boolean;
}) {
  const choices = [...new Set(options)].sort().map((item) => ({ value: item, label: item }));
  if (allowNew) choices.push({ value: '__new__', label: 'Add a new room type…' });
  return <Combobox id={id} name={name} label={label} value={value} onChange={onChange} options={choices} error={error} placeholder="Choose a room type" searchPlaceholder="Search room types" emptyMessage={() => 'No room types exist yet. Choose “Add a new room type…”.'} />;
}

export function CabinClassSelect({ value, onChange, id, name, label = 'Cabin class', includeAny = false, error }: {
  value: string; onChange: (value: string) => void; id: string; name?: string; label?: string; includeAny?: boolean; error?: string;
}) {
  const options = [...(includeAny ? [{ value: '', label: 'Any cabin' }] : []), ...CABIN_TYPES.map((item: CabinType) => ({ value: item, label: item }))];
  return <Combobox id={id} name={name} label={label} value={value} onChange={onChange} options={options} error={error} placeholder="Choose a cabin" searchPlaceholder="Search cabin classes" clearable={includeAny} />;
}

export function CurrencySelect({ catalog, value, onChange, id, name, label = 'Currency', error, disabled }: {
  catalog: ReferenceCatalog; value: string; onChange: (value: string) => void; id: string; name?: string; label?: string; error?: string; disabled?: boolean;
}) {
  const options = [...new Map(catalog.countries.filter((country) => country.currency).map((country) => [country.currency!, country.currency!] as const))]
    .sort((a, b) => a[0].localeCompare(b[0])).map(([currency]) => ({ value: currency, label: currency }));
  return <Combobox id={id} name={name} label={label} value={value} onChange={onChange} options={options} error={error} disabled={disabled} placeholder="Choose a supported currency" searchPlaceholder="Search currencies" />;
}

export function StatusSelect({ options, value, onChange, id, label, name, clearable = false }: {
  options: string[]; value: string; onChange: (value: string) => void; id: string; label: string; name?: string; clearable?: boolean;
}) {
  return <Combobox id={id} name={name} label={label} value={value} onChange={onChange} options={options.map((item) => ({ value: item, label: item || 'All statuses' }))} placeholder="Choose a status" clearable={clearable} />;
}

export function RoleSelect({ options, value, onChange, id, name = 'role', label = 'Role' }: {
  options: string[]; value: string; onChange: (value: string) => void; id: string; name?: string; label?: string;
}) {
  return <Combobox id={id} name={name} label={label} value={value} onChange={onChange} options={options.map((item) => ({ value: item, label: item }))} placeholder="Choose a role" />;
}

export function cityLabel(city: ReferenceCity, catalog: ReferenceCatalog): string {
  return `${city.name}, ${countryFor(city.country_code, catalog.countries)}`;
}
