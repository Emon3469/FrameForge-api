import { Body, Controller, Delete, Get, Param, Patch, Query } from '@nestjs/common';
import { Auth } from '@FrameForge-api/auth';
import { CancelOrderDto, OrderStatus, UpdateOrderStatusDto, UserRole } from '@FrameForge-api/models';
import { HttpResponseUtil } from '@FrameForge-api/utils';
import { AdminService } from './admin.service';

const toInt = (value: string | undefined, fallback: number) => {
  const parsed = value ? parseInt(value, 10) : NaN;
  return Number.isNaN(parsed) || parsed < 1 ? fallback : parsed;
};

@Controller('admin')
@Auth(UserRole.ADMIN)
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('stats')
  async getDashboardStats() {
    const stats = await this.adminService.getDashboardStats();
    return HttpResponseUtil.success(stats, 'Dashboard stats retrieved successfully');
  }

  @Get('customers')
  async getAllCustomers(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('search') search?: string
  ) {
    const result = await this.adminService.getAllCustomers({
      page: toInt(page, 1),
      limit: Math.min(toInt(limit, 10), 100),
      search,
    });
    return HttpResponseUtil.success(result, 'Customers retrieved successfully');
  }

  @Get('products/top')
  async getTopProducts(@Query('limit') limit?: string) {
    const products = await this.adminService.getTopSellingProducts(Math.min(toInt(limit, 10), 100));
    return HttpResponseUtil.success(products, 'Top products retrieved successfully');
  }

  @Get('analytics/revenue')
  async getRevenueAnalytics(@Query('period') period?: string) {
    const analytics = await this.adminService.getRevenueAnalytics(period || 'month');
    return HttpResponseUtil.success(analytics, 'Revenue analytics retrieved successfully');
  }

  @Get('orders/recent')
  async getRecentOrders(@Query('limit') limit?: string) {
    const orders = await this.adminService.getRecentOrders(Math.min(toInt(limit, 10), 100));
    return HttpResponseUtil.success(orders, 'Recent orders retrieved successfully');
  }

  @Get('orders')
  async getAllOrders(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('status') status?: OrderStatus,
    @Query('search') search?: string,
    @Query('sortBy') sortBy?: string,
    @Query('sortOrder') sortOrder?: 'asc' | 'desc'
  ) {
    const result = await this.adminService.getAllOrders({
      page: toInt(page, 1),
      limit: Math.min(toInt(limit, 10), 100),
      status: status && Object.values(OrderStatus).includes(status) ? status : undefined,
      search,
      sortBy,
      sortOrder,
    });
    return HttpResponseUtil.success(result, 'Orders retrieved successfully');
  }

  @Get('orders/:id')
  async getOrderById(@Param('id') id: string) {
    const order = await this.adminService.getOrderById(id);
    return HttpResponseUtil.success(order, 'Order retrieved successfully');
  }

  @Patch('orders/:id/status')
  async updateOrderStatus(@Param('id') id: string, @Body() dto: UpdateOrderStatusDto) {
    const order = await this.adminService.updateOrderStatus(id, dto.status, dto.trackingNumber);
    return HttpResponseUtil.updated(order, 'Order status updated successfully');
  }

  @Patch('orders/:id/cancel')
  async cancelOrder(@Param('id') id: string, @Body() dto: CancelOrderDto) {
    const order = await this.adminService.cancelOrder(id, dto.reason);
    return HttpResponseUtil.updated(order, 'Order cancelled successfully');
  }

  @Delete('orders/:id')
  async deleteOrder(@Param('id') id: string) {
    await this.adminService.deleteOrder(id);
    return HttpResponseUtil.deleted(null, 'Order deleted successfully');
  }
}
