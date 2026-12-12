import type { FlightSearchResponse, TripType } from './flights';

export type ItineraryVisibility = 'Private' | 'Public';

export interface ItineraryCity {
  city_id: string;
  name: string;
  country_code: string;
}

export interface ItineraryFlightSearchResponse {
  itineraryId: string;
  destinationCity: ItineraryCity;
  departureAirport: string;
  tripType: TripType;
  departureDate: string;
  returnDate: string | null;
  destinationAirports: string[];
  status: 'searched' | 'unsupported-destination';
  reason: 'no-airports-for-city' | 'no-distinct-destination-airport' | null;
  results: Array<{ arrivalAirport: string; search: FlightSearchResponse }>;
}

export interface ItineraryCountry {
  code: string;
  name: string;
}

export interface ItineraryActivity {
  _id: string;
  name: string;
  description: string;
  time?: string | null;
  cost?: number | null;
  costCurrency?: string | null;
  attractionId?: string | null;
}

export interface ItineraryBudgetEntry {
  _id: string;
  category: string;
  amount: number;
  currency: string;
}

export interface ItineraryDay {
  _id: string;
  cityId: string;
  notes: string;
  dayNumber: number;
  date: string;
  city: ItineraryCity;
  activities: ItineraryActivity[];
  budgetEntries: ItineraryBudgetEntry[];
}

export interface ItineraryTransportCost {
  _id: string;
  mode: string;
  fromCityId: string;
  toCityId: string;
  amount: number;
  currency: string;
  dayId: string;
}

export interface ItineraryCityGroup {
  cityId: string;
  city: ItineraryCity;
  dayIds: string[];
  startDayNumber: number;
  endDayNumber: number;
  numberOfDays: number;
  startDate: string;
  endDate: string;
  budgetSubtotals?: ItineraryBudgetCurrencyTotals[];
  budgetStatus?: 'complete' | 'incomplete';
  unresolvedCosts?: Array<{ source: 'activity'; id: string; dayId: string; amount: string; reason: 'missing-currency' }>;
}

export interface Itinerary {
  _id: string;
  ownerId?: string;
  title: string;
  countries: ItineraryCountry[];
  cities: ItineraryCity[];
  cityIds: string[];
  startDate: string;
  numberOfDays: number;
  visibility: ItineraryVisibility;
  days: ItineraryDay[];
  transportCosts: ItineraryTransportCost[];
  cityGroups: ItineraryCityGroup[];
  createdAt: string;
  updatedAt: string;
  author?: { _id: string; name: string };
}

export interface ItineraryPage {
  items: Itinerary[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface ItineraryBudgetCurrencyTotals {
  currency: string;
  categories: Record<string, string>;
  intercityTransport: string;
  total: string;
}

export interface ItineraryBudgetDay {
  dayId: string;
  dayNumber: number;
  date: string;
  status: 'complete' | 'incomplete';
  byCurrency: ItineraryBudgetCurrencyTotals[];
  unresolvedCosts: Array<{ source: string; id: string; dayId: string; amount: string; reason: string }>;
}

export interface ItineraryBudgetSummary {
  status: 'complete' | 'incomplete';
  byCurrency: ItineraryBudgetCurrencyTotals[];
  unresolvedCosts: Array<{ source: string; id: string; dayId: string; amount: string; reason: string }>;
  days: ItineraryBudgetDay[];
}

export interface ConvertedItineraryBudget extends ItineraryBudgetSummary {
  conversion: {
    targetCurrency: string;
    categories: Record<string, string>;
    intercityTransport: string;
    total: string;
    status: 'complete' | 'incomplete';
    days: Array<{ dayId: string; dayNumber: number; date: string; total: string; categories: Record<string, string>; intercityTransport: string }>;
    appliedRates: Array<{ sourceCurrency: string; targetCurrency: string; numerator: string; denominator: string; rateDate: string | null; kind: string }>;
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

export type PublicItineraryPage = ItineraryPage;

export interface PublicItineraryDetail extends Itinerary {
  ownerId?: never;
  author: { _id: string; name: string };
  budget: ItineraryBudgetSummary;
}

export interface ItineraryImage {
  id: string;
  entityType: string;
  entityId: string;
  mimeType: string;
  size: number;
  url: string;
}
