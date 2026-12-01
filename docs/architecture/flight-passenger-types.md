# Flight passenger types (FLT-12(b))

Workbook FLT-12(b): "passenger types adult (12+), child (2-11) and infant (<2): adults and children pay the cabin fare and occupy a seat, infants pay 10% of the fare and occupy no seat, each booking needs at least one adult and no more infants than adults, and the type is validated against the date of birth (FLT-19)."

FLT-19 captures each passenger's full name, date of birth and passport/ID number. The rules above live in one shared helper in the Flights module, `backend/src/modules/flights/passenger-type.ts`. The booking flows call it instead of re-implementing the rules.

## Rules and team decisions

| Rule | Behaviour |
| --- | --- |
| Type from age | Infant: under 2. Child: 2 to 11. Adult: 12 or older. Age is in completed years. |
| Age date | The **outbound** flight's local departure date (`flight.departureLocalDate`). One type applies to the whole booking, so a round trip never changes a passenger's type or fare between segments. |
| 29 February birthdays | Completed on 1 March in non-leap years. |
| Seats | Adults and children occupy a seat on every segment. Infants occupy none. |
| Fare | Adults and children pay the cabin fare. Infants pay 10% of it in whole minor units, **rounded half up** (45055 → 4506). |
| Ratio | At least one adult; no more infants than adults. |
| Date of birth | A real `YYYY-MM-DD` date, not after the booking date. A declared type, if the flow asks for one, must match it. |

## Helper API

| Function | Use |
| --- | --- |
| `classifyPassengers(passengers, departureLocalDate, today, field?)` | Classifies every passenger and checks the date-of-birth, declared-type and ratio rules. Returns `{ types, errors }`, where `errors` are GEN-02 field errors (`passengers.<i>.dateOfBirth`, `passengers.<i>.type`, `passengers`). |
| `seatsRequired(types)` | Seats to hold on each segment (adults + children). |
| `passengerFare(type, cabinFare)` | Fare for one passenger in minor units. |
| `occupiesSeat(type)`, `ageOn(dob, date)`, `passengerTypeForAge(age)` | Building blocks. |

## Flight search

`GET /api/flights/search` keeps its `passengers` parameter. It means **seat-taking passengers** (adults + children). Infants are not counted and never reduce availability. The response and the ITN-26 itinerary search are unchanged.

## Integration still to do (coordinate with the FLT-19/FLT-21/FLT-22 owner)

The flight-booking module does not yet store passenger types or dates of birth. Today every passenger is charged the cabin fare and takes a seat (`seats: passengers.length`). To complete FLT-12(b) there:

1. **FLT-19:** add `dateOfBirth` and the passport/ID number to the passenger DTO and snapshot. Optionally add `type`, which `classifyPassengers` checks against the date of birth.
2. **Booking creation and summary (FLT-19, FLT-21):** call `classifyPassengers(passengers, outboundFlight.departureLocalDate, today)`. Merge its `errors` into the field-level `400`. Store each passenger's type.
3. **Holds (FLT-22):** hold `seatsRequired(types)` seats per segment instead of `passengers.length`. The same count applies to `confirmHeldSeats`, release and cancellation.
4. **Pricing:** use `passengerFare(type, cabin.price)` per passenger and segment.
5. **Seat selection (FLT-28):** infants occupy no seat, so the seat endpoint should reject them.

Open question: whether infants may buy extra bags (FLT-08/FLT-19) is not defined by the workbook.
