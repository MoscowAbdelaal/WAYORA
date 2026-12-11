import { apiClient } from './client';
import type {
  ConvertedItineraryBudget,
  Itinerary,
  ItineraryActivity,
  ItineraryBudgetEntry,
  ItineraryBudgetSummary,
  ItineraryImage,
  ItineraryFlightSearchResponse,
  ItineraryPage,
  ItineraryTransportCost,
  PublicItineraryDetail,
  PublicItineraryPage,
} from '../../types/itineraries';
import type { HotelSearchResponse } from '../../types/hotels';

export interface ItineraryInput {
  title: string;
  countries: string[];
  startDate: string;
}
export interface PublicItinerarySearch {
  page?: number;
  limit?: number;
  keyword?: string;
  country?: string;
  cityId?: string;
  minDuration?: number;
  maxDuration?: number;
}
export interface ActivityInput {
  name: string;
  description?: string;
  time?: string | null;
  cost?: number | null;
  costCurrency?: string | null;
  attractionId?: string | null;
}
export interface BudgetInput { category: string; amount: number; currency: string }
export interface TransportInput {
  mode: string;
  fromCityId: string;
  toCityId: string;
  amount: number;
  currency: string;
  dayId: string;
}
export interface ItineraryBookingLink {
  _id: string;
  dayId: string;
  bookingType: 'flight' | 'hotel';
  bookingId: string;
}

export const listItineraries = (page = 1, limit = 10) =>
  apiClient.get<ItineraryPage>('/itineraries', { page, limit });
export const getItinerary = (id: string) =>
  apiClient.get<Itinerary>(`/itineraries/${encodeURIComponent(id)}`, undefined, { cache: 'no-store' });
export const searchItineraryHotels = (id: string, query: { groupStartDayId: string; guests: number; rooms: number }) =>
  apiClient.get<HotelSearchResponse>(`/itineraries/${encodeURIComponent(id)}/hotels`, query, { cache: 'no-store' });
export const searchItineraryFlights = (id: string, query: {
  tripType: 'one-way' | 'round-trip';
  departureAirport: string;
  passengers: number;
  departureDate: string;
  returnDate?: string;
  page?: number;
  returnPage?: number;
}) => apiClient.get<ItineraryFlightSearchResponse>(`/itineraries/${encodeURIComponent(id)}/flights`, query, { cache: 'no-store' });
export const createItinerary = (input: ItineraryInput) => apiClient.post<Itinerary>('/itineraries', input);
export const updateItinerary = (id: string, input: Partial<ItineraryInput> & { visibility?: 'Private' | 'Public' }) =>
  apiClient.patch<Itinerary>(`/itineraries/${encodeURIComponent(id)}`, input);
export const deleteItinerary = (id: string) => apiClient.delete<{ message?: string }>(`/itineraries/${encodeURIComponent(id)}`);
export const addItineraryDay = (id: string, input: { cityId: string; notes?: string }) =>
  apiClient.post<Itinerary>(`/itineraries/${encodeURIComponent(id)}/days`, input);
export const updateItineraryDay = (id: string, dayId: string, input: { cityId?: string; notes?: string }) =>
  apiClient.patch<Itinerary>(`/itineraries/${encodeURIComponent(id)}/days/${encodeURIComponent(dayId)}`, input);
export const deleteItineraryDay = (id: string, dayId: string) =>
  apiClient.delete<Itinerary>(`/itineraries/${encodeURIComponent(id)}/days/${encodeURIComponent(dayId)}`, { body: JSON.stringify({ confirm: true }) });
export const reorderItineraryDay = (id: string, dayId: string, position: number) =>
  apiClient.patch<Itinerary>(`/itineraries/${encodeURIComponent(id)}/days/reorder`, { dayId, position });
export const reorderItineraryActivity = (id: string, dayId: string, activityId: string, position: number) =>
  apiClient.patch<{ dayId: string; activities: ItineraryActivity[] }>(`/itineraries/${encodeURIComponent(id)}/activities/reorder`, { dayId, activityId, position });
export const addActivity = (id: string, dayId: string, input: ActivityInput) =>
  apiClient.post<ItineraryActivity>(`/itineraries/${encodeURIComponent(id)}/days/${encodeURIComponent(dayId)}/activities`, input);
