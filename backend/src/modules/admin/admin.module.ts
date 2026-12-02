import { DynamicModule, Module, ModuleMetadata, Provider } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { User, UserSchema } from '../auth/schemas/user.schema';
import { AuthSession, AuthSessionSchema } from '../auth/schemas/auth-session.schema';
import { Airline, AirlineSchema } from '../airlines/schemas/airline.schema';
import { NotificationModule } from '../notifications/notification.module';
import { AdminAccountsController } from './admin-accounts.controller';
import { AdminAccountsService } from './admin-accounts.service';
import { AdminBookingsController } from './admin-bookings.controller';
import { AdminBookingsService } from './admin-bookings.service';
import { AdminModeratorsController } from './admin-moderators.controller';
import { AdminModeratorsService } from './admin-moderators.service';
import { AdminPasswordResetController } from './admin-password-reset.controller';
import { AdminPasswordResetService } from './admin-password-reset.service';
import { AdminProviderStatusController } from './admin-provider-status.controller';
import { AdminProviderStatusService } from './admin-provider-status.service';
import { AdminAuditLog, AdminAuditLogSchema } from './schemas/admin-audit-log.schema';
import { AdminAuditLogService } from './admin-audit-log.service';
import { AdminAuditLogController } from './admin-audit-log.controller';
import { AdminContentModerationController } from './admin-content-moderation.controller';
import { AdminContentModerationService } from './admin-content-moderation.service';
import { BlogPost, BlogPostSchema } from '../blog/schemas/blog-post.schema';
import { BlogComment, BlogCommentSchema } from '../blog/schemas/blog-comment.schema';
import { HotelReview, HotelReviewSchema } from '../hotels/schemas/hotel-review.schema';
import { Itinerary, ItinerarySchema } from '../../itineraries/schemas/itinerary.schema';
import { FlightBooking, FlightBookingSchema } from '../flight-bookings/schemas/flight-booking.schema';
import { AdminBookingAnalyticsController } from './admin-booking-analytics.controller';
import { AdminBookingAnalyticsService } from './admin-booking-analytics.service';
import { Hotel, HotelSchema } from '../hotels/schemas/hotel.schema';
import { City, CitySchema } from '../../common/reference/city.schema';
import { AdminSelectionOptionsController } from './admin-selection-options.controller';
import { AdminSelectionOptionsService } from './admin-selection-options.service';

@Module({})
export class AdminModule {
  static forRoot(options: AdminModuleOptions = {}): DynamicModule {
    return {
      module: AdminModule,
      imports: [
        NotificationModule.forRoot(),
        ...(process.env.MONGODB_URI
          ? [MongooseModule.forFeature([
              { name: User.name, schema: UserSchema },
              { name: AuthSession.name, schema: AuthSessionSchema },
              { name: Airline.name, schema: AirlineSchema },
              { name: Hotel.name, schema: HotelSchema },
              { name: City.name, schema: CitySchema },
              { name: AdminAuditLog.name, schema: AdminAuditLogSchema },
              { name: BlogPost.name, schema: BlogPostSchema },
              { name: BlogComment.name, schema: BlogCommentSchema },
              { name: HotelReview.name, schema: HotelReviewSchema },
              { name: Itinerary.name, schema: ItinerarySchema },
              { name: FlightBooking.name, schema: FlightBookingSchema },
            ])]
          : []),
        ...(options.imports ?? []),
      ],
      controllers: [
        AdminAccountsController,
        AdminBookingsController,
        AdminBookingAnalyticsController,
        AdminSelectionOptionsController,
        AdminModeratorsController,
        AdminPasswordResetController,
        AdminProviderStatusController,
        AdminAuditLogController,
        AdminContentModerationController,
      ],
      providers: [
        AdminAccountsService,
        AdminBookingsService,
        AdminBookingAnalyticsService,
        AdminSelectionOptionsService,
        AdminModeratorsService,
        AdminPasswordResetService,
        AdminProviderStatusService,
        AdminAuditLogService,
        AdminContentModerationService,
        ...(options.providers ?? []),
      ],
    };
  }
}

export interface AdminModuleOptions {
  imports?: ModuleMetadata['imports'];
  providers?: Provider[];
}
