import { BadRequestException, Injectable, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Airport } from '../common/reference/airport.schema';
import type { AuthenticatedUser } from '../modules/auth/auth-session.service';
import { AirportReferenceService } from '../modules/flights/airport-reference.service';
import { FlightSearchService, oneWayReturnParameterErrors } from '../modules/flights/flight-search.service';
import { validationFailed } from '../modules/flights/flights.service';
import { SearchFlightsQueryDto } from '../modules/flights/dto/search-flights-query.dto';
import { TripType } from '../modules/flights/round-trip';
import { ItinerariesService } from './itineraries.service';
import { ItineraryFlightSearchQueryDto } from './dto/itinerary-flight-search-query.dto';
import { ItineraryFlightSearchResponseDto } from './dto/itinerary-flight-search-response.dto';

@Injectable()
export class ItineraryFlightSearchService {
  constructor(private readonly itineraries: ItinerariesService, private readonly flights: FlightSearchService,
    private readonly references: AirportReferenceService,
    @Optional() @InjectModel(Airport.name) private readonly airports?: Model<Airport>) {}

  async search(id: string, actor: AuthenticatedUser, query: ItineraryFlightSearchQueryDto): Promise<ItineraryFlightSearchResponseDto> {
    const itinerary = await this.accessibleItinerary(id, actor);
    const origin = await this.references.requireAirport(query.departureAirport, 'departureAirport');
    if (!itinerary.days.length) throw new BadRequestException('Add an itinerary day with a canonical city before searching for flights');
    const tripType = query.tripType ?? TripType.OneWay;
    if (tripType === TripType.OneWay) {
      const errors = oneWayReturnParameterErrors(query);
      if (errors.length) throw validationFailed(errors);
    }
    if (!this.airports) throw new ServiceUnavailableException('Airport reference data unavailable');
    const city = itinerary.days[0].city;
    const destinations = await this.airports.find({ city_id: city.city_id }, { _id: 0, iata_code: 1, country_code: 1 }).sort({ iata_code: 1 }).lean().exec();
    if (destinations.some((airport) => airport.country_code !== city.country_code)) throw new ServiceUnavailableException('Destination airport country does not match the canonical itinerary city');
    const departureDate = query.departureDate ?? new Date(itinerary.startDate).toISOString().slice(0, 10);
    const returnDate = tripType === TripType.RoundTrip ? query.returnDate ?? itinerary.days[itinerary.days.length - 1].date : query.returnDate;
    const eligible = destinations.filter((airport) => airport.iata_code !== origin.iata_code);
    const response: ItineraryFlightSearchResponseDto = { itineraryId: id, destinationCity: city,
      departureAirport: origin.iata_code, tripType, departureDate, returnDate: returnDate ?? null,
      destinationAirports: destinations.map((airport) => airport.iata_code), results: [],
      status: eligible.length ? 'searched' : 'unsupported-destination',
      reason: eligible.length ? null : destinations.length ? 'no-distinct-destination-airport' : 'no-airports-for-city' };
    // Keep each route's original filtering, sorting, local-time rules and round-trip pairing intact.
    for (const airport of eligible) {
      const criteria = Object.assign(new SearchFlightsQueryDto(), query, { departureAirport: origin.iata_code,
        arrivalAirport: airport.iata_code, departureDate, ...(returnDate !== undefined ? { returnDate } : {}) });
      response.results.push({ arrivalAirport: airport.iata_code, search: await this.flights.find(criteria) });
    }
    return response;
  }

  private async accessibleItinerary(id: string, actor: AuthenticatedUser) {
    try { return await this.itineraries.detail(id, actor); }
    catch (error) {
      if (!(error instanceof NotFoundException)) throw error;
      return this.itineraries.publicDetail(id);
    }
  }
}
