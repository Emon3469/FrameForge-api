import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Order, OrderSchema, Product, ProductSchema } from '@FrameForge-api/models';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { PaymentController } from './payment.controller';
import { PaymentService } from './payment.service';
import { SslCommerzService } from './sslcommerz.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Order.name, schema: OrderSchema },
      { name: Product.name, schema: ProductSchema },
    ]),
  ],
  controllers: [OrdersController, PaymentController],
  providers: [OrdersService, PaymentService, SslCommerzService],
  exports: [OrdersService, PaymentService, SslCommerzService],
})
export class OrdersModule {}
