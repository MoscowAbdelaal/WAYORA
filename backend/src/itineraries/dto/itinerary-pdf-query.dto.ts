import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';

export class ItineraryPdfQueryDto {
  @ApiPropertyOptional({ enum: ['attachment', 'inline'], default: 'attachment', description: 'Download, or open in the browser PDF viewer for printing.' })
  @IsOptional() @IsIn(['attachment', 'inline'])
  disposition: 'attachment' | 'inline' = 'attachment';
}
