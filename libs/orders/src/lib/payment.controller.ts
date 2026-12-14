/**
 * ============================================================================
 *  PaymentController — HTTP routes for the SSLCommerz integration
 * ============================================================================
 *  (all routes are prefixed with /api/v1)
 *
 *  Called by OUR frontend (JWT required):
 *    GET  /payment/methods                → gateways the checkout page can offer
 *    POST /payment/initiate               → STEP 1, returns { redirectUrl }
 *    GET  /payment/status/:tranId         → read the payment result from our DB
 *    POST /payment/status/:tranId/sync    → re-check with SSLCommerz (no callback came)
 *
 *  Called by SSLCommerz (must be @Public — no JWT, and cookies are NOT sent
 *  because SSLCommerz is a different site):
 *    POST /payment/sslcommerz/success     → browser redirect after a successful payment
 *    POST /payment/sslcommerz/fail        → browser redirect after a failed payment
 *    POST /payment/sslcommerz/cancel      → browser redirect when the customer cancels
 *    POST /payment/sslcommerz/ipn         → server-to-server notification
 *
 *  SSLCommerz sends `application/x-www-form-urlencoded` bodies. NestJS (Express)
 *  parses those out of the box, so `@Body()` gives us a plain object.
 * ============================================================================
 */
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Auth, CurrentUser, Public } from '@FrameForge-api/auth';
import { InitiatePaymentDto, PaymentGateway } from '@FrameForge-api/models';
import type { AuthenticatedUser, SslCommerzCallbackPayload } from '@FrameForge-api/shared';
import { HttpResponseUtil } from '@FrameForge-api/utils';
import { PaymentService } from './payment.service';

@Controller('payment')
export class PaymentController {
  constructor(private readonly paymentService: PaymentService) {}

  @Get('methods')
  @Public()
  getPaymentMethods() {
    return HttpResponseUtil.success(
      [
        { gateway: PaymentGateway.ALL, label: 'All payment options' },
        { gateway: PaymentGateway.BKASH, label: 'bKash' },
        { gateway: PaymentGateway.NAGAD, label: 'Nagad' },
        { gateway: PaymentGateway.ROCKET, label: 'Rocket' },
        { gateway: PaymentGateway.UPAY, label: 'Upay' },
        { gateway: PaymentGateway.MOBILE_BANKING, label: 'Any mobile banking' },
        { gateway: PaymentGateway.CARD, label: 'Visa / Mastercard / Amex' },
        { gateway: PaymentGateway.INTERNET_BANKING, label: 'Internet banking' },
      ],
      'Payment methods fetched'
    );
  }

  @Post('initiate')
  @Auth()
  @HttpCode(HttpStatus.CREATED)
  async initiatePayment(@Body() dto: InitiatePaymentDto, @CurrentUser() user: AuthenticatedUser) {
    const result = await this.paymentService.initiatePayment(user, dto);
    return HttpResponseUtil.created(result, 'Payment session created. Redirect the customer to redirectUrl');
  }

  @Get('status/:tranId')
  @Auth()
  async getPaymentStatus(@Param('tranId') tranId: string, @CurrentUser() user: AuthenticatedUser) {
    const status = await this.paymentService.getPaymentStatus(tranId, user);
    return HttpResponseUtil.success(status, 'Payment status fetched');
  }

  @Post('status/:tranId/sync')
  @Auth()
  @HttpCode(HttpStatus.OK)
  async syncPaymentStatus(@Param('tranId') tranId: string, @CurrentUser() user: AuthenticatedUser) {
    const status = await this.paymentService.syncPaymentStatus(tranId, user);
    return HttpResponseUtil.success(status, 'Payment status synced with SSLCommerz');
  }

  @Post('sslcommerz/success')
  @Public()
  async sslCommerzSuccess(@Body() payload: SslCommerzCallbackPayload, @Res() res: Response) {
    const redirectTo = await this.paymentService.handleSuccess(payload ?? ({} as SslCommerzCallbackPayload));
    return res.redirect(HttpStatus.SEE_OTHER, redirectTo);
  }

  @Post('sslcommerz/fail')
  @Public()
  async sslCommerzFail(@Body() payload: SslCommerzCallbackPayload, @Res() res: Response) {
    const redirectTo = await this.paymentService.handleUnsuccessful(payload ?? ({} as SslCommerzCallbackPayload), 'fail');
    return res.redirect(HttpStatus.SEE_OTHER, redirectTo);
  }

  @Post('sslcommerz/cancel')
  @Public()
  async sslCommerzCancel(@Body() payload: SslCommerzCallbackPayload, @Res() res: Response) {
    const redirectTo = await this.paymentService.handleUnsuccessful(payload ?? ({} as SslCommerzCallbackPayload), 'cancel');
    return res.redirect(HttpStatus.SEE_OTHER, redirectTo);
  }

  @Post('sslcommerz/ipn')
  @Public()
  @HttpCode(HttpStatus.OK)
  async sslCommerzIpn(@Body() payload: SslCommerzCallbackPayload) {
    return this.paymentService.handleIpn(payload ?? ({} as SslCommerzCallbackPayload));
  }
}
