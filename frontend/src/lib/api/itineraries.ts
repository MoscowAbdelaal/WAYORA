import { apiClient } from './client';

export interface PageResult<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface CountryRef { code: string; name: string }
export interface CityRef { city_id: string; name: string; country_code: string }
export interface Activity {
  _id: string;
  name: string;
  description: string;
  time?: string | null;
  cost?: number | null;
  costCurrency?: string | null;
  attractionId?: string | null;
}
export interface BudgetEntry {
  _id: string;
  category: 'Food' | 'Accommodation' | 'In-city Transport' | 'Activities';
  amount: number;
  currency: string;
}
export interface ItineraryDay {
  _id: string;
  cityId: string;
  notes: string;
  dayNumber: number;
  date: string;
  city: CityRef;
  activities: Activity[];
  budgetEntries: BudgetEntry[];
}
export interface TransportCost {
  _id: string;
  mode: string;
  fromCityId: string;
  toCityId: string;
  amount: number;
  currency: string;
  dayId: string;
}
export interface CurrencyTotals {
  currency: string;
  categories: Record<string, string>;
  intercityTransport: string;
  total: string;
}
export interface UnresolvedCost {
  source: 'activity';
  id: string;
  dayId: string;
  amount: string;
  reason: 'missing-currency';
}
export interface BudgetDaySummary {
  status: 'complete' | 'incomplete';
  byCurrency: CurrencyTotals[];
  unresolvedCosts: UnresolvedCost[];
  dayId: string;
  dayNumber: number;
  date: string;
}
export interface BudgetSummary {
  status: 'complete' | 'incomplete';
  byCurrency: CurrencyTotals[];
  unresolvedCosts: UnresolvedCost[];
  days: BudgetDaySummary[];
}
export interface ConvertedBudgetSummary extends BudgetSummary {
  conversion: {
    targetCurrency: string;
    categories: Record<string, string>;
    intercityTransport: string;
    total: string;
    status: 'complete' | 'incomplete';
    days: Array<{
      dayId: string;
      dayNumber: number;
      date: string;
      categories: Record<string, string>;
      intercityTransport: string;
      total: string;
      status: 'complete' | 'incomplete';
    }>;
    appliedRates: Array<{
      sourceCurrency: string;
      targetCurrency: string;
      sourceBaseRate: string;
      targetBaseRate: string;
      numerator: string;
      denominator: string;
      rateDate: string | null;
      kind: string;
    }>;
    rateDate: string | null;
    snapshotId: string | null;
    provider: string | null;
    baseCurrency: string | null;
    fetchedAt: string | null;
    providerDate: string | null;
    cached: boolean;
    stale: boolean;
    fallbackReason: string | null;
    rounding: string;
  };
}
export interface Itinerary {
  _id: string;
  ownerId?: string;
  title: string;
  countries: CountryRef[];
  cities: CityRef[];
  cityIds: string[];
  startDate: string;
  numberOfDays: number;
  visibility: 'Private' | 'Public';
  createdAt: string;
  updatedAt: string;
  days: ItineraryDay[];
  cityGroups: Array<{
    cityId: string;
    city: CityRef;
    dayIds: string[];
    startDayNumber: number;
    endDayNumber: number;
    numberOfDays: number;
    startDate: string;
    endDate: string;
    budgetSubtotals: CurrencyTotals[];
    unresolvedCosts: UnresolvedCost[];
    budgetStatus: 'complete' | 'incomplete';
  }>;
  transportCosts: TransportCost[];
  attribution?: { sourceItineraryId: string; authorId: string; authorName: string };
}
export interface PublicItinerary extends Omit<Itinerary, 'ownerId'> {
  author: { _id: string; name: string };
  budget?: BudgetSummary;
}
export interface CreateItineraryInput {
  title: string;
  countries: string[];
  startDate: string;
}
export interface ActivityInput {
  name: string;
  description?: string;
  time?: string | null;
  cost?: number | null;
  costCurrency?: string | null;
  attractionId?: string | null;
}

