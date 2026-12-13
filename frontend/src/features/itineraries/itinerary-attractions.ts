import type { ReferenceAttraction } from '../../types/reference-data';

export function getCityAttractionSuggestions(
  cityId: string,
  attractions: ReferenceAttraction[],
  plannedActivityNames: string[],
  limit = 5,
): ReferenceAttraction[] {
  const planned = new Set(plannedActivityNames.map((name) => name.trim().toLocaleLowerCase()));
  return attractions.filter((attraction) => attraction.city_id === cityId
    && !planned.has(attraction.name.trim().toLocaleLowerCase())).slice(0, limit);
}
