import { Types } from 'mongoose';
import type { Fixture } from './fixtures';
import { fixtureId } from './fixtures';

const dailyEstimates: Record<
  string,
  readonly [string, number, number, number, number]
> = {
  cairo: ['EGP', 575, 2750, 265, 420],
  luxor: ['EGP', 475, 2450, 235, 510],
  paris: ['EUR', 48, 145, 13, 24],
  london: ['GBP', 42, 132, 12, 22],
  tokyo: ['JPY', 5400, 15700, 1250, 2300],
};

type SeedBudgetEntry = {
  _id: Types.ObjectId;
  category: string;
  amount: Types.Decimal128;
  currency: string;
};
type SeedDay = {
  _id: Types.ObjectId;
  cityId: string;
  budgetEntries?: SeedBudgetEntry[];
};

export function addEstimatedItineraryCosts(fixtures: Fixture[]): void {
  for (const { key, values } of fixtures.filter(
    ({ model }) => model === 'Itinerary',
  )) {
    // Preserve the official fixed-total and mixed-currency evaluation cases.
    if (key === 'I4' || key === 'I5') continue;
    const days = values.days as SeedDay[];
    days.forEach((day, index) => {
      const estimates = dailyEstimates[day.cityId];
      if (!estimates) return;
      const [currency, food, accommodation, transport, activities] = estimates;
      const variation = 1 + ((index % 5) - 2) * 0.05;
      const categories: [string, number][] = [
        ['Food', food],
        ['In-city Transport', transport],
        ['Activities', activities],
      ];
      if (index < days.length - 1 || days.length === 1)
        categories.push(['Accommodation', accommodation]);
      const existing = day.budgetEntries ?? [];
      day.budgetEntries = [
        ...existing,
        ...categories
          .filter(
            ([category]) =>
              !existing.some((entry) => entry.category === category),
          )
          .map(([category, value]) => ({
            _id: fixtureId(`${key}:expense:${index}:${category}`),
            category,
            amount: Types.Decimal128.fromString(
              String(Math.round(value * variation)),
            ),
            currency,
          })),
      ];
    });
    if ((values.transportCosts as unknown[] | undefined)?.length) continue;
    const switches = days.flatMap((day, i) => {
      const previous = days[i - 1];
      if (
        !previous ||
        previous.cityId === day.cityId ||
        !['cairo', 'luxor'].includes(day.cityId) ||
        !['cairo', 'luxor'].includes(previous.cityId)
      )
        return [];
      return [
        {
          _id: fixtureId(`${key}:intercity:${i}`),
          dayId: day._id,
          mode: 'Train',
          fromCityId: previous.cityId,
          toCityId: day.cityId,
          currency: 'EGP',
          amount: Types.Decimal128.fromString('1150'),
        },
      ];
    });
    if (switches.length) values.transportCosts = switches;
  }
}

export function itineraryCostBackfill(fixtures: Fixture[]) {
  return fixtures.flatMap(({ model, key, values }) => {
    if (model !== 'Itinerary' || key === 'I4' || key === 'I5') return [];
    const days = values.days as SeedDay[];
    const operations = days.flatMap((day) =>
      (day.budgetEntries ?? []).map((entry) => ({
        updateOne: {
          filter: {
            _id: fixtureId(key),
            days: {
              $elemMatch: {
                _id: day._id,
                cityId: day.cityId,
                budgetEntries: {
                  $not: { $elemMatch: { category: entry.category } },
                },
              },
            },
          },
          update: { $push: { 'days.$.budgetEntries': entry } },
          timestamps: false as const,
        },
      })),
    );
    const transport = values.transportCosts as unknown[] | undefined;
    return [
      ...operations,
      ...(transport?.length
        ? [
            {
              updateOne: {
                filter: {
                  _id: fixtureId(key),
                  'transportCosts.0': { $exists: false },
                },
                update: { $set: { transportCosts: transport } },
                timestamps: false as const,
              },
            },
          ]
        : []),
    ];
  });
}
