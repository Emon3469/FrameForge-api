import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { Auth, CurrentUser, Public } from '@FrameForge-api/auth';
import { CreateReviewDto, UpdateReviewDto } from '@FrameForge-api/models';
import type { AuthenticatedUser, FileStructure } from '@FrameForge-api/shared';
import { HttpResponseUtil } from '@FrameForge-api/utils';
import { ReviewService } from './review.service';

const imageUploadOptions = { limits: { fileSize: 5 * 1024 * 1024 } };

@Controller('review')
export class ReviewController {
  constructor(private readonly reviewService: ReviewService) {}

  @Post(':productId')
  @Auth()
  @UseInterceptors(FileFieldsInterceptor([{ name: 'images', maxCount: 5 }], imageUploadOptions))
  async createReview(
    @Param('productId') productId: string,
    @UploadedFiles() files: { images?: FileStructure[] } | undefined,
    @Body() reviewDetails: CreateReviewDto,
    @CurrentUser() user: AuthenticatedUser
  ) {
    const review = await this.reviewService.createReview(
      reviewDetails,
      files?.images || [],
      user.id,
      productId
    );
    return HttpResponseUtil.created(review, 'Review created successfully');
  }

  @Put(':reviewId')
  @Auth()
  @UseInterceptors(FileFieldsInterceptor([{ name: 'images', maxCount: 5 }], imageUploadOptions))
  async updateReview(
    @Param('reviewId') reviewId: string,
    @UploadedFiles() files: { images?: FileStructure[] } | undefined,
    @Body() reviewDetails: UpdateReviewDto,
    @CurrentUser() user: AuthenticatedUser
  ) {
    const review = await this.reviewService.updateReview(
      reviewId,
      user.role,
      reviewDetails,
      user.id,
      files?.images || []
    );
    return HttpResponseUtil.updated(review, 'Review updated successfully');
  }

  @Get(':productId')
  @Public()
  async getProductReview(
    @Param('productId') productId: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('sort') sort?: string,
    @Query('rating') rating?: string,
    @Query('hasImage') hasImage?: string
  ) {
    return this.reviewService.getProductReview(
      productId,
      page ? parseInt(page, 10) || 1 : 1,
      limit ? parseInt(limit, 10) || 10 : 10,
      sort || 'newest',
      rating ? parseInt(rating, 10) : undefined,
      hasImage === 'true'
    );
  }

  @Delete(':reviewId')
  @Auth()
  async deleteReview(@Param('reviewId') reviewId: string, @CurrentUser() user: AuthenticatedUser) {
    await this.reviewService.deleteReview(reviewId, user.id, user.role);
    return HttpResponseUtil.deleted(null, 'Review deleted successfully');
  }
}
