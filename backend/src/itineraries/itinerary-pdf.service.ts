import { Injectable, NotFoundException } from '@nestjs/common';
import type { AuthenticatedUser } from '../modules/auth/auth-session.service';
import { ItinerariesService } from './itineraries.service';
import { ItineraryPdfRenderer } from './itinerary-pdf.renderer';

@Injectable()
export class ItineraryPdfService {
  constructor(private readonly itineraries: ItinerariesService, private readonly renderer: ItineraryPdfRenderer) {}
  async export(id: string, actor: AuthenticatedUser) {
    let itinerary;
    try { itinerary = await this.itineraries.detail(id, actor, true); }
    catch (error) {
      if (!(error instanceof NotFoundException)) throw error;
      itinerary = await this.itineraries.publicDetail(id);
    }
    return { bytes: await this.renderer.render(itinerary), filename: `itinerary-${id.toLowerCase()}.pdf` };
  }
}