export const updateActivity = (activityId: string, input: ActivityInput) =>
  apiClient.patch<ItineraryActivity>(`/activities/${encodeURIComponent(activityId)}`, input);
export const deleteActivity = (activityId: string) =>
  apiClient.delete<{ deleted: boolean }>(`/activities/${encodeURIComponent(activityId)}`);
export const addBudgetEntry = (id: string, dayId: string, input: BudgetInput) =>
  apiClient.post<ItineraryBudgetEntry>(`/itineraries/${encodeURIComponent(id)}/days/${encodeURIComponent(dayId)}/budgets`, input);
export const updateBudgetEntry = (entryId: string, input: Partial<BudgetInput>) =>
  apiClient.patch<ItineraryBudgetEntry>(`/budgets/${encodeURIComponent(entryId)}`, input);
export const deleteBudgetEntry = (entryId: string) =>
  apiClient.delete<{ deleted: boolean }>(`/budgets/${encodeURIComponent(entryId)}`);
export const listTransportCosts = (id: string) =>
  apiClient.get<{ items: ItineraryTransportCost[] }>(`/itineraries/${encodeURIComponent(id)}/transport-costs`);
export const addTransportCost = (id: string, input: TransportInput) =>
  apiClient.post<ItineraryTransportCost>(`/itineraries/${encodeURIComponent(id)}/transport-costs`, input);
export const updateTransportCost = (entryId: string, input: Partial<TransportInput>) =>
  apiClient.patch<ItineraryTransportCost>(`/transport-costs/${encodeURIComponent(entryId)}`, input);
export const deleteTransportCost = (entryId: string) =>
  apiClient.delete<{ deleted: boolean }>(`/transport-costs/${encodeURIComponent(entryId)}`);
export const getBudgetSummary = (id: string) =>
  apiClient.get<ItineraryBudgetSummary>(`/itineraries/${encodeURIComponent(id)}/budget-summary`);
export const getConvertedBudget = (id: string) =>
  apiClient.get<ConvertedItineraryBudget>(`/itineraries/${encodeURIComponent(id)}/budget-summary/converted`);
export const searchPublicItineraries = (params: PublicItinerarySearch) =>
  apiClient.get<PublicItineraryPage>('/itineraries/public/search', params as Record<string, string | number | undefined>, { cache: 'no-store' });
export const getPublicItinerary = (id: string) =>
  apiClient.get<PublicItineraryDetail>(`/itineraries/public/${encodeURIComponent(id)}`, undefined, { cache: 'no-store' });
export const cloneItinerary = (id: string) =>
  apiClient.post<Itinerary>(`/itineraries/${encodeURIComponent(id)}/clone`);

export async function downloadItineraryPdf(id: string): Promise<Blob> {
  const path = `/itineraries/${encodeURIComponent(id)}/pdf`;
  return apiClient.getBlob(path, { headers: { Accept: 'application/pdf' } });
}
export const listActivityImages = (activityId: string) =>
  apiClient.get<{ images: ItineraryImage[] }>(`/activities/${encodeURIComponent(activityId)}/images`);
export const uploadActivityImages = (activityId: string, files: File[]) => {
  const form = new FormData();
  files.forEach((file) => form.append('files', file));
  return apiClient.postFormData<{ images: ItineraryImage[] }>(`/activities/${encodeURIComponent(activityId)}/images`, form);
};
export const removeActivityImage = (activityId: string, imageId: string) =>
  apiClient.delete<{ message: string }>(`/activities/${encodeURIComponent(activityId)}/images/${encodeURIComponent(imageId)}`);
export const listItineraryBookingLinks = (id: string) =>
  apiClient.get<{ items: ItineraryBookingLink[] }>(`/itineraries/${encodeURIComponent(id)}/bookings`);
export const addItineraryBookingLink = (id: string, input: Omit<ItineraryBookingLink, '_id'>) =>
  apiClient.post<ItineraryBookingLink>(`/itineraries/${encodeURIComponent(id)}/bookings`, input);
export const removeItineraryBookingLink = (id: string, linkId: string) =>
  apiClient.delete<{ deleted: boolean }>(`/itineraries/${encodeURIComponent(id)}/bookings/${encodeURIComponent(linkId)}`);
