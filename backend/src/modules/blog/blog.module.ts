import { DynamicModule, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  BlogAuthorsController,
  BlogCommentsController,
  BlogController,
  BlogTagsController,
} from './blog.controller';
import { BlogService } from './blog.service';
import { MediaModule } from '../media/media.module';
import { BlogPost, BlogPostSchema } from './schemas/blog-post.schema';
import { BlogComment, BlogCommentSchema } from './schemas/blog-comment.schema';
import { BlogLike, BlogLikeSchema } from './schemas/blog-like.schema';
import { User, UserSchema } from '../auth/schemas/user.schema';
import {
  Itinerary,
  ItinerarySchema,
} from '../../itineraries/schemas/itinerary.schema';

@Module({})
export class BlogModule {
  static forRoot(): DynamicModule {
    return {
      module: BlogModule,
      imports: [
        MediaModule.forRoot(),
        ...(process.env.MONGODB_URI
          ? [
              MongooseModule.forFeature([
                { name: BlogPost.name, schema: BlogPostSchema },
                { name: BlogComment.name, schema: BlogCommentSchema },
                { name: BlogLike.name, schema: BlogLikeSchema },
                { name: User.name, schema: UserSchema },
                { name: Itinerary.name, schema: ItinerarySchema },
              ]),
            ]
          : []),
      ],
      controllers: [
        BlogController,
        BlogTagsController,
        BlogCommentsController,
        BlogAuthorsController,
      ],
      providers: [BlogService],
      exports: [BlogService],
    };
  }
}
