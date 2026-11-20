import { Controller, Get, Param, Query, Req, StreamableFile } from '@nestjs/common';
import {
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiProduces,
  ApiBadRequestResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../auth/access-token.guard';
import { UserRole } from '../auth/schemas/user.schema';
import { Authorize } from '../authorization/authorize.decorator';
import { FlightBookingsResponseDto } from './dto/flight-bookings-response.dto';
import { ListFlightBookingsQueryDto } from './dto/list-flight-bookings-query.dto';
import { FlightManifestService, PASSENGER_EXPORT_COLUMNS } from './flight-manifest.service';

const ACCESS_DOC =
  'Airline moderators only, for flights of the airline in their moderator assignment (read from the account, never ' +
  'from the request). Works for every flight status, including Cancelled and Departed flights.';
const FORBIDDEN_DOC =
  'Not an airline moderator (registered users, hotel moderators and administrators included), the moderator is not ' +
  'assigned to an existing airline, or the airline is deactivated.';
const NOT_FOUND_DOC = "Flight not found: unknown or malformed ID, or a flight of another airline (same response).";

@ApiTags('Flights')
@Controller('flights')
export class FlightManifestController {
  constructor(private readonly manifest: FlightManifestService) {}

  @Get(':id/bookings')
  @Authorize(UserRole.AirlineModerator)
  @ApiOperation({
    summary: "List a flight's bookings and seats remaining (FLT-29)",
    description:
      `${ACCESS_DOC}\n\n` +
      'Returns the flight, every configured cabin with seats remaining, and a page of its Confirmed, Cancelled and ' +
      'Completed bookings (oldest first). Pending Payment holds and Expired bookings are not listed. Round-trip ' +
      'bookings appear on both flights, each showing that segment (`segment`: Outbound or Return) and its cabin.\n\n' +
      'Seats remaining per cabin = totalSeats - bookedSeats - active heldSeats (FLT-22), never below 0; expired ' +
      'payment holds and Cancelled bookings do not reduce it.\n\n' +
      "Each booking has its reference, status, cabin, seat count and passengers' names with their selected seat " +
      '(FLT-28, null if none). No email, account, payment or amount data is returned.\n\n' +
      "GEN-06: `flight.schedule` gives the departure and arrival times in each airport's local time zone (with UTC " +
      'instants, IANA zones and the duration), in the same format as every other flight response.',
  })
  @ApiParam({ name: 'id', description: 'Flight ID' })
  @ApiOkResponse({ type: FlightBookingsResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid status, page or limit (field-level errors).' })
  @ApiUnauthorizedResponse({ description: 'Not signed in.' })
  @ApiForbiddenResponse({ description: FORBIDDEN_DOC })
  @ApiNotFoundResponse({ description: NOT_FOUND_DOC })
  @ApiServiceUnavailableResponse({
    description:
      "The database is not configured, or an airport of the flight is missing from the reference data or has no valid " +
      'IANA time zone (GEN-06: no guessed local time is returned).',
  })
  listBookings(
    @Req() request: AuthenticatedRequest,
    @Param('id') flightId: string,
    @Query() query: ListFlightBookingsQueryDto,
  ): Promise<FlightBookingsResponseDto> {
    return this.manifest.listBookings(request.authUser, flightId, query);
  }

  @Get(':id/passengers/export')
  @Authorize(UserRole.AirlineModerator)
  @ApiOperation({
    summary: "Export a flight's passenger list as CSV (FLT-29)",
    description:
      `${ACCESS_DOC}\n\n` +
      'Downloads `passengers-<flight number>-<departure local date>.csv` (UTF-8 with BOM, CRLF line endings): a header ' +
      `row (${PASSENGER_EXPORT_COLUMNS.join(', ')}) and one row per passenger of the flight's Confirmed and ` +
      'Completed bookings, sorted by last name then first name. Cancelled, Pending Payment and Expired bookings are ' +
      'not exported; a flight without passengers returns only the header row.\n\n' +
      'Values are escaped per RFC 4180, and values starting with =, +, -, @, tab or carriage return are prefixed ' +
      'with a single quote so spreadsheets do not run them as formulas.',
  })
  @ApiParam({ name: 'id', description: 'Flight ID' })
  @ApiProduces('text/csv')
  @ApiOkResponse({ description: 'The CSV file (Content-Type: text/csv; charset=utf-8, Content-Disposition: attachment).', schema: { type: 'string', format: 'binary' } })
  @ApiUnauthorizedResponse({ description: 'Not signed in.' })
  @ApiForbiddenResponse({ description: FORBIDDEN_DOC })
  @ApiNotFoundResponse({ description: NOT_FOUND_DOC })
  @ApiServiceUnavailableResponse({ description: 'The database is not configured.' })
  async exportPassengers(@Req() request: AuthenticatedRequest, @Param('id') flightId: string): Promise<StreamableFile> {
    const { fileName, csv } = await this.manifest.exportPassengers(request.authUser, flightId);
    return new StreamableFile(Buffer.from(csv, 'utf8'), {
      type: 'text/csv; charset=utf-8',
      disposition: `attachment; filename="${fileName}"`,
    });
  }
}
