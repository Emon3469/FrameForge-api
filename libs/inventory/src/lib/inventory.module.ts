import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Product, ProductSchema } from '@FrameForge-api/models';
import { InventoryController } from './inventory.controller';
import { CloudinaryService } from './cloudinary.service';
import { InventoryService } from './inventory.service';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Product.name, schema: ProductSchema }]),
  ],
  controllers: [InventoryController],
  providers: [InventoryService, CloudinaryService],
  exports: [InventoryService, CloudinaryService],
})
export class InventoryModule {}