export const itineraryApi = {
  list: (page = 1, limit = 10) =>
    apiClient.get<PageResult<Itinerary>>('/itineraries', { page, limit }, { cache: 'no-store' }),
  create: (input: CreateItineraryInput) =>
    apiClient.post<Itinerary>('/itineraries', input),
  get: (id: string) => apiClient.get<Itinerary>(`/itineraries/${encodeURIComponent(id)}`, undefined, { cache: 'no-store' }),
  update: (id: string, input: Partial<CreateItineraryInput> & { visibility?: 'Private' | 'Public' }) =>
    apiClient.patch<Itinerary>(`/itineraries/${encodeURIComponent(id)}`, input),
  remove: (id: string) => apiClient.delete<{ deleted?: boolean }>(`/itineraries/${encodeURIComponent(id)}`),
  clone: (id: string) => apiClient.post<Itinerary>(`/itineraries/${encodeURIComponent(id)}/clone`),
  addDay: (id: string, input: { cityId: string; notes?: string }) =>
    apiClient.post<Itinerary>(`/itineraries/${encodeURIComponent(id)}/days`, input),
  updateDay: (id: string, dayId: string, input: { cityId?: string; notes?: string }) =>
    apiClient.patch<Itinerary>(`/itineraries/${encodeURIComponent(id)}/days/${encodeURIComponent(dayId)}`, input),
  deleteDay: (id: string, dayId: string) =>
    apiClient.delete<Itinerary>(`/itineraries/${encodeURIComponent(id)}/days/${encodeURIComponent(dayId)}`, {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirm: true }),
    }),
  reorderDay: (id: string, dayId: string, position: number) =>
    apiClient.patch<Itinerary>(`/itineraries/${encodeURIComponent(id)}/days/reorder`, { dayId, position }),
  addActivity: (id: string, dayId: string, input: ActivityInput) =>
    apiClient.post<Activity>(`/itineraries/${encodeURIComponent(id)}/days/${encodeURIComponent(dayId)}/activities`, input),
  reorderActivity: (id: string, dayId: string, activityId: string, position: number) =>
    apiClient.patch<Activity[]>(`/itineraries/${encodeURIComponent(id)}/days/${encodeURIComponent(dayId)}/activities/reorder`, { activityId, position }),
  updateActivity: (activityId: string, input: Partial<ActivityInput>) =>
    apiClient.patch<Activity>(`/activities/${encodeURIComponent(activityId)}`, input),
  removeActivity: (activityId: string) =>
    apiClient.delete<{ deleted: boolean }>(`/activities/${encodeURIComponent(activityId)}`),
  addBudget: (id: string, dayId: string, input: { category: BudgetEntry['category']; amount: number; currency: string }) =>
    apiClient.post<BudgetEntry>(`/itineraries/${encodeURIComponent(id)}/days/${encodeURIComponent(dayId)}/budgets`, input),
  updateBudget: (budgetId: string, input: Partial<{ category: BudgetEntry['category']; amount: number; currency: string }>) =>
    apiClient.patch<BudgetEntry>(`/budgets/${encodeURIComponent(budgetId)}`, input),
  removeBudget: (budgetId: string) =>
    apiClient.delete<{ deleted: boolean }>(`/budgets/${encodeURIComponent(budgetId)}`),
  addTransport: (id: string, input: Omit<TransportCost, '_id'>) =>
    apiClient.post<TransportCost>(`/itineraries/${encodeURIComponent(id)}/transport-costs`, input),
  updateTransport: (transportId: string, input: Partial<Omit<TransportCost, '_id'>>) =>
    apiClient.patch<TransportCost>(`/transport-costs/${encodeURIComponent(transportId)}`, input),
  removeTransport: (transportId: string) =>
    apiClient.delete<{ deleted: boolean }>(`/transport-costs/${encodeURIComponent(transportId)}`),
  budgetSummary: (id: string) =>
    apiClient.get<BudgetSummary>(`/itineraries/${encodeURIComponent(id)}/budget-summary`, undefined, { cache: 'no-store' }),
  convertedBudget: (id: string) =>
    apiClient.get<ConvertedBudgetSummary>(`/itineraries/${encodeURIComponent(id)}/budget-summary/converted`, undefined, { cache: 'no-store' }),
  publicSearch: (params: { page?: number; limit?: number; keyword?: string; country?: string; cityId?: string; minDuration?: number; maxDuration?: number }) =>
    apiClient.get<PageResult<PublicItinerary>>('/itineraries/public/search', params, { cache: 'no-store' }),
  publicDetail: (id: string) =>
    apiClient.get<PublicItinerary>(`/itineraries/public/${encodeURIComponent(id)}`, undefined, { cache: 'no-store' }),
};
