import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, SortOrder, Types } from 'mongoose';
import type { UploadApiResponse } from 'cloudinary';
import { CloudinaryService } from '@FrameForge-api/inventory';
import {
  CreateReviewDto,
  Product,
  Review,
  UpdateReviewDto,
  UserRole,
  type ProductDocument,
  type ReviewDocument,
  type ReviewImage,
} from '@FrameForge-api/models';
import { isValidObjectId, type FileStructure } from '@FrameForge-api/shared';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ValidationException,
} from '@FrameForge-api/utils';

const MAX_REVIEW_IMAGES = 5;

@Injectable()
export class ReviewService {
  constructor(
    private readonly cloudinaryService: CloudinaryService,
    @InjectModel(Review.name) private readonly reviewModel: Model<ReviewDocument>,
    @InjectModel(Product.name) private readonly productModel: Model<ProductDocument>
  ) {}

  private toReviewImages(results: UploadApiResponse[]): ReviewImage[] {
    return results.map((res) => ({
      url: res.secure_url,
      public_id: res.public_id,
      format: res.format,
      width: res.width,
      height: res.height,
    }));
  }

  async createReview(
    reviewDetails: CreateReviewDto,
    images: FileStructure[],
    userId: string,
    productId: string
  ) {
    if (!isValidObjectId(userId) || !isValidObjectId(productId)) {
      throw new BadRequestException('Invalid userId or productId format');
    }

    const productExists = await this.productModel.exists({ _id: productId });
    if (!productExists) {
      throw new NotFoundException('Product not found');
    }

    const existingReview = await this.reviewModel.exists({ userId, productId });
    if (existingReview) {
      throw new ConflictException(
        'You have already reviewed this product. You can only submit one review per product'
      );
    }

    let uploadResults: UploadApiResponse[] = [];

    try {
      if (images.length > 0) {
        uploadResults = await this.cloudinaryService.uploadMultipleImages(images);
      }

      const review = new this.reviewModel({
        userId: new Types.ObjectId(userId),
        productId: new Types.ObjectId(productId),
        rating: reviewDetails.rating,
        comment: reviewDetails.comment,
        images: this.toReviewImages(uploadResults),
      });
      return await review.save();
    } catch (error) {
      if (uploadResults.length > 0) {
        await this.cloudinaryService
          .deleteMultipleImages(uploadResults.map((res) => res.public_id))
          .catch(() => undefined);
      }
      throw error;
    }
  }

  async updateReview(
    reviewId: string,
    role: UserRole,
    reviewDetails: UpdateReviewDto,
    userId: string,
    images: FileStructure[]
  ) {
    if (!isValidObjectId(userId) || !isValidObjectId(reviewId)) {
      throw new BadRequestException('Invalid userId or reviewId format');
    }

    const existingReview = await this.reviewModel.findById(reviewId);
    if (!existingReview) {
      throw new NotFoundException('Review not found');
    }

    if (role !== UserRole.ADMIN && existingReview.userId.toString() !== userId) {
      throw new ForbiddenException('You can only update your own reviews');
    }

    let uploadResult: UploadApiResponse[] = [];
    let imagesToDeleteFromCloud: string[] = [];

    try {
      const existingImages: ReviewImage[] = (existingReview.images || []).map((img) => ({
        url: img.url,
        public_id: img.public_id,
        format: img.format,
        width: img.width,
        height: img.height,
      }));
      let finalImages: ReviewImage[];

      if (reviewDetails.imageAction === 'replace') {
        imagesToDeleteFromCloud = existingImages.map((img) => img.public_id);
        finalImages = [];
      } else {
        finalImages = [...existingImages];
        const toDelete = reviewDetails.imagesToDelete || [];
        if (toDelete.length > 0) {
          imagesToDeleteFromCloud = finalImages
            .filter((img) => toDelete.includes(img.public_id))
            .map((img) => img.public_id);
          finalImages = finalImages.filter((img) => !toDelete.includes(img.public_id));
        }
      }

      if (finalImages.length + images.length > MAX_REVIEW_IMAGES) {
        throw new ValidationException(`Max ${MAX_REVIEW_IMAGES} images are allowed per review`);
      }

      if (images.length > 0) {
        uploadResult = await this.cloudinaryService.uploadMultipleImages(images);
        finalImages = [...finalImages, ...this.toReviewImages(uploadResult)];
      }

      const update: Partial<Review> = { images: finalImages };
      if (reviewDetails.rating !== undefined) update.rating = reviewDetails.rating;
      if (reviewDetails.comment !== undefined) update.comment = reviewDetails.comment;

      const updated = await this.reviewModel.findByIdAndUpdate(reviewId, update, {
        new: true,
        runValidators: true,
      });

      if (imagesToDeleteFromCloud.length > 0) {
        await this.cloudinaryService
          .deleteMultipleImages(imagesToDeleteFromCloud)
          .catch(() => undefined);
      }

      return updated;
    } catch (err) {
      if (uploadResult.length > 0) {
        await this.cloudinaryService
          .deleteMultipleImages(uploadResult.map((img) => img.public_id))
          .catch(() => undefined);
      }
      throw err;
    }
  }

