import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { groupConsecutiveItineraryDays, StoredItineraryDay } from './itinerary-days';

/** Derived visits only: canonical city IDs are resolved by the shared reference layer. */
@Injectable()
export class ItineraryCityGroupingService {
  summarize(startDate: Date, days: StoredItineraryDay[]) {
    if (days.some((day) => typeof day.cityId !== 'string' || !day.cityId.trim())) {
      throw new ServiceUnavailableException('Itinerary day city reference is missing; repair reference data');
    }
    return groupConsecutiveItineraryDays(startDate, days).map((group) => ({
      ...group,
      // Unknown is not zero. ITN-14 must supply authoritative amounts/currencies.
      budgetSubtotal: null,
      budgetStatus: 'pending-itn14' as const,
    }));
  }
}
