import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  CreateOrderDto,
  Order,
  OrderItemDto,
  OrderStatus,
  PaymentGateway,
  PaymentMethod,
  PaymentStatus,
  Product,
  type OrderDocument,
  type OrderItem,
  type ProductDocument,
} from '@FrameForge-api/models';
import {
  isValidObjectId,
  type AuthenticatedUser,
  type PaginatedOrdersResponse,
} from '@FrameForge-api/shared';
import { BadRequestException, NotFoundException } from '@FrameForge-api/utils';

const SHIPPING_INSIDE_DHAKA = 60;
const SHIPPING_OUTSIDE_DHAKA = 120;
const FREE_SHIPPING_THRESHOLD = 3000;
const VAT_RATE = 0;

export interface PricedCart {
  items: OrderItem[];
  subtotal: number;
  shippingCost: number;
  taxAmount: number;
  totalPrice: number;
}

export interface CreateOrderOptions {
  paymentMethod: PaymentMethod;
  gateway?: PaymentGateway;
  tranId?: string;
}

export interface PaymentConfirmation {
  valId: string;
  bankTranId?: string;
  cardType?: string;
  cardIssuer?: string;
  riskLevel?: string;
}

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    @InjectModel(Order.name) private readonly orderModel: Model<OrderDocument>,
    @InjectModel(Product.name) private readonly productModel: Model<ProductDocument>
  ) {}

  async priceCart(rawItems: OrderItemDto[], city: string): Promise<PricedCart> {
    if (!rawItems || rawItems.length === 0) {
      throw new BadRequestException('Order must contain at least one item');
    }

    const quantities = new Map<string, number>();
    for (const item of rawItems) {
      if (!isValidObjectId(item.productId)) {
        throw new BadRequestException(`Invalid product ID: ${item.productId}`);
      }
      quantities.set(item.productId, (quantities.get(item.productId) || 0) + item.quantity);
    }

    const products = await this.productModel
      .find({ _id: { $in: [...quantities.keys()] } })
      .lean()
      .exec();
    const productMap = new Map(products.map((p) => [String(p._id), p]));

    const items: OrderItem[] = [];
    let subtotal = 0;

    for (const [productId, quantity] of quantities) {
      const product = productMap.get(productId);
      if (!product) {
        throw new NotFoundException(`Product with ID ${productId} not found`);
      }
      if (!product.isAvailable) {
        throw new BadRequestException(`Product "${product.title}" is not available`);
      }
      if (product.stock < quantity) {
        throw new BadRequestException(
          `Insufficient stock for "${product.title}". Available: ${product.stock}, Requested: ${quantity}`
        );
      }

      items.push({
        productId: new Types.ObjectId(productId),
        title: product.title,
        quantity,
        price: product.price,
      });
      subtotal += product.price * quantity;
    }

    subtotal = this.round(subtotal);
    const shippingCost = this.calculateShipping(subtotal, city);
    const taxAmount = this.calculateTax(subtotal);
    const totalPrice = this.round(subtotal + shippingCost + taxAmount);

    return { items, subtotal, shippingCost, taxAmount, totalPrice };
  }

  async createOrder(
    user: AuthenticatedUser,
    dto: CreateOrderDto,
    options: CreateOrderOptions
  ): Promise<OrderDocument> {
    const cart = await this.priceCart(dto.items, dto.shippingAddress.city);
    const isCod = options.paymentMethod === PaymentMethod.COD;

    const order = new this.orderModel({
      customer: {
        userId: new Types.ObjectId(user.id),
        name: dto.customer.name || user.name,
        email: dto.customer.email || user.email,
        phone: dto.customer.phone,
      },
      items: cart.items,
      shippingAddress: {
        ...dto.shippingAddress,
        country: dto.shippingAddress.country || 'Bangladesh',
      },
      paymentDetails: {
        method: options.paymentMethod,
        status: PaymentStatus.PENDING,
        amount: cart.totalPrice,
        currency: 'BDT',
        gateway: options.gateway,
        tranId: options.tranId,
      },
      status: isCod ? OrderStatus.PROCESSING : OrderStatus.PENDING,
      isPaid: false,
      stockDeducted: false,
      subtotal: cart.subtotal,
      shippingCost: cart.shippingCost,
      taxAmount: cart.taxAmount,
      totalPrice: cart.totalPrice,
      notes: dto.notes,
    });

    const saved = await order.save();

    if (isCod) {
      await this.deductStock(saved);
    }

    return saved;
  }

  async findByTranId(tranId: string): Promise<OrderDocument | null> {
    if (!tranId) return null;
    return this.orderModel.findOne({ 'paymentDetails.tranId': tranId }).exec();
  }

  async attachSessionKey(orderId: Types.ObjectId | string, sessionKey?: string) {
    if (!sessionKey) return;
    await this.orderModel.updateOne(
      { _id: orderId },
      { $set: { 'paymentDetails.sessionKey': sessionKey } }
    );
  }

  /**
   * Marks the order as paid. Safe to call many times (success redirect AND IPN
   * will both call it) — only the first call changes anything.
   */
  async markOrderPaid(order: OrderDocument, confirmation: PaymentConfirmation): Promise<OrderDocument> {
    const isRisky = confirmation.riskLevel === '1';

    const updated = await this.orderModel
      .findOneAndUpdate(
        { _id: order._id, 'paymentDetails.status': { $ne: PaymentStatus.PAID } },
        {
          $set: {
            isPaid: true,
            status: isRisky ? OrderStatus.PENDING : OrderStatus.PROCESSING,
            'paymentDetails.status': PaymentStatus.PAID,
            'paymentDetails.valId': confirmation.valId,
            'paymentDetails.bankTranId': confirmation.bankTranId,
            'paymentDetails.cardType': confirmation.cardType,
            'paymentDetails.cardIssuer': confirmation.cardIssuer,
            'paymentDetails.riskLevel': confirmation.riskLevel,
            'paymentDetails.paidAt': new Date(),
            ...(isRisky && {
              notes: [order.notes, 'Payment flagged as risky by SSLCommerz — verify before shipping']
                .filter(Boolean)
                .join(' | '),
            }),
          },
          $unset: { 'paymentDetails.failureReason': '' },
        },
        { new: true }
      )
      .exec();

    if (!updated) {
      return (await this.orderModel.findById(order._id).exec()) as OrderDocument;
    }

    await this.deductStock(updated);
    return updated;
  }

  async markPaymentUnsuccessful(
    tranId: string,
    status: PaymentStatus.FAILED | PaymentStatus.CANCELLED,
    reason?: string
  ): Promise<OrderDocument | null> {
    return this.orderModel
      .findOneAndUpdate(
        { 'paymentDetails.tranId': tranId, 'paymentDetails.status': PaymentStatus.PENDING },
        {
          $set: {
            'paymentDetails.status': status,
            'paymentDetails.failureReason': reason || status,
          },
        },
        { new: true }
      )
      .exec();
  }

  async deductStock(order: OrderDocument): Promise<void> {
    const claimed = await this.orderModel.updateOne(
      { _id: order._id, stockDeducted: false },
      { $set: { stockDeducted: true } }
    );
    if (claimed.modifiedCount === 0) return;

    for (const item of order.items) {
      const result = await this.productModel.updateOne(
        { _id: item.productId, stock: { $gte: item.quantity } },
        { $inc: { stock: -item.quantity } }
      );
      if (result.modifiedCount === 0) {
        this.logger.warn(
          `Stock shortage for product ${String(item.productId)} on order ${String(order._id)}`
        );
      }
    }
  }

  async restoreStock(order: OrderDocument): Promise<void> {
    const released = await this.orderModel.updateOne(
      { _id: order._id, stockDeducted: true },
      { $set: { stockDeducted: false } }
    );
    if (released.modifiedCount === 0) return;

    for (const item of order.items) {
      await this.productModel.updateOne({ _id: item.productId }, { $inc: { stock: item.quantity } });
    }
  }

  async getOrdersByUserId(userId: string, page = 1, limit = 10): Promise<PaginatedOrdersResponse> {
    if (!isValidObjectId(userId)) {
      throw new BadRequestException('Invalid user ID format');
    }

    const validPage = Math.max(1, page);
    const validLimit = Math.min(50, Math.max(1, limit));
    const skip = (validPage - 1) * validLimit;
    const filter = { 'customer.userId': new Types.ObjectId(userId) };

    const [totalOrders, orders] = await Promise.all([
      this.orderModel.countDocuments(filter).exec(),
      this.orderModel
        .find(filter)
        .select('-paymentDetails.sessionKey')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(validLimit)
        .exec(),
    ]);

    const totalPages = Math.ceil(totalOrders / validLimit);

    return {
      orders,
      pagination: {
        currentPage: validPage,
        totalPages,
        totalOrders,
        limit: validLimit,
        hasNextPage: validPage < totalPages,
        hasPrevPage: validPage > 1,
      },
    };
  }

  async getOrderById(orderId: string, userId?: string): Promise<OrderDocument> {
    if (!isValidObjectId(orderId)) {
      throw new BadRequestException('Invalid order ID format');
    }

    const order = await this.orderModel
      .findById(orderId)
      .select('-paymentDetails.sessionKey')
      .populate({
        path: 'items.productId',
        model: Product.name,
        select: 'title images dimensions material category',
      })
      .exec();

    if (!order || (userId && order.customer?.userId?.toString() !== userId)) {
      throw new NotFoundException(`Order with ID ${orderId} not found`);
    }

    return order;
  }

  private calculateShipping(subtotal: number, city: string): number {
    if (subtotal >= FREE_SHIPPING_THRESHOLD) return 0;
    return city?.trim().toLowerCase() === 'dhaka' ? SHIPPING_INSIDE_DHAKA : SHIPPING_OUTSIDE_DHAKA;
  }

  private calculateTax(subtotal: number): number {
    return this.round(subtotal * VAT_RATE);
  }

  private round(value: number): number {
    return Math.round(value * 100) / 100;
  }
}
