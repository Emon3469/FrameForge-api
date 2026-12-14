import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type OrderDocument = HydratedDocument<Order>;

export enum OrderStatus {
  PENDING = 'PENDING',
  PROCESSING = 'PROCESSING',
  SHIPPED = 'SHIPPED',
  DELIVERED = 'DELIVERED',
  CANCELLED = 'CANCELLED',
}

/**
 * How the customer pays.
 *  - COD        → Cash on delivery, no gateway involved.
 *  - SSLCOMMERZ → Online payment through SSLCommerz (bKash, Nagad, Rocket, cards, net banking...).
 */
export enum PaymentMethod {
  COD = 'COD',
  SSLCOMMERZ = 'SSLCOMMERZ',
}

/**
 * Lifecycle of the money (separate from the delivery lifecycle in OrderStatus).
 *  PENDING   → session created, customer has not finished paying yet.
 *  PAID      → SSLCommerz validation API confirmed the payment.
 *  FAILED    → customer's payment failed (wrong PIN, insufficient balance...).
 *  CANCELLED → customer pressed "cancel" on the SSLCommerz page.
 */
export enum PaymentStatus {
  PENDING = 'PENDING',
  PAID = 'PAID',
  FAILED = 'FAILED',
  CANCELLED = 'CANCELLED',
}

/**
 * Which SSLCommerz gateway the customer picked on OUR checkout page.
 * ALL shows SSLCommerz's own page with every gateway enabled for the store.
 */
export enum PaymentGateway {
  ALL = 'ALL',
  BKASH = 'BKASH',
  NAGAD = 'NAGAD',
  ROCKET = 'ROCKET',
  UPAY = 'UPAY',
  MOBILE_BANKING = 'MOBILE_BANKING',
  CARD = 'CARD',
  INTERNET_BANKING = 'INTERNET_BANKING',
}

export interface OrderItem {
  productId: Types.ObjectId;
  title: string;
  quantity: number;
  price: number;
}

export interface ShippingAddress {
  addressLine1: string;
  addressLine2?: string;
  city: string;
  district?: string;
  postalCode: string;
  country: string;
}

/**
 * Everything we know about the payment. The SSLCommerz specific fields are
 * filled in step by step (see libs/orders/src/lib/payment.service.ts):
 *  tranId / sessionKey  → set when the session is created (step 1)
 *  valId / bankTranId / cardType / cardIssuer / paidAt → set after validation (step 3)
 */
export interface PaymentDetails {
  method: PaymentMethod;
  status: PaymentStatus;
  amount: number;
  currency: string;
  gateway?: PaymentGateway;
  tranId?: string;
  sessionKey?: string;
  valId?: string;
  bankTranId?: string;
  cardType?: string;
  cardIssuer?: string;
  riskLevel?: string;
  failureReason?: string;
  paidAt?: Date;
}

export interface CustomerInfo {
  userId: Types.ObjectId;
  name: string;
  email: string;
  phone: string;
}

@Schema({ timestamps: true, collection: 'orders' })
export class Order {
  @Prop({
    required: true,
    type: {
      _id: false,
      userId: { type: Types.ObjectId, ref: 'User', required: true },
      name: { type: String, required: true },
      email: { type: String, required: true },
      phone: { type: String, required: true },
    },
  })
  customer!: CustomerInfo;

  @Prop({
    required: true,
    type: [
      {
        _id: false,
        productId: { type: Types.ObjectId, ref: 'Product', required: true },
        title: { type: String, required: true },
        quantity: { type: Number, required: true, min: 1 },
        price: { type: Number, required: true, min: 0 },
      },
    ],
  })
  items!: OrderItem[];

  @Prop({
    required: true,
    type: {
      _id: false,
      addressLine1: { type: String, required: true },
      addressLine2: { type: String },
      city: { type: String, required: true },
      district: { type: String },
      postalCode: { type: String, required: true },
      country: { type: String, default: 'Bangladesh' },
    },
  })
  shippingAddress!: ShippingAddress;

  @Prop({
    required: true,
    type: {
      _id: false,
      method: { type: String, enum: PaymentMethod, required: true },
      status: { type: String, enum: PaymentStatus, default: PaymentStatus.PENDING },
      amount: { type: Number, required: true, min: 0 },
      currency: { type: String, default: 'BDT' },
      gateway: { type: String, enum: PaymentGateway },
      tranId: { type: String },
      sessionKey: { type: String },
      valId: { type: String },
      bankTranId: { type: String },
      cardType: { type: String },
      cardIssuer: { type: String },
      riskLevel: { type: String },
      failureReason: { type: String },
      paidAt: { type: Date },
    },
  })
  paymentDetails!: PaymentDetails;

  @Prop({ type: String, enum: OrderStatus, default: OrderStatus.PENDING, index: true })
  status!: OrderStatus;

  @Prop({ default: false })
  isPaid!: boolean;

  @Prop({ default: false })
  stockDeducted!: boolean;

  @Prop({ required: true, min: 0 })
  subtotal!: number;

  @Prop({ required: true, min: 0 })
  shippingCost!: number;

  @Prop({ required: true, min: 0 })
  taxAmount!: number;

  @Prop({ required: true, min: 0 })
  totalPrice!: number;

  @Prop({ type: String })
  trackingNumber?: string;

  @Prop({ type: String })
  notes?: string;

  createdAt?: Date;
  updatedAt?: Date;
}

export const OrderSchema = SchemaFactory.createForClass(Order);

OrderSchema.index({ 'customer.userId': 1, createdAt: -1 });
OrderSchema.index({ status: 1, createdAt: -1 });
OrderSchema.index({ 'paymentDetails.tranId': 1 }, { unique: true, sparse: true });
