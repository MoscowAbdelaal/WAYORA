import { Transform } from 'class-transformer';
import { ValidateBy, ValidationOptions } from 'class-validator';

/** The issue requires accepted star values. No other in-repo document lists the scale, so HTL-01 accepts 1–5. */
export const HOTEL_STAR_MIN = 1;
export const HOTEL_STAR_MAX = 5;
export const HOTEL_NAME_MAX = 120;
export const HOTEL_ADDRESS_MAX = 300;
export const HOTEL_DESCRIPTION_MAX = 2000;
export const HOTEL_AMENITY_MAX = 80;
export const HOTEL_AMENITY_LIMIT = 30;

/** Local clock time used for hotel check-in and check-out. No seconds and no UTC offset. */
export const HOTEL_CLOCK_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export function hotelClockTimeMessage(field: 'checkInTime' | 'checkOutTime'): string {
  return `${field} must be a local time in HH:mm form, from 00:00 through 23:59`;
}

export const trimString = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export const normalizeCountryCode = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

/** Multipart fields arrive as strings. Accept an integer or a base-10 integer string and leave anything else for validation. */
export const toStarClassification = ({ value }: { value: unknown }) => {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && /^-?\d+$/.test(value.trim())) return Number(value.trim());
  return value;
};

/**
 * Amenities have no official catalog in the repository. Accept a JSON array string, one string,
 * or repeated multipart fields, then trim each entry. Uniqueness and length are validated afterwards.
 */
export const normalizeAmenities = ({ value }: { value: unknown }) => {
  if (value === undefined || value === null || value === '') return undefined;
  const items = amenityItems(value);
  if (!Array.isArray(items)) return value;
  return items.map((item) => (typeof item === 'string' ? item.trim() : item));
};

export function UniqueAmenities(options?: ValidationOptions) {
  return ValidateBy(
    {
      name: 'uniqueAmenities',
      validator: {
        validate(value: unknown) {
          if (!Array.isArray(value)) return true;
          const seen = new Set<string>();
          for (const item of value) {
            if (typeof item !== 'string') continue;
            const key = item.toLowerCase();
            if (seen.has(key)) return false;
            seen.add(key);
          }
          return true;
        },
        defaultMessage: () => 'amenities must not contain duplicates',
      },
    },
    options,
  );
}

function amenityItems(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.flatMap((item) => (typeof item === 'string' ? parseAmenityString(item) : [item]));
  }
  if (typeof value === 'string') return parseAmenityString(value);
  return value;
}

function parseAmenityString(value: string): unknown[] {
  const trimmed = value.trim();
  if (!trimmed.startsWith('[')) return [trimmed];
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    return Array.isArray(parsed) ? parsed : [trimmed];
  } catch {
    return [trimmed];
  }
}

export const Trimmed = () => Transform(trimString);
