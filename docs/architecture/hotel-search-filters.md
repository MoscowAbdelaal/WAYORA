# Hotel Search Filters and Sorting (HTL-12)

`GET /api/hotels/search` keeps the HTL-11 criteria: location, check-in, check-out, guests, and room count. Optional filters are applied only to hotels that already pass those availability rules.

`minPrice` and `maxPrice` are inclusive nightly prices in minor units. The hotel's price is the cheapest free room that can take part in the requested stay. A room can take part when the other highest-occupancy free rooms, together with that room, can hold the guests. A room that is too small for a one-room search does not set the price. `minPrice` and `maxPrice` can be sent alone or together. Equal bounds are allowed. A greater minimum is rejected.

`minRating` is a whole number from 1 to 5. It compares the average stored when reviews are created, edited, or deleted. A hotel with no rating is excluded. Without `minRating`, unrated hotels stay in the results.

`sort` is `price` or `rating`. `order` is `asc` or `desc` and is rejected without `sort`. The default order is hotel name, then id. When prices or ratings are equal, name and then id stay ascending. Unrated hotels sort below every rated hotel.

The search loads hotel ids, applies availability and the price bounds, then sorts that set in MongoDB and loads full hotel documents only for the requested page. `criteria` is unchanged. `filters` echoes what was applied, using null for an omitted filter.

## Assumptions

- Prices use the same minor units already stored on rooms. There is no currency argument and no conversion.
- `minRating` is a whole number. A stored average of 4.2 passes a minimum of 4.
- The tie-breaker is hotel name, then id, both ascending.
