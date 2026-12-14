import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type ProductDocument = HydratedDocument<Product>;

export interface ProductImage {
  url: string;
  public_id: string;
  format?: string;
  width?: number;
  height?: number;
}

@Schema({ timestamps: true, collection: 'products' })
export class Product {
  @Prop({ required: true, trim: true })
  title!: string;

  @Prop({ required: true, min: 0 })
  price!: number;

  @Prop({ required: true, trim: true })
  dimensions!: string;

  @Prop({ trim: true })
  material?: string;

  @Prop({
    type: [
      {
        _id: false,
        url: { type: String, required: true },
        public_id: { type: String, required: true },
        format: { type: String },
        width: { type: Number },
        height: { type: Number },
      },
    ],
    required: true,
    validate: [(val: ProductImage[]) => val.length > 0, 'At least one image is required'],
  })
  images!: ProductImage[];

  @Prop({ default: true, index: true })
  isAvailable!: boolean;

  @Prop({ required: true, trim: true, index: true })
  category!: string;

  @Prop({ type: [String], default: [], index: true })
  tags!: string[];

  @Prop({ required: true, min: 0, default: 0 })
  stock!: number;

  @Prop({ trim: true })
  description?: string;

  createdAt?: Date;
  updatedAt?: Date;
}

export const ProductSchema = SchemaFactory.createForClass(Product);
ProductSchema.index({ title: 1 }, { unique: true });
ProductSchema.index({ title: 'text', description: 'text', tags: 'text' });
ProductSchema.index({ category: 1, isAvailable: 1 });
ProductSchema.index({ stock: 1, isAvailable: 1 });
