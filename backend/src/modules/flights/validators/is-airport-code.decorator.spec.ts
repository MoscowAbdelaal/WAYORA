import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { IsAirportCode } from './is-airport-code.decorator';

class FlightRouteDto {
  @IsAirportCode()
  originAirport!: string;
}

async function check(value: unknown) {
  const dto = plainToInstance(FlightRouteDto, { originAirport: value });
  return { dto, errors: await validate(dto) };
}

describe('IsAirportCode', () => {
  it('normalizes a valid code to uppercase without surrounding whitespace', async () => {
    const { dto, errors } = await check(' cai ');
    expect(errors).toHaveLength(0);
    expect(dto.originAirport).toBe('CAI');
  });

  it.each(['CA', 'CAIR', 'C4I', '', 123, null])('rejects %p', async (value) => {
    const { errors } = await check(value);
    expect(errors).toHaveLength(1);
    expect(errors[0].property).toBe('originAirport');
  });
});
