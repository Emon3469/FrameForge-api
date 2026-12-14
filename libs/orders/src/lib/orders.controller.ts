import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { Auth, CurrentUser } from '@FrameForge-api/auth';
import { CreateOrderDto, PaymentMethod } from '@FrameForge-api/models';
import type { AuthenticatedUser } from '@FrameForge-api/shared';
import { HttpResponseUtil } from '@FrameForge-api/utils';
import { OrdersService } from './orders.service';

@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Post('cod')
  @Auth()
  async createCashOnDeliveryOrder(
    @Body() dto: CreateOrderDto,
    @CurrentUser() user: AuthenticatedUser
  ) {
    const order = await this.ordersService.createOrder(user, dto, {
      paymentMethod: PaymentMethod.COD,
    });
    return HttpResponseUtil.created(order, 'Order placed successfully (Cash on Delivery)');
  }

  @Get()
  @Auth()
  async getUserOrders(
    @CurrentUser() user: AuthenticatedUser,
    @Query('page') page?: string,
    @Query('limit') limit?: string
  ) {
    const result = await this.ordersService.getOrdersByUserId(
      user.id,
      page ? parseInt(page, 10) || 1 : 1,
      limit ? parseInt(limit, 10) || 10 : 10
    );
    return HttpResponseUtil.success(result, 'Orders fetched successfully');
  }

  @Get(':id')
  @Auth()
  async getOrderById(@Param('id') orderId: string, @CurrentUser() user: AuthenticatedUser) {
    const order = await this.ordersService.getOrderById(orderId, user.id);
    return HttpResponseUtil.success(order, 'Order fetched successfully');
  }
}
