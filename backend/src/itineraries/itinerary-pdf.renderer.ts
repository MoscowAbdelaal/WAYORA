import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import { join } from 'node:path';
import type { ItinerariesService } from './itineraries.service';

export type ItineraryPdfData = Awaited<ReturnType<ItinerariesService['detail']>>;
type FontCoverage = { hasGlyphForCodePoint(code: number): boolean };
type Fonts = { body: string; arabic: string; pageArt: string; coverage: { Body: FontCoverage; Arabic: FontCoverage } };

/** In-memory renderer using bundled artwork and selectable text only; no HTML, remote assets, script actions or persisted export files. */
@Injectable()
export class ItineraryPdfRenderer {
  private fonts?: Fonts;
  private loadFonts(): Fonts {
    if (!this.fonts) {
      const body = join(__dirname, 'pdf/fonts/NotoSans-Regular.ttf');
      const arabic = join(__dirname, 'pdf/fonts/NotoSansArabic-Regular.ttf');
      const pageArt = join(__dirname, 'pdf/wayora-itinerary-page-template.jpg');
      const fontkit = require('fontkit') as { openSync(path: string): FontCoverage };
      this.fonts = { body, arabic, pageArt, coverage: { Body: fontkit.openSync(body), Arabic: fontkit.openSync(arabic) } };
    }
    return this.fonts;
  }

