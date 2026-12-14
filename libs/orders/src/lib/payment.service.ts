/**
 * ============================================================================
 *  PaymentService — the SSLCommerz checkout flow, step by step
 * ============================================================================
 *
 *   Frontend            Our API (this file)               SSLCommerz
 *   --------            -------------------               ----------
 *   1. POST /payment/initiate ─▶ price cart, save PENDING order,
 *                                 create session ──────────▶ /gwprocess/v4/api.php
 *                                 ◀─────────────────────────  GatewayPageURL
 *      ◀── { redirectUrl }
 *   2. window.location = redirectUrl ─────────────────────▶ customer pays with
 *                                                           bKash / Nagad / card
 *   3.                            ◀── POST success_url / fail_url / cancel_url
 *                                     (customer's browser, form-urlencoded)
 *                                 validate val_id ─────────▶ validationserverAPI.php
 *                                 mark order PAID
 *      ◀── 303 redirect to FRONTEND_URL/payment/success?...
 *   4.                            ◀── POST ipn_url (server-to-server, may arrive
 *                                     before OR after step 3, or be the only
 *                                     signal if the customer closed the tab)
 *
 *  Golden rules:
 *   - Never trust the amount sent by the frontend — we price the cart ourselves.
 *   - Never trust the success redirect alone — always call the validation API.
 *   - Compare tran_id, amount and currency from the validation API with our order.
 *   - Make "mark as paid" idempotent — success_url and IPN both trigger it.
 * ============================================================================
 */
import { Injectable, Logger } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { AppConfigService } from '@FrameForge-api/config';
import {
  InitiatePaymentDto,
  PaymentGateway,
  PaymentMethod,
  PaymentStatus,
  type OrderDocument,
} from '@FrameForge-api/models';
import {
  API_PREFIX,
  type AuthenticatedUser,
  type PaymentInitiationResult,
  type SslCommerzCallbackPayload,
  type SslCommerzInitRequest,
  type SslCommerzValidationResponse,
} from '@FrameForge-api/shared';
import { BadRequestException, NotFoundException } from '@FrameForge-api/utils';
import { OrdersService } from './orders.service';
import { SslCommerzService } from './sslcommerz.service';

/** SSLCommerz rejects sessions below 10 BDT and above 500,000 BDT. */
const MIN_AMOUNT = 10;
const MAX_AMOUNT = 500000;

export type PaymentOutcome = 'success' | 'fail' | 'cancel';

@Injectable()
export class PaymentService {
  private readonly logger = new Logger(PaymentService.name);

  constructor(
    private readonly config: AppConfigService,
    private readonly ordersService: OrdersService,
    private readonly sslCommerz: SslCommerzService
  ) {}

