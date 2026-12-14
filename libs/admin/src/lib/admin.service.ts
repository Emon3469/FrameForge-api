import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, SortOrder } from 'mongoose';
import {
  Order,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Product,
  User,
  type OrderDocument,
  type ProductDocument,
  type UserDocument,
} from '@FrameForge-api/models';
import { OrdersService } from '@FrameForge-api/orders';
import { escapeRegex, isValidObjectId } from '@FrameForge-api/shared';
import { BadRequestException, NotFoundException } from '@FrameForge-api/utils';

export interface GetOrdersParams {
  page: number;
  limit: number;
  status?: OrderStatus;
  search?: string;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export interface GetCustomersParams {
  page: number;
  limit: number;
  search?: string;
}

export interface DashboardStats {
  totalRevenue: number;
  totalOrders: number;
  totalCustomers: number;
  totalProducts: number;
  pendingOrders: number;
  processingOrders: number;
  shippedOrders: number;
  deliveredOrders: number;
  cancelledOrders: number;
  revenueChange: number;
  ordersChange: number;
  customersChange: number;
}

@Injectable()
export class AdminService {
  constructor(
    @InjectModel(Order.name) private orderModel: Model<OrderDocument>,
    @InjectModel(Product.name) private productModel: Model<ProductDocument>,
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    private readonly ordersService: OrdersService,
  ) {}

  private isValidObjectId(id: string): boolean {
    return isValidObjectId(id);
  }