  async render(itinerary: ItineraryPdfData): Promise<Buffer> {
    try {
      const fonts = this.loadFonts();
      if (!itinerary.budget) throw new ServiceUnavailableException('Itinerary budget data unavailable');
      return await new Promise<Buffer>((resolve, reject) => {
        const doc = new PDFDocument({ size: 'A4', margins: { top: 66, bottom: 54, left: 48, right: 48 },
          bufferPages: true, autoFirstPage: false, font: fonts.body,
          info: { Title: itinerary.title, Author: 'WAYORA', Subject: 'Current saved itinerary export' } });
        const chunks: Buffer[] = []; let bytes = 0, characters = 0, failed = false;
        const fail = (error: unknown) => {
          if (failed) return;
          failed = true;
          reject(error instanceof ServiceUnavailableException ? error : new ServiceUnavailableException('Itinerary PDF generation failed'));
          doc.destroy();
        };
        doc.on('data', (chunk: Buffer) => {
          bytes += chunk.length;
          if (bytes > 10 * 1024 * 1024) return fail(new ServiceUnavailableException('Itinerary PDF exceeds the 10 MiB export limit'));
          chunks.push(chunk);
        });
        doc.on('error', fail);
        doc.on('end', () => { if (!failed) resolve(Buffer.concat(chunks)); });
        doc.on('pageAdded', () => {
          if (doc.bufferedPageRange().count > 200) throw new ServiceUnavailableException('Itinerary PDF exceeds the 200-page export limit');
          doc.image(fonts.pageArt, 0, 0, { width: doc.page.width, height: doc.page.height });
        });
        try {
          doc.registerFont('Body', fonts.body).registerFont('Arabic', fonts.arabic).addPage();
          const width = doc.page.width - 96;
          const paragraph = (value: unknown, size = 10, color = '#30252D') => {
            // Remove non-printing controls from user text while retaining line breaks.
            // oxlint-disable-next-line no-control-regex
            const text = String(value ?? '').replace(/\r\n?/g, '\n').replace(/\t/g, '   ').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ');
            if (!text) return;
            characters += text.length;
            if (characters > 1000000) throw new ServiceUnavailableException('Itinerary text exceeds the PDF export limit');
            const runs: { font: 'Body' | 'Arabic'; text: string }[] = [];
            for (const char of text) {
              const code = char.codePointAt(0)!;
              const previous = runs.at(-1)?.font ?? 'Body';
              const font = /\s/u.test(char) ? previous : fonts.coverage.Body.hasGlyphForCodePoint(code) ? 'Body'
                : fonts.coverage.Arabic.hasGlyphForCodePoint(code) ? 'Arabic' : 'Body';
              const printable = /\s/u.test(char) || fonts.coverage[font].hasGlyphForCodePoint(code) ? char : `[U+${code.toString(16).toUpperCase()}]`;
              if (runs.at(-1)?.font === font) runs[runs.length - 1].text += printable;
              else runs.push({ font, text: printable });
            }
            const arabic = /[\u0600-\u06ff]/u.test(text);
            runs.forEach((run, index) => doc.font(run.font).fontSize(size).fillColor(color).text(run.text, {
              width, continued: index < runs.length - 1, lineGap: arabic ? 8 : 3,
              // Shape the entire Arabic run, bypassing PDFKit's per-word layout cache.
              ...(run.font === 'Arabic' ? { features: ['rlig'] } : {}),
              align: arabic && !/[A-Za-z]/.test(text) ? 'right' : 'left',
            }));
            doc.moveDown(0.3);
          };
          const section = (label: string) => {
            if (doc.y + 48 > doc.page.height - 54) doc.addPage();
            doc.moveDown(0.5); paragraph(label, 13, '#6F294F');
          };
          const amount = (value: unknown) => typeof value === 'number' ? value.toFixed(2) : String(value);
          const totals = (rows: NonNullable<ItineraryPdfData['budget']>['byCurrency']) => {
            for (const row of rows) {
              paragraph(`${row.currency} total: ${row.total}`, 11);
              for (const [category, value] of Object.entries(row.categories)) paragraph(`  ${category}: ${value} ${row.currency}`, 9);
              paragraph(`  Intercity Transport: ${row.intercityTransport} ${row.currency}`, 9);
            }
          };
          paragraph(itinerary.title, 23, '#6F294F');
          paragraph(`Start: ${new Date(itinerary.startDate).toISOString().slice(0, 10)} | Days: ${itinerary.days.length} | Visibility: ${itinerary.visibility}`, 10);
          paragraph(`Countries: ${itinerary.countries.map((c) => `${c.name} (${c.code})`).join(', ')}`, 10);
          if (itinerary.updatedAt) paragraph(`Last saved (UTC): ${new Date(itinerary.updatedAt).toISOString()}`, 8);
          const author = (itinerary as ItineraryPdfData & { author?: { name: string } }).author;
          if (author) paragraph(`Author: ${author.name}`, 10);
          if (itinerary.attribution) paragraph(`Cloned from ${itinerary.attribution.authorName}; source itinerary ${itinerary.attribution.sourceItineraryId}`, 9);
          section('Budget summary - original currencies');
          if (!itinerary.budget!.byCurrency.length) paragraph('No priced budget sources are recorded.');
          totals(itinerary.budget!.byCurrency);
          if (itinerary.budget!.status === 'incomplete') paragraph('Incomplete budget: some activity costs have no currency. No currency has been guessed.', 10, '#8B4B12');
          for (const unresolved of itinerary.budget!.unresolvedCosts) paragraph(`Unresolved activity amount: ${unresolved.amount} (currency not supplied)`, 9);
          if (itinerary.cityGroups.length) {
            section('City visits');
            for (const group of itinerary.cityGroups) paragraph(`${group.city.name} (${group.cityId}) | Days ${group.startDayNumber}-${group.endDayNumber} | ${group.startDate} to ${group.endDate}`, 9);
          }
          if (!itinerary.days.length) { section('Itinerary days'); paragraph('No days have been added yet.'); }
          const cityNames = new Map(itinerary.cities.map((c) => [c.city_id, c.name]));
          for (const day of itinerary.days) {
            section(`Day ${day.dayNumber} | ${day.date} | ${day.city.name} (${day.cityId})`);
            if (day.notes) { paragraph('Notes', 10, '#6F294F'); paragraph(day.notes); }
            paragraph('Activities', 10, '#6F294F');
            if (!day.activities.length) paragraph('No activities recorded.', 9);
            for (const activity of day.activities) {
              paragraph(`${activity.time ? activity.time + ' | ' : ''}${activity.name}`, 11);
              if (activity.description) paragraph(activity.description, 9);
              if (activity.cost != null) paragraph(`Cost: ${amount(activity.cost)} ${activity.costCurrency ?? '(currency not supplied)'}`, 9);
              if (activity.attractionId) paragraph(`Attraction reference: ${activity.attractionId}`, 8);
            }
            if (day.budgetEntries.length) {
              paragraph('Manual budget entries', 10, '#6F294F');
              for (const entry of day.budgetEntries) paragraph(`${entry.category}: ${amount(entry.amount)} ${entry.currency}`, 9);
            }
            const transport = itinerary.transportCosts.filter((entry) => entry.dayId.toString() === day._id.toString());
            for (const entry of transport) paragraph(`Transport: ${entry.mode} | ${cityNames.get(entry.fromCityId) ?? entry.fromCityId} to ${cityNames.get(entry.toCityId) ?? entry.toCityId} | ${amount(entry.amount)} ${entry.currency}`, 9);
            if (day.bookingLinks?.length) paragraph(`Linked bookings: ${day.bookingLinks.length} (eligible costs included in day totals; private booking details omitted)`, 9);
            const budget = itinerary.budget!.days.find((entry) => entry.dayId === day._id.toString());
            if (budget?.byCurrency.length) { paragraph('Day totals', 10, '#6F294F'); totals(budget.byCurrency); }
          }
          const range = doc.bufferedPageRange();
          for (let page = 0; page < range.count; page++) {
            doc.switchToPage(page);
            doc.font('Body').fontSize(8).fillColor('#FFF8EF').text('WAYORA | ITINERARY', 48, 15, { lineBreak: false });
            doc.moveTo(48, 45).lineTo(doc.page.width - 48, 45).strokeColor('#C9A66B').stroke();
            doc.font('Body').fontSize(8).fillColor('#5E5658').text(`Page ${page + 1} of ${range.count}`, 48, doc.page.height - 30, { lineBreak: false });
          }
          doc.end();
        } catch (error) { fail(error); }
      });
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      throw new ServiceUnavailableException('Itinerary PDF generation unavailable');
    }
  }
}
