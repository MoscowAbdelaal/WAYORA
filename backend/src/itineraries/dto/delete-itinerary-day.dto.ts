import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { Equals, IsBoolean } from 'class-validator';

export class DeleteItineraryDayDto {
  @ApiProperty({ type: Boolean, enum: [true], example: true, description: 'Explicit confirmation after the user approves deleting the selected day.' })
  @Transform(({ obj, key }) => obj[key])
  @IsBoolean()
  @Equals(true, { message: 'Explicit confirmation is required to delete a day' })
  confirm!: boolean;
}