  async getDashboardStats(): Promise<DashboardStats> {
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const endOfLastMonth = new Date(startOfMonth.getTime() - 1);

    const [
      totalOrders,
      totalCustomers,
      totalProducts,
      ordersByStatus,
      currentMonthRevenue,
      currentMonthOrders,
      currentMonthCustomers,
      lastMonthRevenue,
      lastMonthOrders,
      lastMonthCustomers,
    ] = await Promise.all([
      this.orderModel.countDocuments(),
      this.userModel.countDocuments(),
      this.productModel.countDocuments({ isAvailable: true }),
      this.orderModel.aggregate([
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      this.orderModel.aggregate([
        { $match: { createdAt: { $gte: startOfMonth }, isPaid: true } },
        { $group: { _id: null, total: { $sum: '$totalPrice' } } },
      ]),
      this.orderModel.countDocuments({ createdAt: { $gte: startOfMonth } }),
      this.userModel.countDocuments({ createdAt: { $gte: startOfMonth } }),
      this.orderModel.aggregate([
        {
          $match: {
            createdAt: { $gte: startOfLastMonth, $lte: endOfLastMonth },
            isPaid: true,
          },
        },
        { $group: { _id: null, total: { $sum: '$totalPrice' } } },
      ]),
      this.orderModel.countDocuments({
        createdAt: { $gte: startOfLastMonth, $lte: endOfLastMonth },
      }),
      this.userModel.countDocuments({
        createdAt: { $gte: startOfLastMonth, $lte: endOfLastMonth },
      }),
    ]);

    const totalRevenueResult = await this.orderModel.aggregate([
      { $match: { isPaid: true } },
      { $group: { _id: null, total: { $sum: '$totalPrice' } } },
    ]);

    const statusMap: Record<string, number> = {};
    ordersByStatus.forEach((item: { _id: string; count: number }) => {
      statusMap[item._id] = item.count;
    });

    const currentRevenue = currentMonthRevenue[0]?.total || 0;
    const prevRevenue = lastMonthRevenue[0]?.total || 0;
    const revenueChange =
      prevRevenue === 0
        ? currentRevenue > 0
          ? 100
          : 0
        : ((currentRevenue - prevRevenue) / prevRevenue) * 100;
    const ordersChange =
      ((currentMonthOrders - lastMonthOrders) / (lastMonthOrders || 1)) * 100;
    const customersChange =
      ((currentMonthCustomers - lastMonthCustomers) /
        (lastMonthCustomers || 1)) *
      100;

    return {
      totalRevenue: totalRevenueResult[0]?.total || 0,
      totalOrders,
      totalCustomers,
      totalProducts,
      pendingOrders: statusMap[OrderStatus.PENDING] || 0,
      processingOrders: statusMap[OrderStatus.PROCESSING] || 0,
      shippedOrders: statusMap[OrderStatus.SHIPPED] || 0,
      deliveredOrders: statusMap[OrderStatus.DELIVERED] || 0,
      cancelledOrders: statusMap[OrderStatus.CANCELLED] || 0,
      revenueChange: Math.round(revenueChange * 10) / 10,
      ordersChange: Math.round(ordersChange * 10) / 10,
      customersChange: Math.round(customersChange * 10) / 10,
    };
  }

  async getRecentOrders(limit: number = 10): Promise<OrderDocument[]> {
    return this.orderModel
      .find()
      .sort({ createdAt: -1 })
      .limit(limit)
      .populate({
        path: 'items.productId',
        model: Product.name,
        select: 'title images',
      })
      .exec();
  }

  async getAllOrders(params: GetOrdersParams) {
    const { page, limit, status, search, sortBy, sortOrder } = params;
    const skip = (page - 1) * limit;
    const query: Record<string, unknown> = {};

    if (status) {
      query['status'] = status;
    }

    if (search) {
      const pattern = new RegExp(escapeRegex(search), 'i');
      query['$or'] = [
        { 'customer.name': pattern },
        { 'customer.email': pattern },
        { 'customer.phone': pattern },
        { 'paymentDetails.tranId': pattern },
      ];
    }

    const allowedSortFields = ['createdAt', 'totalPrice', 'status'];
    const sort: Record<string, SortOrder> = {};
    if (sortBy && allowedSortFields.includes(sortBy)) {
      sort[sortBy] = sortOrder === 'asc' ? 1 : -1;
    } else {
      sort['createdAt'] = -1;
    }

    const [orders, total] = await Promise.all([
      this.orderModel
        .find(query)
        .sort(sort)
        .skip(skip)
        .limit(limit)
        .populate({
          path: 'items.productId',
          model: Product.name,
          select: 'title images',
        })
        .exec(),
      this.orderModel.countDocuments(query),
    ]);

    return {
      orders,
      pagination: {
        currentPage: page,
        totalPages: Math.ceil(total / limit),
        totalOrders: total,
        limit,
        hasNextPage: page < Math.ceil(total / limit),
        hasPrevPage: page > 1,
      },
    };
  }

  async getOrderById(orderId: string): Promise<OrderDocument> {
    if (!this.isValidObjectId(orderId)) {
      throw new BadRequestException('Invalid order ID format');
    }

    const order = await this.orderModel
      .findById(orderId)
      .populate({
        path: 'items.productId',
        model: Product.name,
        select: 'title images dimensions material category',
      })
      .exec();

    if (!order) {
      throw new NotFoundException(`Order with ID ${orderId} not found`);
    }

    return order;
  }

  async updateOrderStatus(
    orderId: string,
    status: OrderStatus,
    trackingNumber?: string,
  ): Promise<OrderDocument> {
    if (!this.isValidObjectId(orderId)) {
      throw new BadRequestException('Invalid order ID format');
    }

    if (status === OrderStatus.CANCELLED) {
      return this.cancelOrder(orderId);
    }

    const updateData: Record<string, unknown> = { status };

    if (trackingNumber && status === OrderStatus.SHIPPED) {
      updateData['trackingNumber'] = trackingNumber;
    }
    if (status === OrderStatus.DELIVERED) {
      const existing = await this.orderModel.findById(orderId);
      if (
        existing &&
        existing.paymentDetails.method === PaymentMethod.COD &&
        !existing.isPaid
      ) {
        updateData['isPaid'] = true;
        updateData['paymentDetails.status'] = PaymentStatus.PAID;
        updateData['paymentDetails.paidAt'] = new Date();
      }
    }

    const order = await this.orderModel
      .findByIdAndUpdate(orderId, updateData, { new: true })
      .populate({
        path: 'items.productId',
        model: Product.name,
        select: 'title images',
      })
      .exec();

    if (!order) {
      throw new NotFoundException(`Order with ID ${orderId} not found`);
    }

    return order;
  }

  async cancelOrder(orderId: string, reason?: string): Promise<OrderDocument> {
    if (!this.isValidObjectId(orderId)) {
      throw new BadRequestException('Invalid order ID format');
    }

    const order = await this.orderModel.findById(orderId);
    if (!order) {
      throw new NotFoundException(`Order with ID ${orderId} not found`);
    }

    if (
      order.status !== OrderStatus.PENDING &&
      order.status !== OrderStatus.PROCESSING
    ) {
      throw new BadRequestException(
        'Cannot cancel order that is already shipped or delivered',
      );
    }

    await this.ordersService.restoreStock(order);

    order.status = OrderStatus.CANCELLED;
    if (
      order.paymentDetails.method === PaymentMethod.SSLCOMMERZ &&
      order.paymentDetails.status === PaymentStatus.PAID
    ) {
      order.notes = [
        order.notes,
        'Paid online — refund required via SSLCommerz merchant panel',
      ]
        .filter(Boolean)
        .join(' | ');
    }
    if (reason) {
      order.notes = [order.notes, `Cancelled: ${reason}`]
        .filter(Boolean)
        .join(' | ');
    }

    return order.save();
  }

  async deleteOrder(orderId: string): Promise<void> {
    if (!this.isValidObjectId(orderId)) {
      throw new BadRequestException('Invalid order ID format');
    }

    const order = await this.orderModel.findById(orderId);
    if (!order) {
      throw new NotFoundException(`Order with ID ${orderId} not found`);
    }
    if (
      order.status !== OrderStatus.DELIVERED &&
      order.status !== OrderStatus.CANCELLED
    ) {
      await this.ordersService.restoreStock(order);
    }
    const result = await this.orderModel.findByIdAndDelete(orderId);
    if (!result) {
      throw new NotFoundException(`Order with ID ${orderId} not found`);
    }
  }

  async getAllCustomers(params: GetCustomersParams) {
    const { page, limit, search } = params;
    const skip = (page - 1) * limit;
    const query: Record<string, unknown> = {};

    if (search) {
      const pattern = new RegExp(escapeRegex(search), 'i');
      query['$or'] = [{ name: pattern }, { email: pattern }];
    }

    const [customers, total] = await Promise.all([
      this.userModel
        .find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .select('-__v')
        .exec(),
      this.userModel.countDocuments(query),
    ]);

    const customersWithOrders = await Promise.all(
      customers.map(async (customer) => {
        const orderCount = await this.orderModel.countDocuments({
          'customer.userId': customer._id,
        });
        const totalSpent = await this.orderModel.aggregate([
          {
            $match: {
              'customer.userId': customer._id,
              isPaid: true,
            },
          },
          { $group: { _id: null, total: { $sum: '$totalPrice' } } },
        ]);
        return {
          ...customer.toObject(),
          orderCount,
          totalSpent: totalSpent[0]?.total || 0,
        };
      }),
    );

    return {
      customers: customersWithOrders,
      pagination: {
        currentPage: page,
        totalPages: Math.ceil(total / limit),
        totalCustomers: total,
        limit,
        hasNextPage: page < Math.ceil(total / limit),
        hasPrevPage: page > 1,
      },
    };
  }

  async getTopSellingProducts(limit: number = 10) {
    const topProducts = await this.orderModel.aggregate([
      {
        $match: {
          status: { $ne: OrderStatus.CANCELLED },
          $or: [
            { isPaid: true },
            { 'paymentDetails.method': PaymentMethod.COD },
          ],
        },
      },
      { $unwind: '$items' },
      {
        $group: {
          _id: '$items.productId',
          totalSold: { $sum: '$items.quantity' },
          totalRevenue: {
            $sum: { $multiply: ['$items.price', '$items.quantity'] },
          },
        },
      },
      { $sort: { totalSold: -1 } },
      { $limit: limit },
      {
        $lookup: {
          from: 'products',
          localField: '_id',
          foreignField: '_id',
          as: 'product',
        },
      },
      { $unwind: '$product' },
      {
        $project: {
          _id: '$product._id',
          title: '$product.title',
          images: '$product.images',
          price: '$product.price',
          stock: '$product.stock',
          category: '$product.category',
          totalSold: 1,
          totalRevenue: 1,
        },
      },
    ]);

    return topProducts;
  }

  async getRevenueAnalytics(period: string = 'month') {
    const now = new Date();
    let startDate: Date;
    let groupBy: Record<string, unknown>;

    switch (period) {
      case 'week':
        startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        groupBy = { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } };
        break;
      case 'month':
        startDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        groupBy = { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } };
        break;
      case 'year':
        startDate = new Date(now.getFullYear() - 1, now.getMonth(), 1);
        groupBy = { $dateToString: { format: '%Y-%m', date: '$createdAt' } };
        break;
      default:
        startDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        groupBy = { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } };
    }

    const revenueData = await this.orderModel.aggregate([
      { $match: { createdAt: { $gte: startDate }, isPaid: true } },
      {
        $group: {
          _id: groupBy,
          revenue: { $sum: '$totalPrice' },
          orders: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    return {
      period,
      data: revenueData.map(
        (item: { _id: string; revenue: number; orders: number }) => ({
          date: item._id,
          revenue: item.revenue,
          orders: item.orders,
        }),
      ),
    };
  }
}
