import { apiClient } from './client';
import { env } from '../config/env';
import type { ApiError } from '../../types/api';
import type {
  ConvertedItineraryBudget,
  Itinerary,
  ItineraryActivity,
  ItineraryBudgetEntry,
  ItineraryBudgetSummary,
  ItineraryImage,
  ItineraryPage,
  ItineraryTransportCost,
  PublicItineraryDetail,
  PublicItineraryPage,
} from '../../types/itineraries';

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
  const url = `${env.apiUrl.replace(/\/$/, '')}${path}`;
  let response: Response;
  try {
    response = await fetch(url, { credentials: 'include', headers: { Accept: 'application/pdf' } });
  } catch (cause) {
    throw { statusCode: 0, timestamp: new Date().toISOString(), path, message: cause instanceof Error ? cause.message : 'Network error' } satisfies ApiError;
  }
  if (!response.ok) {
    let details: Partial<ApiError> = {};
    try { details = await response.json() as ApiError; } catch { /* retain the HTTP status if the response is not JSON */ }
    throw { statusCode: details.statusCode ?? response.status, timestamp: details.timestamp ?? new Date().toISOString(), path: details.path ?? path, message: details.message ?? 'PDF export failed.' } satisfies ApiError;
  }
  return response.blob();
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
