import { describe, expect, it } from 'vitest';
import { rankRecommendations, score } from './ranking';

describe('recommendation ranking', () => {
  it('uses transparent rating, review confidence, destination, and budget weights', () => {
    expect(score({ id: 'a', rating: 5, reviewCount: 100, priceMinor: 100 })).toBe(80);
    expect(score({ id: 'a', rating: 5, reviewCount: 100, priceMinor: 100, sameCity: true }, { budgetMinor: 100 })).toBe(100);
  });

  it('filters inactive, unavailable, past-dated, and excluded items and has a stable tie break', () => {
    const ranked = rankRecommendations([
      { id: 'z', rating: 4, reviewCount: 10, priceMinor: null },
      { id: 'a', rating: 4, reviewCount: 10, priceMinor: null },
      { id: 'inactive', rating: 5, reviewCount: 100, priceMinor: 1, active: false },
      { id: 'sold', rating: 5, reviewCount: 100, priceMinor: 1, available: false },
      { id: 'old', rating: 5, reviewCount: 100, priceMinor: 1, departureDate: '2026-12-01' },
      { id: 'booked', rating: 5, reviewCount: 100, priceMinor: 1 },
    ], { excludedIds: new Set(['booked']), today: '2026-12-02' });
    expect(ranked.map((item) => item.id)).toEqual(['a', 'z']);
  });
});
