/**
 * ============================================================================
 *  SslCommerzService — the ONLY place that talks to SSLCommerz over HTTP.
 * ============================================================================
 *
 *  Why not the `sslcommerz-lts` npm package?
 *  That package is just a thin wrapper around the same three HTTP endpoints we
 *  call below. Calling them directly with axios:
 *    - shows you exactly what is happening (good for learning),
 *    - gives us full TypeScript types,
 *    - lets us add timeouts / logging / error handling the way we want.
 *
 *  The three SSLCommerz APIs we use:
 *
 *   1) Session API      POST {base}/gwprocess/v4/api.php
 *      → creates a payment session and returns `GatewayPageURL`
 *        (the hosted page where the customer pays with bKash, Nagad, card...).
 *
 *   2) Validation API   GET  {base}/validator/api/validationserverAPI.php
 *      → after payment SSLCommerz gives us a `val_id`. We send it back to
 *        SSLCommerz to confirm the payment is real. NEVER mark an order paid
 *        without calling this.
 *
 *   3) Transaction Query API  GET {base}/validator/api/merchantTransIDvalidationAPI.php
 *      → look up a payment by OUR `tran_id` (handy for reconciliation, e.g.
 *        when the customer closed the browser before being redirected back).
 *
 *  Base URLs:
 *    Sandbox : https://sandbox.sslcommerz.com
 *    Live    : https://securepay.sslcommerz.com
 *  Controlled by SSLCOMMERZ_IS_LIVE in .env
 * ============================================================================
 */
import { BadGatewayException, Injectable, Logger } from '@nestjs/common';
import axios, { AxiosError, AxiosInstance } from 'axios';
import { createHash } from 'crypto';
import { AppConfigService } from '@FrameForge-api/config';
import { PaymentGateway } from '@FrameForge-api/models';
import type {
  SslCommerzCallbackPayload,
  SslCommerzGateway,
  SslCommerzInitRequest,
  SslCommerzInitResponse,
  SslCommerzTransactionQueryResponse,
  SslCommerzValidationResponse,
} from '@FrameForge-api/shared';

const SANDBOX_BASE_URL = 'https://sandbox.sslcommerz.com';
const LIVE_BASE_URL = 'https://securepay.sslcommerz.com';

/**
 * How each PaymentGateway is shown on SSLCommerz.
 *
 *  - `multiCardName` is sent as `multi_card_name` in the session request and
 *    limits which gateways the hosted page shows. We only use the documented
 *    GROUP values here (mobilebank, internetbank, visacard, ...), which are
 *    accepted by every store.
 *
 *  - `match` is used to find a single wallet (bKash, Nagad...) inside the
 *    `desc` array of the session response. Every entry of `desc` has a
 *    `redirectGatewayURL`, which opens that wallet DIRECTLY (skipping the
 *    gateway list). If the wallet is not enabled on your store we fall back to
 *    `GatewayPageURL` (filtered by multi_card_name).
 */
const GATEWAY_MAP: Record<PaymentGateway, { multiCardName?: string; match?: string[] }> = {
  [PaymentGateway.ALL]: {},
  [PaymentGateway.BKASH]: { multiCardName: 'mobilebank', match: ['bkash'] },
  [PaymentGateway.NAGAD]: { multiCardName: 'mobilebank', match: ['nagad'] },
  [PaymentGateway.ROCKET]: { multiCardName: 'mobilebank', match: ['dbblmobilebanking', 'rocket'] },
  [PaymentGateway.UPAY]: { multiCardName: 'mobilebank', match: ['upay'] },
  [PaymentGateway.MOBILE_BANKING]: { multiCardName: 'mobilebank' },
  [PaymentGateway.CARD]: { multiCardName: 'visacard,mastercard,amexcard,othercard' },
  [PaymentGateway.INTERNET_BANKING]: { multiCardName: 'internetbank' },
};

@Injectable()
export class SslCommerzService {
  private readonly logger = new Logger(SslCommerzService.name);
  private readonly http: AxiosInstance;

  constructor(private readonly config: AppConfigService) {
    this.http = axios.create({
      baseURL: this.baseUrl,
      timeout: 30_000,
    });
    this.logger.log(
      `SSLCommerz running in ${this.config.paymentConfig.isLive ? 'LIVE' : 'SANDBOX'} mode (${this.baseUrl})`
    );
  }

  get baseUrl(): string {
    return this.config.paymentConfig.isLive ? LIVE_BASE_URL : SANDBOX_BASE_URL;
  }

  /** `multi_card_name` value for the chosen gateway (undefined = show everything). */
  multiCardNameFor(gateway: PaymentGateway = PaymentGateway.ALL): string | undefined {
    return GATEWAY_MAP[gateway]?.multiCardName;
  }

