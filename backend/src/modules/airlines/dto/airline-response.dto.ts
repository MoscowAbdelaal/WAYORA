import { ApiProperty } from '@nestjs/swagger';

export class AirlineLogoResponseDto {
  @ApiProperty({ example: '6712f8a64ed426807929a123', description: 'GEN-08 media asset ID.' })
  assetId!: string;

  @ApiProperty({ example: 'http://localhost:4000/api/media/files/0193e35c-2a4a-7c10-8f8d-402f7731491a.png' })
  url!: string;
}

export class AirlineResponseDto {
  @ApiProperty({ example: '6712f8a64ed426807929a456' })
  id!: string;

  @ApiProperty({ example: 'EgyptAir' })
  name!: string;

  @ApiProperty({ example: 'MS', description: 'Two-character IATA airline code.' })
  code!: string;

  @ApiProperty({ type: AirlineLogoResponseDto })
  logo!: AirlineLogoResponseDto;
}
