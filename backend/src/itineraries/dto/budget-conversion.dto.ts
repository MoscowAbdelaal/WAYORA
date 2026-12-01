import { ApiProperty } from '@nestjs/swagger';
import { BudgetSummaryDto } from './budget-summary.dto';

class ConvertedTotalsDto {
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' }, description: 'Four category totals as exact two-decimal strings in targetCurrency.' }) categories!: Record<string, string>;
  @ApiProperty({ type: String, example: '10.00' }) intercityTransport!: string;
  @ApiProperty({ type: String, example: '125.50' }) total!: string;
  @ApiProperty({ enum: ['complete', 'incomplete'] }) status!: string;
}
class ConvertedDayDto extends ConvertedTotalsDto {
  @ApiProperty() dayId!: string;
  @ApiProperty({ type: 'integer' }) dayNumber!: number;
  @ApiProperty({ format: 'date' }) date!: string;
}
class AppliedRateDto {
  @ApiProperty() sourceCurrency!: string;
  @ApiProperty() targetCurrency!: string;
  @ApiProperty({ example: '0.8' }) sourceBaseRate!: string;
  @ApiProperty({ example: '50' }) targetBaseRate!: string;
  @ApiProperty({ example: '500', description: 'Exact target-per-source rational numerator.' }) numerator!: string;
  @ApiProperty({ example: '8', description: 'Exact target-per-source rational denominator.' }) denominator!: string;
  @ApiProperty({ type: String, format: 'date', nullable: true }) rateDate!: string | null;
  @ApiProperty({ enum: ['identity', 'cached-provider'] }) kind!: string;
}
class ConversionResultDto extends ConvertedTotalsDto {
  @ApiProperty() targetCurrency!: string;
  @ApiProperty({ type: [ConvertedDayDto] }) days!: ConvertedDayDto[];
  @ApiProperty({ type: [AppliedRateDto] }) appliedRates!: AppliedRateDto[];
  @ApiProperty({ type: String, format: 'date', nullable: true, description: 'Provider quote date, not the local refresh date; null if no foreign conversion is needed.' }) rateDate!: string | null;
  @ApiProperty({ type: String, nullable: true }) snapshotId!: string | null;
  @ApiProperty({ type: String, nullable: true }) provider!: string | null;
  @ApiProperty({ type: String, nullable: true }) baseCurrency!: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) fetchedAt!: string | null;
  @ApiProperty({ type: String, nullable: true }) providerDate!: string | null;
  @ApiProperty() cached!: boolean;
  @ApiProperty() stale!: boolean;
  @ApiProperty({ type: String, nullable: true, enum: ['refresh-in-progress', 'daily-refresh-failed', 'missing-current-pairs'] }) fallbackReason!: string | null;
  @ApiProperty({ example: 'half-up; 2 decimal places per day/source/category bucket' }) rounding!: string;
}
export class ConvertedBudgetSummaryDto extends BudgetSummaryDto {
  @ApiProperty({ type: ConversionResultDto }) conversion!: ConversionResultDto;
}
