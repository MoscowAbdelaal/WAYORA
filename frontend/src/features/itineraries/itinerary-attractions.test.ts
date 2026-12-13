import { describe, expect, it } from 'vitest';
import { getCityAttractionSuggestions } from './itinerary-attractions';

const attractions = [
  { attraction_id: 'museum', name: 'National Museum', city_id: 'cairo' },
  { attraction_id: 'tower', name: 'Cairo Tower', city_id: 'cairo' },
  { attraction_id: 'louvre', name: 'Louvre', city_id: 'paris' },
];

describe('getCityAttractionSuggestions', () => {
  it('returns only unplanned attractions for the selected city', () => {
    expect(getCityAttractionSuggestions('cairo', attractions, [' national museum '])).toEqual([attractions[1]]);
  });

  it('limits the number of suggestions', () => {
    expect(getCityAttractionSuggestions('cairo', attractions, [], 1)).toEqual([attractions[0]]);
  });
});
