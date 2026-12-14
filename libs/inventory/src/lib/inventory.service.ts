import { Injectable } from '@nestjs/common';
import { CloudinaryService } from './cloudinary.service';
import { InjectModel } from '@nestjs/mongoose';
import {
  AddProductDto,
  Product,
  UpdateProductDto,
  type ProductDocument,
  type ProductImage,
} from '@FrameForge-api/models';
import { Model, SortOrder } from 'mongoose';
import {
  escapeRegex,
  isValidObjectId,
  type FileStructure,
  type FilterResponse,
  type ProductFilter,
} from '@FrameForge-api/shared';
import {
  BadRequestException,
  NotFoundException,
  ValidationException,
} from '@FrameForge-api/utils';
import { UploadApiResponse } from 'cloudinary';

@Injectable()
export class InventoryService {
  constructor(
    private readonly cloudinaryService: CloudinaryService,
    @InjectModel(Product.name)
    private readonly productModel: Model<ProductDocument>,
  ) {}

  async addInventoryItem(images: FileStructure[], itemDetails: AddProductDto) {
    if (itemDetails.stock < 0) {
      throw new BadRequestException('Stock cannot be negative');
    }

    if (images.length === 0) {
      throw new BadRequestException('At least one image is required');
    }

    if (itemDetails.title.trim().length === 0) {
      throw new BadRequestException('Title cannot be empty');
    }

    if (itemDetails.price < 0) {
      throw new BadRequestException('Price cannot be negative');
    }

    let uploadResults: UploadApiResponse[] = [];

    try {
      uploadResults = await this.cloudinaryService.uploadMultipleImages(images);

      const imageUploadResults: ProductImage[] = uploadResults.map(
        (result) => ({
          url: result.secure_url,
          public_id: result.public_id,
          format: result.format,
          width: result.width,
          height: result.height,
        }),
      );

      const newInventoryItem = {
        ...itemDetails,
        images: imageUploadResults,
      };

      const createdInventoryItem = new this.productModel(newInventoryItem);
      return await createdInventoryItem.save();
    } catch (error) {
      if (uploadResults.length > 0) {
        const publicIds = uploadResults.map((result) => result.public_id);
        await this.cloudinaryService
          .deleteMultipleImages(publicIds)
          .catch(() => undefined);
      }
      throw error;
    }
  }

