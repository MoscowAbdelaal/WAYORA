'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/button';
import { TextField } from '../../components/ui/text-field';
import { refineFlightSearchHref, validateFlightSearch, type FlightSearchField, type FlightSearchValues } from '../../lib/flights/search-query';
import { formatMinorUnits } from '../../lib/utils/flight-format';
import { CABIN_TYPES } from '../../types/flights';

type RefinementErrors = Partial<Record<FlightSearchField, string>>;

const selectClass =
  'min-h-10 rounded-lg border border-zinc-300 bg-surface px-3 py-2 text-sm font-normal text-zinc-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100';

/**
 * Price range, cabin class and sorting (FLT-12(c), FLT-15). Only options the backend supports are offered. The
 * search criteria are always kept; pages go back to 1. A minimum above the maximum is reported before any request.
 */
export function SearchRefinements({
  values,
  errors: serverErrors,
  currency,
}: {
  values: FlightSearchValues;
  errors: RefinementErrors;
  /** The platform currency seen in the results, to show what the minor-unit amounts mean. */
  currency?: string;
}) {
  const router = useRouter();
  const [form, setForm] = useState({
    cabinType: values.cabinType,
    minPrice: values.minPrice,
    maxPrice: values.maxPrice,
    sort: values.sort,
    order: values.order,
  });
  const [errors, setErrors] = useState<RefinementErrors>(serverErrors);
  const active = Boolean(values.cabinType || values.minPrice || values.maxPrice || values.sort);

  function update(field: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [field]: value, ...(field === 'sort' && !value ? { order: '' } : {}) }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  }

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found = validateFlightSearch({ ...values, ...form });
    const refinementErrors = Object.fromEntries(
      Object.entries(found).filter(([field]) => ['cabinType', 'minPrice', 'maxPrice', 'sort', 'order'].includes(field)),
    ) as RefinementErrors;
    setErrors(refinementErrors);
    if (Object.keys(refinementErrors).length > 0) return;
    router.push(refineFlightSearchHref(values, form));
  }

  function clear() {
    router.push(refineFlightSearchHref(values, { cabinType: '', minPrice: '', maxPrice: '', sort: '', order: '' }));
  }

  const hint = (amount: string) =>
    currency && /^\d+$/.test(amount) ? `= ${formatMinorUnits(Number(amount), currency)} per passenger` : 'Minor units per passenger, e.g. 45050 = 450.50.';

  return (
    <form onSubmit={apply} noValidate aria-label="Filter and sort flights" className="space-y-4 rounded-xl border border-zinc-200 bg-surface p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-50">Filter and sort</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <label className="flex flex-col gap-1.5 text-sm font-medium text-zinc-800 dark:text-zinc-200" htmlFor="flight-refine-cabinType">
          Cabin class
          <select id="flight-refine-cabinType" value={form.cabinType} onChange={(event) => update('cabinType', event.target.value)} aria-invalid={errors.cabinType ? true : undefined} className={selectClass}>
            <option value="">Any cabin</option>
            {CABIN_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
          </select>
          {errors.cabinType && <span role="alert" className="text-xs font-normal text-red-700 dark:text-red-300">{errors.cabinType}</span>}
        </label>
        <TextField id="flight-refine-minPrice" label="Minimum price" type="number" min={0} inputMode="numeric" value={form.minPrice} onChange={(event) => update('minPrice', event.target.value)} error={errors.minPrice} hint={hint(form.minPrice)} />
        <TextField id="flight-refine-maxPrice" label="Maximum price" type="number" min={0} inputMode="numeric" value={form.maxPrice} onChange={(event) => update('maxPrice', event.target.value)} error={errors.maxPrice} hint={hint(form.maxPrice)} />
        <label className="flex flex-col gap-1.5 text-sm font-medium text-zinc-800 dark:text-zinc-200" htmlFor="flight-refine-sort">
          Sort by
          <select id="flight-refine-sort" value={form.sort} onChange={(event) => update('sort', event.target.value)} aria-invalid={errors.sort ? true : undefined} className={selectClass}>
            <option value="">Default (earliest departure)</option>
            <option value="price">Price</option>
            <option value="duration">Duration</option>
            <option value="departureTime">Departure time</option>
          </select>
          {errors.sort && <span role="alert" className="text-xs font-normal text-red-700 dark:text-red-300">{errors.sort}</span>}
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium text-zinc-800 dark:text-zinc-200" htmlFor="flight-refine-order">
          Order
          <select id="flight-refine-order" value={form.order} onChange={(event) => update('order', event.target.value)} disabled={!form.sort} aria-invalid={errors.order ? true : undefined} className={`${selectClass} disabled:cursor-not-allowed disabled:bg-zinc-100 dark:disabled:bg-zinc-900`}>
            <option value="">Ascending (default)</option>
            <option value="asc">Ascending</option>
            <option value="desc">Descending</option>
          </select>
          {errors.order && <span role="alert" className="text-xs font-normal text-red-700 dark:text-red-300">{errors.order}</span>}
        </label>
      </div>
      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        The price range is inclusive and applies to the price per passenger. In a round trip the same filters and order apply to both legs.
      </p>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" size="sm">Apply</Button>
        {active && <Button type="button" variant="outline" size="sm" onClick={clear}>Clear filters</Button>}
      </div>
    </form>
  );
}
