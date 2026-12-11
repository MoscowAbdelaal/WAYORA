import { FlightETicketService } from './flight-eticket.service';
import { FlightBookingReadService } from './flight-booking-read.service';
import { FlightBookingReadResponseDto } from './dto/flight-booking-read-response.dto';
import { FlightBookingStatus } from './flight-booking-status';
import { TripType } from '../flights/round-trip';
import { Airport } from '../../common/reference/airport.schema';
import { Model } from 'mongoose';

const bookingFixture = (tripType: TripType): FlightBookingReadResponseDto => ({
  id: '6b1c34a19a042a176b543782',
  bookingReference: 'A6RA6QPW',
  tripType,
  status: FlightBookingStatus.Confirmed,
  segments: [
    {
      direction: 'outbound',
      flight: {
        id: '6b1c34a19a042a176b543781',
        flightNumber: 'WA777',
        airline: { name: 'Wayora Air', code: 'WA' },
        departureAirport: 'CAI',
        arrivalAirport: 'LHR',
        departureTime: '2040-02-01T10:00:00.000Z',
        arrivalTime: '2040-02-01T14:00:00.000Z',
      },
      cabin: { id: '6b1c34a19a042a176b543780', type: 'Economy' },
    },
    ...(tripType === TripType.RoundTrip ? [{
      direction: 'return' as const,
      flight: {
        id: '6b1c34a19a042a176b543783',
        flightNumber: 'WA778',
        airline: { name: 'Wayora Air', code: 'WA' },
        departureAirport: 'LHR',
        arrivalAirport: 'CAI',
        departureTime: '2040-02-10T12:00:00.000Z',
        arrivalTime: '2040-02-10T20:00:00.000Z',
      },
      cabin: { id: '6b1c34a19a042a176b543784', type: 'Economy' },
    }] : []),
  ],
  passengers: [{ id: 'passenger-1', firstName: 'Amira', lastName: 'Hassan', email: 'amira@example.test', extraBags: 1 }],
  totalAmount: { value: 56608, currency: 'EGP' },
  createdAt: '2040-01-01T00:00:00.000Z',
  holdExpiresAt: null,
});

async function readPdf(buffer: Buffer) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = pdfjs.getDocument({ data: new Uint8Array(buffer), useSystemFonts: false });
  const pdf = await task.promise;
  const page = await pdf.getPage(1);
  const content = await page.getTextContent();
  const operators = await page.getOperatorList();
  const text = content.items.map((item) => 'str' in item ? item.str : '').join(' ');
  await task.destroy();
  return { text, operators, constructPath: pdfjs.OPS.constructPath };
}

describe('Flight e-ticket PDF details', () => {
  async function generate(tripType: TripType) {
    const booking = bookingFixture(tripType);
    const bookings = { getBooking: jest.fn().mockResolvedValue(booking) } as unknown as FlightBookingReadService;
    const airportsQuery = {
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([
        { iata_code: 'CAI', name: 'Cairo International Airport', time_zone: 'Africa/Cairo' },
        { iata_code: 'LHR', name: 'Heathrow Airport', time_zone: 'Europe/London' },
      ]),
    };
    const airports = { find: jest.fn().mockReturnValue(airportsQuery) } as unknown as Model<Airport>;
    const service = new FlightETicketService(bookings, airports);
    return service.createTicket({ id: 'traveler-id', role: 'Registered User' } as never, booking.id);
  }

  it.each([
    [TripType.OneWay, 'ONE-WAY TRIP'],
    [TripType.RoundTrip, 'ROUND TRIP'],
  ])('marks %s travel and includes a scannable-reference barcode', async (tripType, label) => {
    const pdf = await readPdf(await generate(tripType));

    expect(pdf.text).toContain(label);
    expect(pdf.text).toContain('BOOKING REFERENCE BARCODE');
    expect(pdf.text).toContain('A6RA6QPW');
    // The Code 39 barcode is drawn as individual vector paths, not a decorative text glyph.
    expect(pdf.operators.fnArray.filter((operator) => operator === pdf.constructPath).length).toBeGreaterThanOrEqual(50);
  });
});
