'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/button';
import { Combobox } from '../../components/ui/combobox';
import { CabinClassSelect } from '../../components/ui/reference-pickers';
import { TextField } from '../../components/ui/text-field';
import { refineFlightSearchHref, validateFlightSearch, type FlightSearchField, type FlightSearchValues } from '../../lib/flights/search-query';
import { currencyFractionDigits, majorToMinorUnits, minorToMajorInput } from '../../lib/utils/flight-format';

type RefinementErrors = Partial<Record<FlightSearchField, string>>;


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
    minPrice: currency ? minorToMajorInput(values.minPrice, currency) : '',
    maxPrice: currency ? minorToMajorInput(values.maxPrice, currency) : '',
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
    const priceErrors: RefinementErrors = {};
    if (!currency && (values.minPrice || values.maxPrice)) {
      const unavailable = 'Search flights first to load the platform currency, or clear the price filters.';
      setErrors({ ...serverErrors, minPrice: values.minPrice ? unavailable : undefined, maxPrice: values.maxPrice ? unavailable : undefined });
      return;
    }
    const minorPrice = (value: string, field: 'minPrice' | 'maxPrice') => {
      if (!value) return '';
      if (!currency) {
        priceErrors[field] = 'Search flights first to load the platform currency.';
        return '';
      }
      const converted = majorToMinorUnits(value, currency);
      if (converted === null) {
        const digits = currencyFractionDigits(currency);
        priceErrors[field] = digits === 0
          ? `Enter a whole amount in ${currency}.`
          : `Enter an amount in ${currency} with no more than ${digits} decimal places.`;
        return '';
      }
      return converted;
    };
    const minPrice = minorPrice(form.minPrice, 'minPrice');
    const maxPrice = minorPrice(form.maxPrice, 'maxPrice');
    const found = validateFlightSearch({ ...values, ...form, minPrice, maxPrice });
    const refinementErrors = Object.fromEntries(
      Object.entries(found).filter(([field]) => ['cabinType', 'minPrice', 'maxPrice', 'sort', 'order'].includes(field)),
    ) as RefinementErrors;
    Object.assign(refinementErrors, priceErrors);
    setErrors(refinementErrors);
    if (Object.keys(refinementErrors).length > 0) return;
    router.push(refineFlightSearchHref(values, { ...form, minPrice, maxPrice }), { scroll: false });
  }

  function clear() {
    router.push(refineFlightSearchHref(values, { cabinType: '', minPrice: '', maxPrice: '', sort: '', order: '' }), { scroll: false });
  }

  const priceHint = currency
    ? `Enter an amount in ${currency} per passenger. For example, 150 means 150 ${currency}.`
    : 'Search flights first to load the platform currency.';
  const priceStep = currency && currencyFractionDigits(currency) > 0
    ? `0.${'0'.repeat(currencyFractionDigits(currency) - 1)}1`
    : '1';

  return (
    <form onSubmit={apply} noValidate aria-label="Filter and sort flights" className="space-y-4 rounded-xl border border-zinc-200 bg-surface p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-50">Filter and sort</h2>
      <div className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5">
        <CabinClassSelect id="flight-refine-cabinType" label="Cabin class" includeAny value={form.cabinType} onChange={(value) => update('cabinType', value)} error={errors.cabinType} />
        <TextField id="flight-refine-minPrice" label={currency ? `Minimum price (${currency})` : 'Minimum price'} type="number" min={0} step={priceStep} inputMode="decimal" value={form.minPrice} onChange={(event) => update('minPrice', event.target.value)} error={errors.minPrice} hint={priceHint} disabled={!currency} />
        <TextField id="flight-refine-maxPrice" label={currency ? `Maximum price (${currency})` : 'Maximum price'} type="number" min={0} step={priceStep} inputMode="decimal" value={form.maxPrice} onChange={(event) => update('maxPrice', event.target.value)} error={errors.maxPrice} hint={priceHint} disabled={!currency} />
        <Combobox id="flight-refine-sort" label="Sort by" value={form.sort} onChange={(value) => update('sort', value)} options={[{ value: '', label: 'Default (earliest departure)' }, { value: 'price', label: 'Price' }, { value: 'duration', label: 'Duration' }, { value: 'departureTime', label: 'Departure time' }]} error={errors.sort} clearable={false} />
        <Combobox id="flight-refine-order" label="Order" value={form.order} onChange={(value) => update('order', value)} options={[{ value: '', label: 'Ascending (default)' }, { value: 'asc', label: 'Ascending' }, { value: 'desc', label: 'Descending' }]} disabled={!form.sort} error={errors.order} clearable={false} />
      </div>
      <div className="flex flex-col gap-4 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="min-w-0 flex-1 text-xs text-zinc-500 dark:text-zinc-400">
          The price range is inclusive and applies to the price per passenger{currency ? ` in ${currency}` : ''}. In a round trip the same filters and order apply to both legs.
        </p>
        <div className="flex w-full flex-wrap justify-end gap-3 sm:w-auto">
          <Button type="submit" size="sm">Apply</Button>
          {active && <Button type="button" variant="outline" size="sm" onClick={clear}>Clear filters</Button>}
        </div>
      </div>
    </form>
  );
}
