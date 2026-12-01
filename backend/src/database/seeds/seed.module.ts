import { DynamicModule, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import configuration from '../../config/configuration';
import { Airport, AirportSchema } from '../../common/reference/airport.schema';
import { Attraction, AttractionSchema } from '../../common/reference/attraction.schema';
import { City, CitySchema } from '../../common/reference/city.schema';
import { Country, CountrySchema } from '../../common/reference/country.schema';
import { Itinerary, ItinerarySchema } from '../../itineraries/schemas/itinerary.schema';
import { Favourite, FavouriteSchema } from '../../itineraries/schemas/favourite.schema';
import { AdminAuditLog, AdminAuditLogSchema } from '../../modules/admin/schemas/admin-audit-log.schema';
import { Airline, AirlineSchema } from '../../modules/airlines/schemas/airline.schema';
import { AuthSession, AuthSessionSchema } from '../../modules/auth/schemas/auth-session.schema';
import { User, UserSchema } from '../../modules/auth/schemas/user.schema';
import { BlogComment, BlogCommentSchema } from '../../modules/blog/schemas/blog-comment.schema';
import { BlogLike, BlogLikeSchema } from '../../modules/blog/schemas/blog-like.schema';
import { BlogPost, BlogPostSchema } from '../../modules/blog/schemas/blog-post.schema';
import { FlightBooking, FlightBookingSchema } from '../../modules/flight-bookings/schemas/flight-booking.schema';
import { Flight, FlightSchema } from '../../modules/flights/schemas/flight.schema';
import { FlightSeatAssignment, FlightSeatAssignmentSchema } from '../../modules/flights/schemas/flight-seat-assignment.schema';
import { HotelReservation, HotelReservationSchema } from '../../modules/hotel-bookings/schemas/hotel-reservation.schema';
import { HotelReview, HotelReviewSchema } from '../../modules/hotels/schemas/hotel-review.schema';
import { HotelRoom, HotelRoomSchema } from '../../modules/hotels/schemas/hotel-room.schema';
import { Hotel, HotelSchema } from '../../modules/hotels/schemas/hotel.schema';
import { MediaAsset, MediaAssetSchema } from '../../modules/media/schemas/media-asset.schema';
import { Notification, NotificationSchema } from '../../modules/notifications/schemas/notification.schema';
import { FlightBookingChange, FlightBookingChangeSchema } from '../../modules/payments/schemas/flight-booking-change.schema';
import { Payment, PaymentSchema } from '../../modules/payments/schemas/payment.schema';
import { PolicyAcceptance, PolicyAcceptanceSchema } from '../../modules/payments/schemas/policy-acceptance.schema';
import { Refund, RefundSchema } from '../../modules/payments/schemas/refund.schema';
import { ContentReport, ContentReportSchema } from '../../modules/reports/schemas/content-report.schema';
import { DatabaseModule } from '../database.module';

const models = [
  { name: Country.name, schema: CountrySchema },
  { name: City.name, schema: CitySchema },
  { name: Airport.name, schema: AirportSchema },
  { name: Attraction.name, schema: AttractionSchema },
  { name: User.name, schema: UserSchema },
  { name: AuthSession.name, schema: AuthSessionSchema },
  { name: Airline.name, schema: AirlineSchema },
  { name: Flight.name, schema: FlightSchema },
  { name: FlightSeatAssignment.name, schema: FlightSeatAssignmentSchema },
  { name: FlightBooking.name, schema: FlightBookingSchema },
  { name: Hotel.name, schema: HotelSchema },
  { name: HotelRoom.name, schema: HotelRoomSchema },
  { name: HotelReservation.name, schema: HotelReservationSchema },
  { name: HotelReview.name, schema: HotelReviewSchema },
  { name: PolicyAcceptance.name, schema: PolicyAcceptanceSchema },
  { name: Payment.name, schema: PaymentSchema },
  { name: Refund.name, schema: RefundSchema },
  { name: FlightBookingChange.name, schema: FlightBookingChangeSchema },
  { name: BlogPost.name, schema: BlogPostSchema },
  { name: BlogComment.name, schema: BlogCommentSchema },
  { name: BlogLike.name, schema: BlogLikeSchema },
  { name: Itinerary.name, schema: ItinerarySchema },
  { name: Favourite.name, schema: FavouriteSchema },
  { name: Notification.name, schema: NotificationSchema },
  { name: ContentReport.name, schema: ContentReportSchema },
  { name: AdminAuditLog.name, schema: AdminAuditLogSchema },
  { name: MediaAsset.name, schema: MediaAssetSchema },
];

/** Seed-only app context. Its caller must validate and supply a dedicated database URI first. */
@Module({})
export class SeedModule {
  static forSeedDatabase(uri: string): DynamicModule {
    return {
      module: SeedModule,
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          load: [configuration],
          envFilePath: ['.env.local', '.env', 'backend/.env'],
        }),
        DatabaseModule.forRoot(uri),
        MongooseModule.forFeature(models),
      ],
    };
  }
}
