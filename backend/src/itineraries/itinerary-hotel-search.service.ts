import { Injectable, NotFoundException } from '@nestjs/common';
import type { AuthenticatedUser } from '../modules/auth/auth-session.service';
import { HotelSearchService } from '../modules/hotels/hotel-search.service';
import { ItinerariesService } from './itineraries.service';
import { ItineraryHotelSearchQueryDto } from './dto/itinerary-hotel-search-query.dto';

@Injectable()
export class ItineraryHotelSearchService {
  constructor(private readonly itineraries: ItinerariesService, private readonly hotels: HotelSearchService) {}

  async search(id: string, actor: AuthenticatedUser, query: ItineraryHotelSearchQueryDto) {
    const itinerary = await this.accessibleItinerary(id, actor);
    const group = itinerary.cityGroups.find((item) => item.dayIds[0]?.toString() === query.groupStartDayId.toLowerCase());
    if (!group) throw new NotFoundException('Itinerary city group not found; reload cityGroups and select its first day ID');
    const checkOut = new Date(`${group.endDate}T00:00:00.000Z`);
    checkOut.setUTCDate(checkOut.getUTCDate() + 1);
    // HTL-11 alone owns inventory, date, capacity, blocked-period and reservation rules.
    // Supplying both identifiers also validates the canonical city-country relationship.
    return this.hotels.search({ cityId: group.city.city_id, countryCode: group.city.country_code,
      checkIn: group.startDate, checkOut: checkOut.toISOString().slice(0, 10),
      guests: query.guests, rooms: query.rooms, page: query.page, limit: query.limit });
  }

  private async accessibleItinerary(id: string, actor: AuthenticatedUser) {
    try { return await this.itineraries.detail(id, actor); }
    catch (error) {
      // Only an ordinary owner miss may fall back to existing Public access rules.
      if (!(error instanceof NotFoundException)) throw error;
      return this.itineraries.publicDetail(id);
    }
  }
}