  /**
   * ---------------------------------------------------------------------------
   *  STEP 1 — Create a payment session
   * ---------------------------------------------------------------------------
   *  SSLCommerz expects `application/x-www-form-urlencoded`, NOT JSON.
   *  On success it returns `status: "SUCCESS"` and a `GatewayPageURL`.
   *  On failure it returns `status: "FAILED"` and `failedreason`
   *  (e.g. wrong store id/password, amount < 10 BDT, missing cus_phone...).
   */
  async initSession(payload: SslCommerzInitRequest): Promise<SslCommerzInitResponse> {
    const { storeId, storePassword } = this.config.paymentConfig;

    const form = new URLSearchParams();
    form.append('store_id', storeId);
    form.append('store_passwd', storePassword);
    for (const [key, value] of Object.entries(payload)) {
      if (value !== undefined && value !== null && value !== '') {
        form.append(key, String(value));
      }
    }

    let data: SslCommerzInitResponse;
    try {
      const response = await this.http.post<SslCommerzInitResponse>(
        '/gwprocess/v4/api.php',
        form.toString(),
        { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
      );
      data = response.data;
    } catch (error) {
      throw this.toGatewayError('create payment session', error);
    }

    if (data?.status !== 'SUCCESS' || !data.GatewayPageURL) {
      this.logger.error(`SSLCommerz session failed: ${data?.failedreason || 'unknown reason'}`);
      throw new BadGatewayException(
        `Payment gateway rejected the request: ${data?.failedreason || 'unknown reason'}`
      );
    }

    return data;
  }

  /**
   * ---------------------------------------------------------------------------
   *  STEP 3 — Validate a payment using the `val_id` SSLCommerz gave us
   * ---------------------------------------------------------------------------
   *  `status` will be:
   *    VALID               → payment successful, first time validated
   *    VALIDATED           → payment successful, already validated before
   *    INVALID_TRANSACTION → fake/failed val_id — do NOT deliver the order
   */
  async validatePayment(valId: string): Promise<SslCommerzValidationResponse> {
    const { storeId, storePassword } = this.config.paymentConfig;
    try {
      const { data } = await this.http.get<SslCommerzValidationResponse>(
        '/validator/api/validationserverAPI.php',
        {
          params: {
            val_id: valId,
            store_id: storeId,
            store_passwd: storePassword,
            v: 1,
            format: 'json',
          },
        }
      );
      return data;
    } catch (error) {
      throw this.toGatewayError('validate payment', error);
    }
  }

  /**
   *  Transaction Query API — look up every attempt made for one of OUR tran_ids.
   *  Useful when you never received the success/IPN callback.
   */
  async queryByTransactionId(tranId: string): Promise<SslCommerzTransactionQueryResponse> {
    const { storeId, storePassword } = this.config.paymentConfig;
    try {
      const { data } = await this.http.get<SslCommerzTransactionQueryResponse>(
        '/validator/api/merchantTransIDvalidationAPI.php',
        {
          params: {
            tran_id: tranId,
            store_id: storeId,
            store_passwd: storePassword,
            format: 'json',
          },
        }
      );
      return data;
    } catch (error) {
      throw this.toGatewayError('query transaction', error);
    }
  }

  /**
   * ---------------------------------------------------------------------------
   *  IPN / callback signature check (verify_sign)
   * ---------------------------------------------------------------------------
   *  Every POST from SSLCommerz contains:
   *     verify_key  = "amount,bank_tran_id,...,val_id"  (list of signed fields)
   *     verify_sign = md5 hash
   *
   *  Algorithm (same as the official PHP/Node samples):
   *    1. take every field listed in verify_key
   *    2. add  store_passwd = md5(YOUR_STORE_PASSWORD)
   *    3. sort the keys alphabetically
   *    4. join as  key1=value1&key2=value2...
   *    5. md5 of that string must equal verify_sign
   *
   *  This proves the request came from SSLCommerz. We STILL call the
   *  validation API afterwards — the signature does not prove the money arrived.
   */
  verifySignature(payload: SslCommerzCallbackPayload): boolean {
    const { verify_sign: verifySign, verify_key: verifyKey } = payload;
    if (!verifySign || !verifyKey) {
      return false;
    }

    const data: Record<string, string> = {};
    for (const key of verifyKey.split(',')) {
      data[key] = payload[key] ?? '';
    }
    data['store_passwd'] = this.md5(this.config.paymentConfig.storePassword);

    const hashString = Object.keys(data)
      .sort()
      .map((key) => `${key}=${data[key]}`)
      .join('&');

    return this.md5(hashString) === verifySign;
  }

  /**
   *  Picks the URL to send the customer to.
   *   - ALL / groups      → GatewayPageURL (hosted page, filtered by multi_card_name)
   *   - a single wallet   → that wallet's redirectGatewayURL from `desc`
   *                         (falls back to GatewayPageURL if not enabled on the store)
   */
  resolveRedirectUrl(session: SslCommerzInitResponse, gateway: PaymentGateway = PaymentGateway.ALL): string {
    const fallback = session.GatewayPageURL as string;
    const keywords = GATEWAY_MAP[gateway]?.match;
    if (!keywords || !session.desc?.length) {
      return fallback;
    }

    const match = session.desc.find((entry: SslCommerzGateway) => {
      const haystack = `${entry.gw ?? ''} ${entry.name ?? ''}`.toLowerCase();
      return keywords.some((keyword) => haystack.includes(keyword));
    });

    if (!match?.redirectGatewayURL) {
      this.logger.warn(`Gateway ${gateway} is not enabled on this store, using the full payment page`);
      return fallback;
    }
    return match.redirectGatewayURL;
  }

  private md5(value: string): string {
    return createHash('md5').update(value).digest('hex');
  }

  private toGatewayError(action: string, error: unknown): BadGatewayException {
    const message =
      error instanceof AxiosError
        ? `${error.message}${error.response ? ` (HTTP ${error.response.status})` : ''}`
        : (error as Error)?.message || 'unknown error';
    this.logger.error(`Failed to ${action} with SSLCommerz: ${message}`);
    return new BadGatewayException(`Could not ${action} with the payment gateway. Please try again.`);
  }
}
