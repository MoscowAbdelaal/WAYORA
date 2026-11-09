import { DynamicModule, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BlogController } from './blog.controller';
import { BlogService } from './blog.service';
import { MediaModule } from '../media/media.module';
import { BlogPost, BlogPostSchema } from './schemas/blog-post.schema';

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
              ]),
            ]
          : []),
      ],
      controllers: [BlogController],
      providers: [BlogService],
      exports: [BlogService],
    };
  }
}
