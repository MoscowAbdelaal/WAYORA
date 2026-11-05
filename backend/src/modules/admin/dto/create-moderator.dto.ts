import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsIn, IsMongoId, IsNotEmpty, IsString, Matches, MinLength } from 'class-validator';
import { UserRole } from '../../auth/schemas/user.schema';

const MODERATOR_ROLES = [UserRole.HotelModerator, UserRole.AirlineModerator];

export class CreateModeratorDto {
  @ApiProperty({ example: 'Amina Hassan' })
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/, { message: 'name must not be blank' })
  name!: string;

  @ApiProperty({ example: 'amina.moderator@example.com' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail()
  email!: string;

  @ApiProperty({ enum: MODERATOR_ROLES, example: UserRole.AirlineModerator })
  @IsIn(MODERATOR_ROLES, { message: 'role must be Hotel Moderator or Airline Moderator' })
  role!: UserRole.HotelModerator | UserRole.AirlineModerator;

  @ApiProperty({
    example: '6712f8a64ed426807929a456',
    description: 'Hotel ID for a Hotel Moderator, or airline ID for an Airline Moderator.',
  })
  @IsMongoId()
  providerId!: string;

  @ApiProperty({ example: 'TempPass2026', minLength: 8, writeOnly: true })
  @IsString()
  @MinLength(8)
  @Matches(/^(?=.*[A-Za-z])(?=.*\d).+$/, {
    message: 'temporaryPassword must contain at least one letter and one digit',
  })
  temporaryPassword!: string;
}
