import { DynamicModule, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ContentReport, ContentReportSchema } from './schemas/content-report.schema';
import { BlogPost, BlogPostSchema } from '../blog/schemas/blog-post.schema';
import { BlogComment, BlogCommentSchema } from '../blog/schemas/blog-comment.schema';
import { HotelReview, HotelReviewSchema } from '../hotels/schemas/hotel-review.schema';
import { Itinerary, ItinerarySchema } from '../../itineraries/schemas/itinerary.schema';
import { ReportsController } from './reports.controller';
import { AdminReportsController } from './admin-reports.controller';
import { ReportsService } from './reports.service';

@Module({})
export class ReportsModule {
  static forRoot(): DynamicModule {
    return {
      module: ReportsModule,
      imports: process.env.MONGODB_URI
        ? [
            MongooseModule.forFeature([
              { name: ContentReport.name, schema: ContentReportSchema },
              { name: BlogPost.name, schema: BlogPostSchema },
              { name: BlogComment.name, schema: BlogCommentSchema },
              { name: HotelReview.name, schema: HotelReviewSchema },
              { name: Itinerary.name, schema: ItinerarySchema },
            ]),
          ]
        : [],
      controllers: [ReportsController, AdminReportsController],
      providers: [ReportsService],
      exports: [ReportsService],
    };
  }
}