  /**
   * ---------------------------------------------------------------------------
   *  STEP 1 — POST /payment/initiate
   * ---------------------------------------------------------------------------
   */
  async initiatePayment(
    user: AuthenticatedUser,
    dto: InitiatePaymentDto
  ): Promise<PaymentInitiationResult> {
    const gateway = dto.gateway ?? PaymentGateway.ALL;

    // 1a. Price the cart on the server (validates stock + real prices).
    const cart = await this.ordersService.priceCart(dto.items, dto.shippingAddress.city);
    if (cart.totalPrice < MIN_AMOUNT || cart.totalPrice > MAX_AMOUNT) {
      throw new BadRequestException(
        `Online payment amount must be between ${MIN_AMOUNT} and ${MAX_AMOUNT} BDT`
      );
    }

    // 1b. Our own unique transaction id. SSLCommerz sends it back in every callback,
    //     so it is how we find the order again later.
    const tranId = this.generateTranId();

    // 1c. Save the order BEFORE talking to SSLCommerz, in PENDING state.
    const order = await this.ordersService.createOrder(user, dto, {
      paymentMethod: PaymentMethod.SSLCOMMERZ,
      gateway,
      tranId,
    });

    // 1d. Build the session request. success/fail/cancel/ipn point back to this API.
    const callbackBase = `${this.config.appConfig.appUrl}/${API_PREFIX}/payment/sslcommerz`;
    const address = order.shippingAddress;
    const payload: SslCommerzInitRequest = {
      total_amount: order.totalPrice.toFixed(2),
      currency: 'BDT',
      tran_id: tranId,
      success_url: `${callbackBase}/success`,
      fail_url: `${callbackBase}/fail`,
      cancel_url: `${callbackBase}/cancel`,
      ipn_url: `${callbackBase}/ipn`,
      multi_card_name: this.sslCommerz.multiCardNameFor(gateway),

      cus_name: order.customer.name,
      cus_email: order.customer.email,
      cus_phone: order.customer.phone,
      cus_add1: address.addressLine1,
      cus_add2: address.addressLine2,
      cus_city: address.city,
      cus_state: address.district,
      cus_postcode: address.postalCode,
      cus_country: address.country || 'Bangladesh',

      shipping_method: 'Courier',
      num_of_item: order.items.reduce((sum, item) => sum + item.quantity, 0),
      ship_name: order.customer.name,
      ship_add1: address.addressLine1,
      ship_add2: address.addressLine2,
      ship_city: address.city,
      ship_state: address.district,
      ship_postcode: address.postalCode,
      ship_country: address.country || 'Bangladesh',

      product_name: order.items.map((item) => item.title).join(', ').slice(0, 250),
      product_category: 'Frames',
      product_profile: 'physical-goods',

      // value_a..value_d are returned to us untouched — handy for extra lookups.
      value_a: String(order._id),
      value_b: user.id,
    };

    // 1e. Call SSLCommerz. If it fails, mark our order FAILED so it doesn't hang around.
    let session;
    try {
      session = await this.sslCommerz.initSession(payload);
    } catch (error) {
      await this.ordersService.markPaymentUnsuccessful(
        tranId,
        PaymentStatus.FAILED,
        'Could not create SSLCommerz session'
      );
      throw error;
    }
    await this.ordersService.attachSessionKey(order._id, session.sessionkey);

    // 1f. Give the frontend the URL to redirect to (+ every enabled gateway).
    return {
      orderId: String(order._id),
      tranId,
      amount: order.totalPrice,
      currency: 'BDT',
      redirectUrl: this.sslCommerz.resolveRedirectUrl(session, gateway),
      gateways: (session.desc || []).map((g) => ({
        name: g.name,
        type: g.type,
        logo: g.logo,
        redirectUrl: g.redirectGatewayURL,
      })),
    };
  }

  /**
   * ---------------------------------------------------------------------------
   *  STEP 3 — success_url (browser redirect from SSLCommerz)
   * ---------------------------------------------------------------------------
   *  Returns the frontend URL the browser should be sent to.
   */
  async handleSuccess(payload: SslCommerzCallbackPayload): Promise<string> {
    const { tran_id: tranId, val_id: valId } = payload;
    if (!tranId || !valId) {
      return this.frontendUrl('fail', { reason: 'missing_transaction' });
    }

    try {
      const order = await this.confirmPayment(tranId, valId);
      return this.frontendUrl('success', { orderId: String(order._id), tranId });
    } catch (error) {
      this.logger.error(`Payment confirmation failed for ${tranId}: ${(error as Error).message}`);
      return this.frontendUrl('fail', { tranId, reason: 'validation_failed' });
    }
  }

  /**
   *  fail_url / cancel_url — the customer did not pay. We only move a PENDING
   *  payment to FAILED/CANCELLED; a later valid IPN can still mark it PAID.
   */
  async handleUnsuccessful(
    payload: SslCommerzCallbackPayload,
    outcome: Exclude<PaymentOutcome, 'success'>
  ): Promise<string> {
    const tranId = payload.tran_id;
    if (tranId) {
      const status = outcome === 'cancel' ? PaymentStatus.CANCELLED : PaymentStatus.FAILED;
      await this.ordersService
        .markPaymentUnsuccessful(tranId, status, payload.error || payload.status)
        .catch((error) => this.logger.error(`Could not update ${tranId}: ${error.message}`));
    }
    return this.frontendUrl(outcome, { tranId });
  }

  /**
   * ---------------------------------------------------------------------------
   *  STEP 4 — IPN (Instant Payment Notification), server to server
   * ---------------------------------------------------------------------------
   *  Configure it in the SSLCommerz merchant panel AND send it as ipn_url.
   *  It must be publicly reachable (use ngrok in development).
   */
  async handleIpn(payload: SslCommerzCallbackPayload): Promise<{ received: boolean; status: string }> {
    if (!this.sslCommerz.verifySignature(payload)) {
      this.logger.warn(`IPN with invalid signature ignored (tran_id=${payload.tran_id})`);
      return { received: false, status: 'INVALID_SIGNATURE' };
    }

    const { tran_id: tranId, val_id: valId, status } = payload;

    if ((status === 'VALID' || status === 'VALIDATED') && valId) {
      await this.confirmPayment(tranId, valId);
      return { received: true, status: 'PAID' };
    }

    if (status === 'FAILED' || status === 'CANCELLED' || status === 'EXPIRED') {
      await this.ordersService.markPaymentUnsuccessful(
        tranId,
        status === 'CANCELLED' ? PaymentStatus.CANCELLED : PaymentStatus.FAILED,
        payload.error || status
      );
    }

    return { received: true, status };
  }

