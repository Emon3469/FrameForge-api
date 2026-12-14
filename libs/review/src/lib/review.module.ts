import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Product, ProductSchema, Review, ReviewSchema } from '@FrameForge-api/models';
import { CloudinaryService } from '@FrameForge-api/inventory';
import { ReviewController } from './review.controller';
import { ReviewService } from './review.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Review.name, schema: ReviewSchema },
      { name: Product.name, schema: ProductSchema },
    ]),
  ],
  controllers: [ReviewController],
  providers: [ReviewService, CloudinaryService],
  exports: [ReviewService],
})
export class ReviewModule {}
