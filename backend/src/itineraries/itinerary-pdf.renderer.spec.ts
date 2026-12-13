import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ServiceUnavailableException } from '@nestjs/common';
import { ItineraryPdfData, ItineraryPdfRenderer } from './itinerary-pdf.renderer';

const fixture = (): ItineraryPdfData => JSON.parse(readFileSync(join(__dirname, '../../test/fixtures/itinerary-pdf.json'), 'utf8'));
async function parse(bytes: Buffer) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), useSystemFonts: false });
  const pdf = await task.promise;
  const pages: string[] = [], decoratedPages: boolean[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i), content = await page.getTextContent();
    pages.push(content.items.map((item) => 'str' in item ? item.str : '').join(' '));
    const operators = await page.getOperatorList();
    decoratedPages.push(operators.fnArray.some((operator) => operator === pdfjs.OPS.paintImageXObject || operator === pdfjs.OPS.paintJpegXObject));
  }
  const actions = await pdf.getJSActions(); await task.destroy();
  return { pages, text: pages.join('\n'), actions, decoratedPages };
}

describe('ITN-28 PDF generation and content', () => {
  it('produces a parseable PDF containing days, activities, original budgets and transport without mutating source data', async () => {
    const data = fixture(), before = JSON.stringify(data); const bytes = await new ItineraryPdfRenderer().render(data);
    expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
    const result = await parse(bytes);
    for (const text of [data.title, 'Cairo', 'Paris', 'Museum visit', '09:30', '360.50', '145.50', '200.00', 'USD', 'Train']) expect(result.text).toContain(text);
    expect(result.text.indexOf('Day 1 |')).toBeLessThan(result.text.indexOf('Day 2 |'));
    expect(result.text).toContain('WAYORA | ITINERARY'); expect(result.decoratedPages).toEqual(result.pages.map(() => true));
    expect(result.text).not.toContain('6aff00000000000000000006'); expect(JSON.stringify(data)).toBe(before);
    expect(result.actions).toBeNull();
  });
  it('paginates long notes and unbroken text without losing the final content and numbers all pages', async () => {
    const data = fixture(); data.days[0].notes = 'LONGSTART ' + 'A detailed stop on the itinerary. '.repeat(350) + 'X'.repeat(400) + ' LONGEND';
    const result = await parse(await new ItineraryPdfRenderer().render(data));
    expect(result.pages.length).toBeGreaterThan(2); expect(result.text).toContain('LONGSTART'); expect(result.text).toContain('LONGEND');
    expect(result.decoratedPages).toEqual(result.pages.map(() => true));
    result.pages.forEach((page, index) => expect(page).toContain(`Page ${index + 1} of ${result.pages.length}`));
  });
  it('preserves supported non-Latin text and makes unsupported symbols explicit rather than silently dropping them', async () => {
    const data = fixture(); data.days[1].notes = 'World \u{1F30D}';
    const result = await parse(await new ItineraryPdfRenderer().render(data));
    expect(result.text).toContain('\u0632\u064a\u0627\u0631\u0629 \u0627\u0644\u0645\u062a\u062d\u0641 \u0641\u064a \u0627\u0644\u0642\u0627\u0647\u0631\u0629'); expect(result.text).toContain('[U+1F30D]');
  });
  it('includes all 60 days in order with unpriced optional activity fields omitted safely', async () => {
    const data = fixture();
    data.days = Array.from({ length: 60 }, (_, index) => ({ ...data.days[0], dayNumber: index + 1,
      date: new Date(Date.UTC(2030, 11, 1 + index)).toISOString().slice(0, 10), notes: '', budgetEntries: [], bookingLinks: [],
      activities: [{ ...data.days[0].activities[0], name: `Free stop ${index + 1}`, description: '', time: undefined, cost: undefined, costCurrency: undefined }] }));
    const result = await parse(await new ItineraryPdfRenderer().render(data));
    let previous = -1;
    for (let day = 1; day <= 60; day++) { const position = result.text.indexOf(`Day ${day} |`); expect(position).toBeGreaterThan(previous); previous = position; }
    expect(result.text).toContain('Free stop 60'); expect(result.text).not.toContain('undefined');
  }, 20000);
  it('renders valid empty itineraries and optional unpriced activities without invented totals', async () => {
    const data = fixture(); data.days = []; data.cityGroups = []; data.transportCosts = [];
    data.budget = { status: 'complete', byCurrency: [], days: [], unresolvedCosts: [] };
    const result = await parse(await new ItineraryPdfRenderer().render(data));
    expect(result.text).toContain('No days have been added yet.'); expect(result.text).toContain('No priced budget sources');
    expect(result.text).not.toContain('undefined'); expect(result.text).not.toContain('NaN');
  });
  it('labels unresolved currency-less activity costs without guessing a currency', async () => {
    const data = fixture(); data.budget!.status = 'incomplete'; data.budget!.unresolvedCosts = [{ source: 'activity', id: 'legacy', dayId: data.days[0]._id.toString(), amount: '7.50', reason: 'missing-currency' }];
    const result = await parse(await new ItineraryPdfRenderer().render(data));
    expect(result.text).toContain('Incomplete budget'); expect(result.text).toContain('7.50 (currency not supplied)');
  });
  it('treats markup and PDF-looking user text as literal text, never executable document actions', async () => {
    const data = fixture(); data.days[0].notes = '<script>alert(1)</script> /OpenAction /JavaScript';
    const result = await parse(await new ItineraryPdfRenderer().render(data));
    expect(result.text).toContain('<script>alert(1)</script>'); expect(result.actions).toBeNull();
  });
  it('fails gracefully when required budget data is unavailable', async () => {
    const data = fixture(); data.budget = undefined;
    await expect(new ItineraryPdfRenderer().render(data)).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
  it('rejects oversized input instead of silently truncating it', async () => {
    const data = fixture(); data.days[0].notes = 'X'.repeat(1000001);
    await expect(new ItineraryPdfRenderer().render(data)).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
