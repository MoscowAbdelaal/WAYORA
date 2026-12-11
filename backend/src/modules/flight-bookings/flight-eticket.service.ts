import {
  ConflictException,
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import PDFDocument from 'pdfkit';
import { Model } from 'mongoose';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Airport } from '../../common/reference/airport.schema';
import type { AuthenticatedUser } from '../auth/auth-session.service';
import { FlightBookingStatus } from './flight-booking-status';
import { FlightBookingReadService } from './flight-booking-read.service';

type AirportTimeZone = Pick<Airport, 'iata_code' | 'name' | 'time_zone'>;

@Injectable()
export class FlightETicketService {
  constructor(
    private readonly bookings: FlightBookingReadService,
    @Optional() @InjectModel(Airport.name)
    private readonly airports?: Model<Airport>,
  ) {}

  async createTicket(actor: AuthenticatedUser, bookingId: string): Promise<Buffer> {
    const booking = await this.bookings.getBooking(actor, bookingId);
    if (![FlightBookingStatus.Confirmed, FlightBookingStatus.Completed].includes(booking.status)) {
      throw new ConflictException('An e-ticket is available only for a paid booking.');
    }
    if (!this.airports) {
      throw new ServiceUnavailableException('Airport reference data is unavailable.');
    }

    const codes = [...new Set(booking.segments.flatMap(({ flight }) => [
      flight.departureAirport,
      flight.arrivalAirport,
    ]))];
    const airports = await this.airports
      .find({ iata_code: { $in: codes } })
      .select('iata_code name time_zone')
      .lean<AirportTimeZone[]>()
      .exec();
    const byCode = new Map(airports.map((airport) => [airport.iata_code, airport]));
    if (codes.some((code) => !byCode.has(code))) {
      throw new ServiceUnavailableException('Airport reference data for this booking is unavailable.');
    }

    return renderFlightETicket(booking, byCode);
  }
}

function renderFlightETicket(
  booking: Awaited<ReturnType<FlightBookingReadService['getBooking']>>,
  airports: Map<string, AirportTimeZone>,
): Promise<Buffer> {
  const template = join(__dirname, 'pdf/wayora-flight-ticket-template.jpg');
  const bodyFont = join(__dirname, '../../itineraries/pdf/fonts/NotoSans-Regular.ttf');
  if (!existsSync(template) || !existsSync(bodyFont)) {
    return Promise.reject(new ServiceUnavailableException('Flight e-ticket design assets are unavailable.'));
  }

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 0, info: {
      Title: `Flight e-ticket ${booking.bookingReference}`,
      Author: 'WAYORA',
    } });
    const chunks: Buffer[] = [];
    let byteCount = 0;
    doc.on('data', (chunk: Buffer) => {
      byteCount += chunk.length;
      if (byteCount > 2 * 1024 * 1024) {
        doc.destroy(new Error('e-ticket exceeds the PDF size limit'));
        return;
      }
      chunks.push(chunk);
    });
    doc.on('error', () => reject(new ServiceUnavailableException('Flight e-ticket generation failed.')));
    doc.on('end', () => resolve(Buffer.concat(chunks)));

    try {
      doc.image(template, 0, 0, { width: doc.page.width, height: doc.page.height });
      doc.registerFont('TicketBody', bodyFont);
      doc.font('TicketBody').fontSize(17).fillColor('#fffaf0').text('WAYORA', 48, 37);
      doc.fontSize(9).fillColor('#fffaf0').text('FLIGHT E-TICKET', 415, 43, { width: 112, align: 'right' });

      doc.fontSize(8).fillColor('#6d294f').text('BOOKING REFERENCE', 48, 116);
      doc.fontSize(22).fillColor('#30202b').text(booking.bookingReference, 48, 132);
      doc.fontSize(8).fillColor('#6d294f').text('TOTAL PAID', 365, 116);
      doc.fontSize(15).fillColor('#30202b').text(
        formatAmount(booking.totalAmount.value, booking.totalAmount.currency),
        365,
        133,
        { width: 165 },
      );
      doc.fontSize(9).fillColor('#53664b').text(`STATUS  ${booking.status.toUpperCase()}`, 48, 166);
      doc.moveTo(48, 193).lineTo(531, 193).strokeColor('#d8cfbf').lineWidth(0.8).stroke();

      let top = 211;
      for (const segment of booking.segments) {
        const { flight } = segment;
        const departure = airports.get(flight.departureAirport)!;
        const arrival = airports.get(flight.arrivalAirport)!;
        doc.roundedRect(48, top, 485, 112, 8).lineWidth(0.8).strokeColor('#d8cfbf').stroke();
        doc.fontSize(8).fillColor('#6d294f').text(
          segment.direction === 'outbound' ? 'OUTBOUND' : 'RETURN',
          62,
          top + 12,
        );
        doc.fontSize(10).fillColor('#30202b').text(
          `${flight.airline.name} (${flight.airline.code})  ·  ${flight.flightNumber}  ·  ${segment.cabin.type}`,
          62,
          top + 27,
          { width: 455, ellipsis: true },
        );
        doc.fontSize(18).fillColor('#30202b').text(
          `${departure.iata_code}  →  ${arrival.iata_code}`,
          62,
          top + 47,
          { width: 455 },
        );
        doc.fontSize(8).fillColor('#596057').text(
          `${departure.name}  ·  ${formatLocal(flight.departureTime, departure.time_zone)}`,
          62,
          top + 78,
          { width: 216, ellipsis: true },
        );
        doc.text(
          `${arrival.name}  ·  ${formatLocal(flight.arrivalTime, arrival.time_zone)}`,
          293,
          top + 78,
          { width: 224, ellipsis: true },
        );
        top += 124;
      }

      doc.fontSize(11).fillColor('#6d294f').text('PASSENGERS', 48, top + 5);
      top += 24;
      for (const [index, passenger] of booking.passengers.entries()) {
        doc.fontSize(9).fillColor('#30202b').text(
          `${index + 1}.  ${passenger.firstName} ${passenger.lastName}`,
          48,
          top,
          { width: 330, ellipsis: true },
        );
        doc.fontSize(8).fillColor('#596057').text(
          `${passenger.extraBags} extra bag${passenger.extraBags === 1 ? '' : 's'}`,
          392,
          top + 1,
          { width: 135, align: 'right' },
        );
        top += 17;
      }
      doc.fontSize(8).fillColor('#596057').text(
        'Please present this ticket and valid identification at check-in.',
        48,
        Math.min(top + 20, 770),
        { width: 485 },
      );
      doc.end();
    } catch {
      doc.destroy();
      reject(new ServiceUnavailableException('Flight e-ticket generation failed.'));
    }
  });
}

function formatLocal(value: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone,
    timeZoneName: 'short',
  }).format(new Date(value));
}

function formatAmount(minorUnits: number, currency: string): string {
  return new Intl.NumberFormat('en', {
    style: 'currency',
    currency,
  }).format(minorUnits / 100);
}
