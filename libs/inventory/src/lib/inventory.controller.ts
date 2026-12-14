import {
  Body,
  Controller,
  DefaultValuePipe,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { Auth, Public } from '@FrameForge-api/auth';
import { AddProductDto, UpdateProductDto, UserRole } from '@FrameForge-api/models';
import type { FileStructure, ProductFilter } from '@FrameForge-api/shared';
import { HttpResponseUtil } from '@FrameForge-api/utils';
import { InventoryService } from './inventory.service';

const imageUploadOptions = {
  limits: { fileSize: 5 * 1024 * 1024 },
};

@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Post()
  @Auth(UserRole.ADMIN)
  @UseInterceptors(FileFieldsInterceptor([{ name: 'images', maxCount: 5 }], imageUploadOptions))
  async createInventoryItem(
    @UploadedFiles() files: { images?: FileStructure[] } | undefined,
    @Body() itemDetails: AddProductDto
  ) {
    const product = await this.inventoryService.addInventoryItem(files?.images || [], itemDetails);
    return HttpResponseUtil.created(product, 'Product created successfully');
  }

  @Get('featured')
  @Public()
  async getFeaturedProducts() {
    return this.inventoryService.getFeaturedPosters(8);
  }

  @Get('categories/list')
  @Public()
  async getAllFilters() {
    return this.inventoryService.getFilters();
  }

  @Get('search')
  @Public()
  async searchInventoryItems(
    @Query('q') query: string,
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit: number
  ) {
    return this.inventoryService.searchInventoryItems(query, limit);
  }

  @Get()
  @Public()
  async getAllInventory(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('isAvailable') isAvailable?: string,
    @Query('category') category?: string,
    @Query('tags') tags?: string,
    @Query('title') title?: string,
    @Query('dimensions') dimensions?: string,
    @Query('material') material?: string,
    @Query('minPrice') minPrice?: string,
    @Query('maxPrice') maxPrice?: string,
    @Query('minStock') minStock?: string,
    @Query('maxStock') maxStock?: string,
    @Query('search') search?: string,
    @Query('sortBy') sortBy?: 'price' | 'stock' | 'createdAt' | 'title',
    @Query('sortOrder') sortOrder?: 'asc' | 'desc'
  ) {
    const filters: ProductFilter = {};

    if (isAvailable !== undefined) filters.isAvailable = isAvailable === 'true';
    if (category) filters.category = category;
    if (title) filters.title = title;
    if (dimensions) filters.dimensions = dimensions;
    if (material) filters.material = material;
    if (search) filters.search = search;
    if (tags) {
      filters.tags = tags.includes(',') ? tags.split(',').map((t) => t.trim()) : tags;
    }
    if (minPrice) filters.minPrice = parseFloat(minPrice);
    if (maxPrice) filters.maxPrice = parseFloat(maxPrice);
    if (minStock) filters.minStock = parseInt(minStock, 10);
    if (maxStock) filters.maxStock = parseInt(maxStock, 10);
    if (sortBy && ['price', 'stock', 'createdAt', 'title'].includes(sortBy)) filters.sortBy = sortBy;
    if (sortOrder && ['asc', 'desc'].includes(sortOrder)) filters.sortOrder = sortOrder;

    return this.inventoryService.getAllInventoryItem(
      page ? parseInt(page, 10) || 1 : 1,
      limit ? parseInt(limit, 10) || 10 : 10,
      filters
    );
  }

  @Get(':id')
  @Public()
  async getInventoryItemById(@Param('id') id: string) {
    return this.inventoryService.getInventoryItemById(id);
  }

  @Put(':id')
  @Auth(UserRole.ADMIN)
  @UseInterceptors(FileFieldsInterceptor([{ name: 'images', maxCount: 10 }], imageUploadOptions))
  async updateInventoryItem(
    @Param('id') id: string,
    @UploadedFiles() files: { images?: FileStructure[] } | undefined,
    @Body() updateDetails: UpdateProductDto
  ) {
    const updated = await this.inventoryService.updateInventoryItem(id, files?.images || [], updateDetails);
    return HttpResponseUtil.updated(updated, 'Product updated successfully');
  }

  @Delete(':id')
  @Auth(UserRole.ADMIN)
  async softDeleteInventoryItem(@Param('id') id: string) {
    await this.inventoryService.softDeleteInventoryItem(id);
    return HttpResponseUtil.deleted(null, 'Inventory item soft-deleted successfully');
  }

  @Delete(':id/hard')
  @Auth(UserRole.ADMIN)
  async deleteInventoryItem(@Param('id') id: string) {
    await this.inventoryService.deleteInventoryItem(id);
    return HttpResponseUtil.deleted(null, 'Inventory item deleted successfully');
  }
}
