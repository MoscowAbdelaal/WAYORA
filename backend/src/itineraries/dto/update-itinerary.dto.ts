// update-itinerary.dto.ts
import { PartialType } from '@nestjs/swagger';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, ValidateIf } from 'class-validator';
import { CreateItineraryDto } from './create-itinerary.dto';

export class UpdateItineraryDto extends PartialType(CreateItineraryDto) {
  @ApiPropertyOptional({ enum: ['Public', 'Private'], description: 'Only the owner may change visibility.' })
  @ValidateIf((_object, value) => value !== undefined)
  @IsIn(['Public', 'Private'])
  visibility?: 'Public' | 'Private';
}
