/**
 * ============================================================================
 *  SSLCommerz type definitions
 * ============================================================================
 *  These interfaces describe the exact payloads exchanged with SSLCommerz
 *  (API v4). Field names are snake_case because that is what SSLCommerz
 *  sends/expects — do not rename them.
 *
 *  Official reference: https://developer.sslcommerz.com/doc/v4/
 * ============================================================================
 */

/**
 * STEP 1 payload — sent to `/gwprocess/v4/api.php` to create a payment session.
 * `store_id` and `store_passwd` are added automatically by SslCommerzService.
 */
export interface SslCommerzInitRequest {
  /** Amount to charge. SSLCommerz accepts 10.00 – 500000.00 BDT. */
  total_amount: string;
  /** ISO currency. We always use BDT (bKash/Nagad only work with BDT). */
  currency: 'BDT';
  /** OUR unique transaction id. SSLCommerz echoes it back in every callback. */
  tran_id: string;

  /** Where SSLCommerz redirects (POSTs) the customer's browser afterwards. */
  success_url: string;
  fail_url: string;
  cancel_url: string;
  /** Server-to-server notification (Instant Payment Notification). */
  ipn_url?: string;

  /**
   * Restricts which gateways are shown on the hosted payment page.
   * Group values: `mobilebank`, `internetbank`, `visacard`, `mastercard`,
   * `amexcard`, `othercard` (comma-separated list is allowed).
   */
  multi_card_name?: string;

  /** Customer info (all required by SSLCommerz). */
  cus_name: string;
  cus_email: string;
  cus_add1: string;
  cus_add2?: string;
  cus_city: string;
  cus_state?: string;
  cus_postcode: string;
  cus_country: string;
  cus_phone: string;

  /** Shipping info. When `shipping_method` is not `NO`, the ship_* fields are required. */
  shipping_method: 'NO' | 'YES' | 'Courier';
  num_of_item?: number;
  ship_name?: string;
  ship_add1?: string;
  ship_add2?: string;
  ship_city?: string;
  ship_state?: string;
  ship_postcode?: string;
  ship_country?: string;

  /** Product info (required). */
  product_name: string;
  product_category: string;
  product_profile:
    | 'general'
    | 'physical-goods'
    | 'non-physical-goods'
    | 'airline-tickets'
    | 'travel-vertical'
    | 'telecom-vertical';

  /** Four free-form fields that SSLCommerz returns untouched in every callback. */
  value_a?: string;
  value_b?: string;
  value_c?: string;
  value_d?: string;
}

/** One entry of the `desc` array: a single gateway (bKash, Nagad, a card...). */
export interface SslCommerzGateway {
  name: string;
  type: string;
  logo: string;
  gw: string;
  r_flag: string;
  /** Direct link that skips the gateway list and opens THIS gateway. */
  redirectGatewayURL: string;
}

/** STEP 1 response. */
export interface SslCommerzInitResponse {
  status: 'SUCCESS' | 'FAILED';
  failedreason?: string;
  sessionkey?: string;
  /** Hosted payment page that lists every enabled gateway. */
  GatewayPageURL?: string;
  redirectGatewayURL?: string;
  storeBanner?: string;
  storeLogo?: string;
  desc?: SslCommerzGateway[];
  is_direct_pay_enable?: string;
}

/**
 * STEP 2 — what SSLCommerz POSTs (form-urlencoded) to success_url / fail_url /
 * cancel_url / ipn_url. Values are always strings.
 */
export interface SslCommerzCallbackPayload {
  status: 'VALID' | 'VALIDATED' | 'FAILED' | 'CANCELLED' | 'UNATTEMPTED' | 'EXPIRED';
  tran_id: string;
  val_id?: string;
  amount?: string;
  store_amount?: string;
  currency?: string;
  bank_tran_id?: string;
  card_type?: string;
  card_no?: string;
  card_issuer?: string;
  card_brand?: string;
  tran_date?: string;
  error?: string;
  risk_level?: string;
  risk_title?: string;
  value_a?: string;
  value_b?: string;
  value_c?: string;
  value_d?: string;
  /** md5 signature used to prove the payload really came from SSLCommerz. */
  verify_sign?: string;
  /** Comma separated list of the keys that were signed. */
  verify_key?: string;
  [key: string]: string | undefined;
}

/**
 * STEP 3 response — from `/validator/api/validationserverAPI.php`.
 * This is the ONLY source of truth for "was the money actually received?".
 */
export interface SslCommerzValidationResponse {
  status: 'VALID' | 'VALIDATED' | 'INVALID_TRANSACTION' | string;
  tran_date?: string;
  tran_id: string;
  val_id: string;
  amount: string;
  store_amount?: string;
  currency: string;
  bank_tran_id?: string;
  card_type?: string;
  card_no?: string;
  card_issuer?: string;
  card_brand?: string;
  currency_type?: string;
  currency_amount?: string;
  risk_level?: string;
  risk_title?: string;
  value_a?: string;
  value_b?: string;
  value_c?: string;
  value_d?: string;
  APIConnect?: string;
}

/** Response of the "query by tran_id" API (useful for reconciliation). */
export interface SslCommerzTransactionQueryResponse {
  APIConnect: string;
  no_of_trans_found: number;
  element?: SslCommerzValidationResponse[];
}

/** What our API returns to the frontend after a session is created. */
export interface PaymentInitiationResult {
  orderId: string;
  tranId: string;
  amount: number;
  currency: 'BDT';
  /** Redirect the customer's browser to this URL. */
  redirectUrl: string;
  /** Every gateway enabled on the store (lets the frontend build its own buttons). */
  gateways: { name: string; type: string; logo: string; redirectUrl: string }[];
}