  async getProductReview(
    productId: string,
    page = 1,
    limit = 10,
    sort = 'newest',
    rating?: number,
    hasImages?: boolean
  ) {
    if (!isValidObjectId(productId)) {
      throw new BadRequestException('Invalid productId format');
    }

    const safePage = Math.max(1, page);
    const safeLimit = limit < 1 || limit > 100 ? 10 : limit;
    const skip = (safePage - 1) * safeLimit;
    const productObjectId = new Types.ObjectId(productId);

    const filter: Record<string, unknown> = { productId: productObjectId };
    if (rating && rating >= 1 && rating <= 5) {
      filter['rating'] = rating;
    }
    if (hasImages) {
      filter['images.0'] = { $exists: true };
    }

    const sortOptions: Record<string, Record<string, SortOrder>> = {
      newest: { createdAt: -1 },
      oldest: { createdAt: 1 },
      highest: { rating: -1, createdAt: -1 },
      lowest: { rating: 1, createdAt: -1 },
    };
    const sortOption = sortOptions[sort] || sortOptions['newest'];

    const [reviews, totalReviews, ratingStats, ratingDistribution] = await Promise.all([
      this.reviewModel
        .find(filter)
        .sort(sortOption)
        .skip(skip)
        .limit(safeLimit)
        .populate('userId', 'name')
        .lean()
        .exec(),
      this.reviewModel.countDocuments(filter),
      this.reviewModel.aggregate([
        { $match: { productId: productObjectId } },
        { $group: { _id: null, averageRating: { $avg: '$rating' }, totalReviews: { $sum: 1 } } },
      ]),
      this.reviewModel.aggregate([
        { $match: { productId: productObjectId } },
        { $group: { _id: '$rating', count: { $sum: 1 } } },
      ]),
    ]);

    const distribution: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    ratingDistribution.forEach((item: { _id: number; count: number }) => {
      distribution[item._id] = item.count;
    });

    const totalPages = Math.ceil(totalReviews / safeLimit);

    return {
      reviews,
      pagination: {
        currentPage: safePage,
        totalPages,
        totalReviews,
        limit: safeLimit,
        hasNextPage: safePage < totalPages,
        hasPrevPage: safePage > 1,
      },
      stats: {
        averageRating: Math.round((ratingStats[0]?.averageRating || 0) * 10) / 10,
        totalReviews: ratingStats[0]?.totalReviews || 0,
        ratingDistribution: distribution,
      },
    };
  }

  async deleteReview(reviewId: string, userId: string, role: UserRole) {
    if (!isValidObjectId(reviewId)) {
      throw new BadRequestException('Invalid reviewId format');
    }

    const existingReview = await this.reviewModel.findById(reviewId);
    if (!existingReview) {
      throw new NotFoundException('No review found to delete');
    }

    if (role !== UserRole.ADMIN && existingReview.userId.toString() !== userId) {
      throw new ForbiddenException('You can only delete your own review');
    }

    if (existingReview.images && existingReview.images.length > 0) {
      await this.cloudinaryService
        .deleteMultipleImages(existingReview.images.map((img) => img.public_id))
        .catch(() => undefined);
    }

    await this.reviewModel.findByIdAndDelete(reviewId);
    return { message: 'Review deleted successfully' };
  }
}
