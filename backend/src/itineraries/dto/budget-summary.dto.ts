import { ApiProperty } from '@nestjs/swagger';

export class CurrencyBudgetTotalsDto {
  @ApiProperty({ example: 'EGP' }) currency!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' }, example: {
    Food: '10.00', Accommodation: '0.00', 'In-city Transport': '0.00', Activities: '5.00',
  } }) categories!: Record<string, string>;
  @ApiProperty({ type: String, example: '20.00', description: 'Intercity transport, kept separate from In-city Transport.' }) intercityTransport!: string;
  @ApiProperty({ type: String, example: '35.00', description: 'Exact decimal string in this source currency; no FX.' }) total!: string;
}
export class UnresolvedActivityCostDto {
  @ApiProperty({ enum: ['activity'] }) source!: 'activity';
  @ApiProperty() id!: string;
  @ApiProperty() dayId!: string;
  @ApiProperty({ type: String, example: '10.00' }) amount!: string;
  @ApiProperty({ enum: ['missing-currency'] }) reason!: 'missing-currency';
}
class BudgetTotalsDto {
  @ApiProperty({ enum: ['complete', 'incomplete'], description: 'Incomplete if legacy priced activities lack currency; byCurrency then contains known-currency amounts only.' }) status!: string;
  @ApiProperty({ type: [CurrencyBudgetTotalsDto] }) byCurrency!: CurrencyBudgetTotalsDto[];
  @ApiProperty({ type: [UnresolvedActivityCostDto] }) unresolvedCosts!: UnresolvedActivityCostDto[];
}
class DayBudgetTotalsDto extends BudgetTotalsDto {
  @ApiProperty() dayId!: string;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 60 }) dayNumber!: number;
  @ApiProperty({ format: 'date' }) date!: string;
}
export class BudgetSummaryDto extends BudgetTotalsDto {
  @ApiProperty({ type: [DayBudgetTotalsDto] }) days!: DayBudgetTotalsDto[];
}
