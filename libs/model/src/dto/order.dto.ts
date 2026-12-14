import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsEmail,
  IsEnum,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { OrderStatus, PaymentGateway } from '../schema/order.schema';

export class OrderItemDto {
  @IsMongoId()
  productId!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  quantity!: number;
}

export class ShippingAddressDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  addressLine1!: string;

  @IsString()
  @IsOptional()
  @MaxLength(200)
  addressLine2?: string;

  @IsString()
  @IsNotEmpty()
  city!: string;

  @IsString()
  @IsOptional()
  district?: string;

  @Matches(/^\d{4}$/, { message: 'postalCode must be a 4 digit Bangladeshi post code' })
  postalCode!: string;

  @IsString()
  @IsOptional()
  country?: string;
}

export class CustomerInfoDto {
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsEmail()
  @IsOptional()
  email?: string;

  @Matches(/^(?:\+?88)?01[3-9]\d{8}$/, {
    message: 'phone must be a valid Bangladeshi mobile number (e.g. 01712345678)',
  })
  phone!: string;
}

class BaseCheckoutDto {
  @ValidateNested()
  @Type(() => CustomerInfoDto)
  customer!: CustomerInfoDto;

  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => OrderItemDto)
  items!: OrderItemDto[];

  @ValidateNested()
  @Type(() => ShippingAddressDto)
  shippingAddress!: ShippingAddressDto;

  @IsString()
  @IsOptional()
  @MaxLength(500)
  notes?: string;
}

export class CreateOrderDto extends BaseCheckoutDto {}

/**
 * Body of POST /payment/initiate.
 * `gateway` lets the customer choose bKash / Nagad / card ... on our own
 * checkout page; when omitted the full SSLCommerz page is shown.
 */
export class InitiatePaymentDto extends BaseCheckoutDto {
  @IsEnum(PaymentGateway)
  @IsOptional()
  gateway?: PaymentGateway;
}

export class UpdateOrderStatusDto {
  @IsEnum(OrderStatus)
  status!: OrderStatus;

  @IsString()
  @IsOptional()
  trackingNumber?: string;
}

export class CancelOrderDto {
  @IsString()
  @IsOptional()
  @MaxLength(300)
  reason?: string;
}