  /** GET /payment/status/:tranId — lets the frontend poll the result. */
  async getPaymentStatus(tranId: string, user: AuthenticatedUser) {
    const order = await this.ordersService.findByTranId(tranId);
    if (!order || order.customer.userId.toString() !== user.id) {
      throw new NotFoundException('Payment not found');
    }
    return this.toStatusResponse(order);
  }

  /**
   *  POST /payment/status/:tranId/sync — asks SSLCommerz directly (Transaction
   *  Query API) and updates the order. Use it when no callback/IPN arrived.
   */
  async syncPaymentStatus(tranId: string, user: AuthenticatedUser) {
    const order = await this.ordersService.findByTranId(tranId);
    if (!order || order.customer.userId.toString() !== user.id) {
      throw new NotFoundException('Payment not found');
    }

    if (order.paymentDetails.status !== PaymentStatus.PAID) {
      const result = await this.sslCommerz.queryByTransactionId(tranId);
      const validAttempt = result.element?.find(
        (el) => (el.status === 'VALID' || el.status === 'VALIDATED') && el.val_id
      );
      if (validAttempt) {
        const updated = await this.confirmPayment(tranId, validAttempt.val_id);
        return this.toStatusResponse(updated);
      }
    }

    return this.toStatusResponse(order);
  }

  /**
   *  The heart of the integration: validate with SSLCommerz, compare with our
   *  order, then mark it paid (idempotent).
   */
  private async confirmPayment(tranId: string, valId: string): Promise<OrderDocument> {
    const order = await this.ordersService.findByTranId(tranId);
    if (!order) {
      throw new NotFoundException(`No order found for transaction ${tranId}`);
    }

    if (order.paymentDetails.status === PaymentStatus.PAID) {
      return order;
    }

    const validation = await this.sslCommerz.validatePayment(valId);
    this.assertValidationMatchesOrder(validation, order);

    return this.ordersService.markOrderPaid(order, {
      valId: validation.val_id,
      bankTranId: validation.bank_tran_id,
      cardType: validation.card_type,
      cardIssuer: validation.card_issuer,
      riskLevel: validation.risk_level,
    });
  }

  private assertValidationMatchesOrder(
    validation: SslCommerzValidationResponse,
    order: OrderDocument
  ): void {
    if (validation.status !== 'VALID' && validation.status !== 'VALIDATED') {
      throw new BadRequestException(`Payment is not valid (status: ${validation.status})`);
    }

    if (validation.tran_id !== order.paymentDetails.tranId) {
      throw new BadRequestException('Transaction id mismatch');
    }

    // currency_type/currency_amount = what the customer was charged in the original
    // currency; amount/currency = what was settled. For BDT both are the same.
    const currency = validation.currency_type || validation.currency;
    const amount = Number(validation.currency_amount ?? validation.amount);

    if (currency !== 'BDT') {
      throw new BadRequestException(`Currency mismatch (got ${currency})`);
    }
    if (Number.isNaN(amount) || Math.abs(amount - order.totalPrice) > 0.01) {
      throw new BadRequestException(
        `Amount mismatch. Expected ${order.totalPrice}, received ${validation.currency_amount ?? validation.amount}`
      );
    }
  }

  private toStatusResponse(order: OrderDocument) {
    return {
      orderId: String(order._id),
      tranId: order.paymentDetails.tranId,
      orderStatus: order.status,
      paymentStatus: order.paymentDetails.status,
      isPaid: order.isPaid,
      amount: order.totalPrice,
      currency: order.paymentDetails.currency,
      paidWith: order.paymentDetails.cardType,
      paidAt: order.paymentDetails.paidAt,
    };
  }

  /** e.g. FF-M3K9X2-A1B2C3D4 — unique, URL safe and well under SSLCommerz's 30 char limit. */
  private generateTranId(): string {
    return `FF-${Date.now().toString(36).toUpperCase()}-${randomBytes(4).toString('hex').toUpperCase()}`;
  }

  private frontendUrl(outcome: PaymentOutcome, params: Record<string, string | undefined>): string {
    const url = new URL(`${this.config.appConfig.frontendUrl}/payment/${outcome}`);
    for (const [key, value] of Object.entries(params)) {
      if (value) url.searchParams.set(key, value);
    }
    return url.toString();
  }
}
