import { Transform } from 'class-transformer';
import { IsIn, IsNumber, IsString, Matches, Max, Min } from 'class-validator';
import { ApiProperty, PartialType } from '@nestjs/swagger';
import { BUDGET_CATEGORIES } from '../schemas/budget-entry.schema';
import type { BudgetCategory } from '../schemas/budget-entry.schema';

export class CreateBudgetEntryDto {
  @ApiProperty({ enum: BUDGET_CATEGORIES })
  @IsIn(BUDGET_CATEGORIES) category!: BudgetCategory;
  @ApiProperty({ type: Number, minimum: 0, maximum: 999999999.99, multipleOf: 0.01, example: 25.50 })
  @Transform(({ obj, key }) => obj[key])
  @IsNumber({ allowNaN: false, allowInfinity: false, maxDecimalPlaces: 2 }) @Min(0) @Max(999999999.99) amount!: number;
  @ApiProperty({ example: 'EGP', description: 'Seeded Countries.csv currency; independent of PLATFORM_CURRENCY.' })
  @Transform(({ obj, key }) => typeof obj[key] === 'string' ? obj[key].trim().toUpperCase() : obj[key])
  @IsString() @Matches(/^[A-Z]{3}$/) currency!: string;
}
export class UpdateBudgetEntryDto extends PartialType(CreateBudgetEntryDto, { skipNullProperties: false }) {}
export class BudgetEntryResponseDto extends CreateBudgetEntryDto { @ApiProperty() _id!: string; }

export class BudgetEntryListResponseDto {
  @ApiProperty({ type: [BudgetEntryResponseDto] }) items!: BudgetEntryResponseDto[];
}
