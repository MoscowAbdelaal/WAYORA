import { DynamicModule, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module';
import { User, UserSchema } from '../auth/schemas/user.schema';
import { AuthorizationModule } from '../authorization/authorization.module';
import { MediaModule } from '../media/media.module';
import { BlogPostsController } from './blog-posts.controller';
import { BlogPostsService } from './blog-posts.service';
import { BlogPost, BlogPostSchema } from './schemas/blog-post.schema';

@Module({})
export class BlogModule {
  static forRoot(): DynamicModule {
    return {
      module: BlogModule,
      imports: [
        AuthModule.forRoot(),
        AuthorizationModule,
        MediaModule.forRoot(),
        ...(process.env.MONGODB_URI
          ? [
              MongooseModule.forFeature([
                { name: BlogPost.name, schema: BlogPostSchema },
                { name: User.name, schema: UserSchema },
              ]),
            ]
          : []),
      ],
      controllers: [BlogPostsController],
      providers: [BlogPostsService],
      exports: [BlogPostsService],
    };
  }
}
