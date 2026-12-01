import { Controller, Get, Param, Query, Req, Res } from '@nestjs/common';
import { ApiBadRequestResponse, ApiCookieAuth, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiProduces, ApiServiceUnavailableResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import type { Response } from 'express';
import type { AuthenticatedRequest } from '../modules/auth/access-token.guard';
import { Authorize } from '../modules/authorization/authorize.decorator';
import { ItineraryPdfQueryDto } from './dto/itinerary-pdf-query.dto';
import { ItineraryPdfService } from './itinerary-pdf.service';

@ApiTags('Itinerary PDF export')
@ApiCookieAuth('accessCookie')
@Controller('itineraries/:id/pdf')
export class ItineraryPdfController {
  constructor(private readonly pdf: ItineraryPdfService) {}
  @Get() @Authorize()
  @ApiProduces('application/pdf')
  @ApiOperation({ summary: 'Export an accessible itinerary PDF (ITN-28)', description: 'Authenticated owner of a Private itinerary or authenticated available Public reader. Uses current saved day order, activities, transport, original-currency budgets and linked-booking contributions. Public export omits private booking references. disposition=inline opens a print-capable browser preview; default attachment downloads. No files, booking mutations or external media/FX requests.' })
  @ApiOkResponse({ schema: { type: 'string', format: 'binary' }, description: 'Complete A4 PDF with pagination and a safe generated filename.' })
  @ApiUnauthorizedResponse({ description: 'Authentication required.' })
  @ApiNotFoundResponse({ description: 'Missing/malformed/inaccessible itinerary or unavailable Public author.' })
  @ApiBadRequestResponse({ description: 'Invalid disposition or unknown query field.' })
  @ApiServiceUnavailableResponse({ description: 'Required source data/fonts unavailable, PDF generation failed or export exceeds documented limits.' })
  async export(@Param('id') id: string, @Query() query: ItineraryPdfQueryDto, @Req() req: AuthenticatedRequest, @Res() res: Response) {
    const result = await this.pdf.export(id, req.authUser);
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `${query.disposition}; filename="${result.filename}"`,
      'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.send(result.bytes);
  }
}
