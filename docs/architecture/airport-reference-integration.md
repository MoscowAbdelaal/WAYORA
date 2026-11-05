# Airport Reference Data Integration (FLT-02, GEN-12)

Airports are predefined, read-only reference data. Every record comes from the official `Airports.csv` dataset, and the API never creates, edits, or deletes airports. Flight creation (FLT-03), flight search (FLT-11), and airport-local time handling (GEN-06) must use the seeded records through `AirportReferenceService` and must not keep their own airport, city, country, or time-zone lists.

## Datasets and seeding

The official mock-data sheets are stored unchanged as `backend/src/database/seeds/data/{Countries,Cities,Airports}.csv`. Run the setup seed from `backend/`:

```bash
npm run seed
```

The seed runs only when you start it; it does not run on every application start. It reads `MONGODB_URI` from `backend/.env` and then:

1. Checks that each CSV has the exact official header and that no field is empty.
2. Validates the datasets before writing anything:
   - identifiers are unique;
   - every city's `country_code` exists in Countries;
   - every airport's `city_id` exists in Cities, its `country_code` exists in Countries, and the two match the city's country;
   - every `time_zone` is a region-based IANA identifier (fixed offsets such as `+02:00` are rejected).
3. Creates the unique indexes (`countries.code`, `cities.city_id`, `airports.iata_code`, `attractions.attraction_id`), then upserts countries, cities, airports, and attractions by those keys.

Rerunning the seed inserts nothing new. It restores any changed values to the official dataset values. `Attractions.csv` is seeded by GEN-12 as read-only reference data; attractions are not bookable inventory.

## Stored shape

| Collection | Fields (as supplied) | Unique key |
| --- | --- | --- |
| `airports` | `iata_code`, `name`, `city_id`, `country_code`, `time_zone` | `iata_code` |
| `cities` | `city_id`, `name`, `country_code` | `city_id` |
| `countries` | `code`, `name`, `currency` | `code` |
| `attractions` | `attraction_id`, `name`, `city_id` | `attraction_id` |
| `countries` | `code`, `name`, `currency` | `code` |

Schemas live in `backend/src/common/reference/`. Flight records should reference airports by `iata_code`.

## Using the service from flight modules

Import `FlightsModule` (or add providers to it) to inject `AirportReferenceService`:

```typescript
class CreateFlightDto {
  @IsAirportCode() // trims, uppercases, and requires a three-letter code
  originAirport!: string;

  @IsAirportCode()
  destinationAirport!: string;
}

const { originAirport, destinationAirport } = await this.airports.requireAirports({
  originAirport: dto.originAirport,
  destinationAirport: dto.destinationAirport,
});
const departureZone = originAirport.time_zone; // e.g. "Africa/Cairo"
```

- `requireAirports(fields)` checks every field against the seeded airports in one query. All unknown codes are rejected together with a field-level `400` (`errors: [{ field, messages }]`). A `503` means the reference data is unavailable or has not been seeded.
- `requireAirport(code, field)` and `getTimeZone(code, field)` are the single-value forms. The time zone is returned exactly as seeded, so time conversion should use the IANA identifier, not a fixed offset.
- `listAirports()` backs `GET /api/airports` and fills in city and country names from the seeded records.

`@IsAirportCode()` only checks the format. Always call `requireAirports()` in the service to confirm that the airport is in the predefined list.