  async getAllInventoryItem(page = 1, limit = 10, filters: ProductFilter = {}) {
    if (page < 1 || limit < 1) {
      throw new BadRequestException('Page and limit must be positive numbers');
    }

    if (limit > 100) {
      throw new BadRequestException('Limit cannot exceed 100');
    }

    if (filters.minPrice !== undefined && filters.minPrice < 0) {
      throw new BadRequestException('Minimum price cannot be negative');
    }

    if (
      filters.minPrice !== undefined &&
      filters.maxPrice !== undefined &&
      filters.minPrice > filters.maxPrice
    ) {
      throw new BadRequestException(
        'Minimum price cannot be greater than maximum price',
      );
    }

    if (filters.minStock !== undefined && filters.minStock < 0) {
      throw new BadRequestException('Minimum stock cannot be negative');
    }

    if (
      filters.minStock !== undefined &&
      filters.maxStock !== undefined &&
      filters.minStock > filters.maxStock
    ) {
      throw new BadRequestException(
        'Minimum stock cannot be greater than maximum stock',
      );
    }

    const skip = (page - 1) * limit;
    const query = this.buildQuery(filters);
    const sort = this.buildSort(filters);

    const [products, total] = await Promise.all([
      this.productModel
        .find(query)
        .sort(sort)
        .skip(skip)
        .limit(limit)
        .lean()
        .exec(),
      this.productModel.countDocuments(query),
    ]);

    return {
      products,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
        hasNext: page < Math.ceil(total / limit),
        hasPrev: page > 1,
      },
      filters: filters,
    };
  }

  async getInventoryItemById(id: string) {
    if (!id || !this.isValidObjectId(id)) {
      throw new BadRequestException('Invalid product ID format');
    }

    const poster = await this.productModel.findById(id).lean().exec();

    if (!poster) {
      throw new NotFoundException('Inventory item not found', { itemId: id });
    }

    return poster;
  }

  async searchInventoryItems(searchTerm: string, limit = 20) {
    if (!searchTerm || searchTerm.trim().length === 0) {
      throw new BadRequestException('Search query "q" is required');
    }
    const pattern = new RegExp(escapeRegex(searchTerm.trim()), 'i');
    const safeLimit = Math.min(Math.max(1, limit), 100);
    const query: Record<string, unknown> = {
      isAvailable: true,
      $or: [{ title: pattern }, { description: pattern }, { tags: pattern }],
    };
    const items = await this.productModel
      .find(query)
      .limit(safeLimit)
      .lean()
      .exec();
    return items;
  }

  async updateInventoryItem(
    id: string,
    newImages: FileStructure[],
    updateDetails: UpdateProductDto,
  ) {
    if (!isValidObjectId(id)) {
      throw new BadRequestException('Invalid product ID format');
    }
    const existingPoster = await this.productModel.findById(id);
    if (!existingPoster) {
      throw new NotFoundException('Inventory item not found');
    }

    if (updateDetails.stock !== undefined && updateDetails.stock < 0) {
      throw new BadRequestException('Stock cannot be negative');
    }

    if (updateDetails.price !== undefined && updateDetails.price < 0) {
      throw new BadRequestException('Price cannot be negative');
    }

    if (
      updateDetails.title !== undefined &&
      updateDetails.title.trim().length === 0
    ) {
      throw new BadRequestException('Title cannot be empty');
    }

    let uploadedImages: UploadApiResponse[] = [];
    let imagesToCleanup: string[] = [];

    const imagesToDeleteAfterSave: string[] = [];

    try {
      let finalImages: ProductImage[] = existingPoster.images.map((img) => ({
        url: img.url,
        public_id: img.public_id,
        format: img.format,
        width: img.width,
        height: img.height,
      }));
      const hasImageUpdates =
        newImages.length > 0 ||
        (updateDetails.imagesToDelete &&
          updateDetails.imagesToDelete.length > 0) ||
        updateDetails.imageAction === 'replace';

      if (hasImageUpdates) {
        if (
          updateDetails.imagesToDelete &&
          updateDetails.imagesToDelete.length > 0
        ) {
          const imagesToDelete = updateDetails.imagesToDelete;
          imagesToDeleteAfterSave.push(
            ...finalImages
              .filter((img) => imagesToDelete.includes(img.public_id))
              .map((img) => img.public_id),
          );
          finalImages = finalImages.filter(
            (img) => !imagesToDelete.includes(img.public_id),
          );
        }

        if (newImages.length > 0) {
          uploadedImages =
            await this.cloudinaryService.uploadMultipleImages(newImages);
          imagesToCleanup = uploadedImages.map((img) => img.public_id);

          const newImageObjects: ProductImage[] = uploadedImages.map(
            (result) => ({
              url: result.secure_url,
              public_id: result.public_id,
              format: result.format,
              width: result.width,
              height: result.height,
            }),
          );

          if (updateDetails.imageAction === 'replace') {
            imagesToDeleteAfterSave.push(
              ...finalImages.map((img) => img.public_id),
            );
            finalImages = newImageObjects;
          } else {
            finalImages = [...finalImages, ...newImageObjects];
          }
        }

        if (finalImages.length === 0) {
          throw new ValidationException('At least one image is required');
        }
      }

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { imagesToDelete, imageAction, ...productFields } = updateDetails;
      const updateData: Partial<Product> = { ...productFields };

      if (hasImageUpdates) {
        updateData.images = finalImages;
      }

      const updatedPoster = await this.productModel.findByIdAndUpdate(
        id,
        updateData,
        { new: true, runValidators: true },
      );

      if (imagesToDeleteAfterSave.length > 0) {
        await this.cloudinaryService
          .deleteMultipleImages(imagesToDeleteAfterSave)
          .catch(() => undefined);
      }

      return updatedPoster;
    } catch (error) {
      if (imagesToCleanup.length > 0) {
        await this.cloudinaryService
          .deleteMultipleImages(imagesToCleanup)
          .catch(() => undefined);
      }
      throw error;
    }
  }

  async getFilters(): Promise<FilterResponse> {
    const [categories, materials, dimensions] = await Promise.all([
      this.productModel.aggregate([
        {
          $group: {
            _id: '$category',
            count: { $sum: 1 },
          },
        },
        {
          $project: {
            _id: 0,
            category: '$_id',
            count: 1,
          },
        },
      ]),
      this.productModel.distinct('material').exec(),
      this.productModel.distinct('dimensions').exec(),
    ]);

    return {
      categories,
      materials: (materials as unknown[]).filter(
        (m): m is string => typeof m === 'string' && m.length > 0,
      ),
      dimensions: (dimensions as unknown[]).filter(
        (d): d is string => typeof d === 'string' && d.length > 0,
      ),
    };
  }

  async getFeaturedPosters(limit = 8) {
    const featuredPosters = await this.productModel
      .find({ isAvailable: true, stock: { $gt: 0 } })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean()
      .exec();
    return featuredPosters;
  }
  async deleteInventoryItem(id: string): Promise<void> {
    if (!id || !this.isValidObjectId(id)) {
      throw new BadRequestException('Invalid inventory item ID format');
    }

    const itemToDelete = await this.productModel.findById(id).exec();
    if (!itemToDelete) {
      throw new NotFoundException('Inventory item not found', { itemId: id });
    }

    const imagePublicIds = itemToDelete.images.map((img) => img.public_id);
    if (imagePublicIds.length > 0) {
      await this.cloudinaryService.deleteMultipleImages(imagePublicIds);
    }
    await this.productModel.findByIdAndDelete(id).exec();
  }
  async softDeleteInventoryItem(id: string): Promise<void> {
    if (!id || !this.isValidObjectId(id)) {
      throw new BadRequestException('Invalid inventory item ID format');
    }
    const updated = await this.productModel
      .findByIdAndUpdate(id, { isAvailable: false }, { new: true })
      .exec();
    if (!updated) {
      throw new NotFoundException('Inventory item not found', { itemId: id });
    }
  }

  private buildQuery(filters: ProductFilter): Record<string, any> {
    const query: Record<string, any> = {};

    if (filters.isAvailable !== undefined) {
      query['isAvailable'] = filters.isAvailable;
    }

    if (filters.category) {
      query['category'] = new RegExp(`^${escapeRegex(filters.category)}$`, 'i');
    }

    if (filters.tags) {
      if (Array.isArray(filters.tags)) {
        query['tags'] = {
          $in: filters.tags.map((tag) => new RegExp(escapeRegex(tag), 'i')),
        };
      } else {
        query['tags'] = new RegExp(escapeRegex(filters.tags), 'i');
      }
    }

    if (filters.title) {
      query['title'] = new RegExp(escapeRegex(filters.title), 'i');
    }

    if (filters.dimensions) {
      query['dimensions'] = new RegExp(
        `^${escapeRegex(filters.dimensions)}$`,
        'i',
      );
    }

    if (filters.material) {
      query['material'] = new RegExp(escapeRegex(filters.material), 'i');
    }

    if (filters.minPrice !== undefined || filters.maxPrice !== undefined) {
      query['price'] = {};
      if (filters.minPrice !== undefined) {
        query['price'].$gte = filters.minPrice;
      }
      if (filters.maxPrice !== undefined) {
        query['price'].$lte = filters.maxPrice;
      }
    }

    if (filters.minStock !== undefined || filters.maxStock !== undefined) {
      query['stock'] = {};
      if (filters.minStock !== undefined) {
        query['stock'].$gte = filters.minStock;
      }
      if (filters.maxStock !== undefined) {
        query['stock'].$lte = filters.maxStock;
      }
    }

    if (filters.search) {
      const pattern = new RegExp(escapeRegex(filters.search), 'i');
      query['$or'] = [
        { title: pattern },
        { description: pattern },
        { tags: pattern },
      ];
    }

    return query;
  }

  private buildSort(filters: ProductFilter): Record<string, SortOrder> {
    const sortOrder: SortOrder = filters.sortOrder === 'asc' ? 1 : -1;

    switch (filters.sortBy) {
      case 'price':
        return { price: sortOrder };
      case 'stock':
        return { stock: sortOrder };
      case 'title':
        return { title: sortOrder };
      case 'createdAt':
      default:
        return { createdAt: sortOrder };
    }
  }

  private isValidObjectId(id: string): boolean {
    return isValidObjectId(id);
  }
}
