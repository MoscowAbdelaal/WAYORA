import { Card } from '../../components/ui/card';
import type { ItineraryCityGroup } from '../../types/itineraries';

function displayDate(value: string) {
  return new Date(`${value}T12:00:00`).toLocaleDateString();
}

export function ItineraryCityGroups({ groups }: { groups: ItineraryCityGroup[] }) {
  if (groups.length === 0) return null;

  return (
    <section aria-label="Itinerary city groups">
      <Card title="City visits" subtitle="Consecutive days in the same city are grouped together.">
        <ol className="space-y-3">
          {groups.map((group, index) => (
            <li key={`${group.cityId}-${group.startDayNumber}-${index}`} className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-700">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h3 className="font-semibold">{group.city.name}</h3>
                <span className="text-sm text-zinc-600 dark:text-zinc-300">
                  {group.numberOfDays} {group.numberOfDays === 1 ? 'day' : 'days'}
                  {' · '}Days {group.startDayNumber}{group.endDayNumber !== group.startDayNumber ? `–${group.endDayNumber}` : ''}
                </span>
              </div>
              <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">
                {displayDate(group.startDate)}{group.endDate !== group.startDate ? ` – ${displayDate(group.endDate)}` : ''}
              </p>
              <div className="mt-3 border-t border-zinc-200 pt-3 dark:border-zinc-700">
                <h4 className="text-sm font-medium">Budget subtotal</h4>
                {group.budgetSubtotals?.length ? (
                  <ul aria-label={`Budget subtotals for ${group.city.name}`} className="mt-1 space-y-1">
                    {group.budgetSubtotals.map((subtotal) => (
                      <li key={subtotal.currency} className="flex justify-between gap-3 text-sm">
                        <span>{subtotal.currency}</span><strong>{subtotal.total}</strong>
                      </li>
                    ))}
                  </ul>
                ) : <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">No budgeted costs.</p>}
                {group.budgetStatus === 'incomplete' && (
                  <p className="mt-2 text-sm text-amber-800 dark:text-amber-300">Some activity costs need a currency before the subtotal is complete.</p>
                )}
              </div>
            </li>
          ))}
        </ol>
      </Card>
    </section>
  );
}
