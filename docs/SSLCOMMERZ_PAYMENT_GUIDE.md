# SSLCommerz payment integration (bKash, Nagad, Rocket, cards) — step by step

This guide explains how online payment works in FrameForge-api and how to set it up yourself.
Everything below is already implemented. Use this file to understand **why** each piece exists.

Code map:

| File | What it does |
| --- | --- |
| `libs/orders/src/lib/sslcommerz.service.ts` | Low-level HTTP client for the 3 SSLCommerz APIs and the IPN signature check |
| `libs/orders/src/lib/payment.service.ts` | The checkout flow (initiate → validate → mark paid) |
| `libs/orders/src/lib/payment.controller.ts` | HTTP routes for the frontend and for SSLCommerz callbacks |
| `libs/orders/src/lib/orders.service.ts` | Server-side cart pricing, order creation, idempotent "mark paid", stock |
| `libs/model/src/schema/order.schema.ts` | `PaymentMethod`, `PaymentStatus`, `PaymentGateway` enums + payment fields |
| `libs/shared/src/interface/payment.interface.ts` | Typed SSLCommerz request/response payloads |

---

## 1. How SSLCommerz works (the mental model)

SSLCommerz is a **payment aggregator**. You integrate once and it gives your customer a hosted page
with every method enabled on your store: bKash, Nagad, Rocket, Upay, Visa/Mastercard/Amex,
internet banking, and more. You never handle card numbers or wallet PINs yourself.

```
Customer          Your frontend            Your API (NestJS)                  SSLCommerz
   |  clicks "Pay"      |                         |                                |
   |------------------->| POST /payment/initiate  |                                |
   |                    |------------------------>| 1. price cart, save order      |
   |                    |                         |    (paymentStatus = PENDING)   |
   |                    |                         | 2. POST /gwprocess/v4/api.php  |
   |                    |                         |------------------------------->|
   |                    |                         |<-------- GatewayPageURL -------|
   |                    |<--- { redirectUrl } ----|                                |
   |<-- window.location = redirectUrl ------------|                                |
   |------------------------ pays with bKash / Nagad / card ---------------------->|
   |<------------- browser POSTs to /payment/sslcommerz/success -------------------|
   |                    |                         | 3. GET validationserverAPI.php |
   |                    |                         |------------------------------->|
   |                    |                         |<------ status = VALID ---------|
   |                    |                         | 4. mark order PAID, cut stock  |
   |<-- 303 redirect to FRONTEND_URL/payment/success?orderId=...&tranId=...        |
   |                    |                         |<---- POST /payment/sslcommerz/ipn (server to server)
```

Three rules make it safe:

1. **The server decides the price.** The frontend only sends product ids and quantities.
2. **The success redirect is not proof of payment.** We always call the Validation API with `val_id`.
3. **"Mark as paid" is idempotent.** The success redirect and the IPN can both arrive, in any order.

---

## 2. Create a sandbox store

1. Register at <https://developer.sslcommerz.com/registration/>.
2. SSLCommerz emails you a **Store ID** and a **Store Password** (API password, not your login password).
3. Sandbox merchant panel: <https://sandbox.sslcommerz.com/manage/>. Log in to see test transactions.

## 3. Fill the `.env`

A `.env` file was created from `.env.example`. Fill in at least:

```env
APP_URL=http://localhost:3000
FRONTEND_URL=http://localhost:5173

SSLCOMMERZ_STORE_ID=your_sandbox_store_id
SSLCOMMERZ_STORE_PASSWORD=your_sandbox_store_password
SSLCOMMERZ_IS_LIVE=false
```

- `SSLCOMMERZ_IS_LIVE=false` → `https://sandbox.sslcommerz.com` (fake money)
- `SSLCOMMERZ_IS_LIVE=true` → `https://securepay.sslcommerz.com` (real money, needs a live store)

`APP_URL` builds the callback URLs:

```
{APP_URL}/api/v1/payment/sslcommerz/success
{APP_URL}/api/v1/payment/sslcommerz/fail
{APP_URL}/api/v1/payment/sslcommerz/cancel
{APP_URL}/api/v1/payment/sslcommerz/ipn
```

## 4. Make the IPN reachable in development (optional but recommended)

Success, fail and cancel are **browser redirects**, so `http://localhost:3000` works for them.
The **IPN** is called by SSLCommerz's servers, which cannot reach your localhost. Expose your API:

```powershell
ngrok http 3000
```

Put the https URL ngrok prints into `.env`, then restart the API:

```env
APP_URL=https://xxxx-xx-xx.ngrok-free.app
```

You can also set the same IPN URL in the merchant panel (**My Stores → IPN Settings**).

## 5. Install and run

```powershell
npm install
```

```powershell
npm run dev
```

The dependencies are already in `package.json`. The payment code needs only `axios`; there is no
SSLCommerz SDK, because the API is plain HTTP and calling it directly shows what happens.
If you were adding it to a fresh project, this would be the install command:

```powershell
npm install axios @nestjs/config class-validator class-transformer
```

---

## 6. Step by step through the code

### Step 1 — the frontend starts the checkout

`POST /api/v1/payment/initiate` (needs the user's JWT, as a cookie or a `Bearer` header)

```json
{
  "gateway": "BKASH",
  "customer": { "name": "Rahim Uddin", "phone": "01712345678", "email": "rahim@example.com" },
  "items": [{ "productId": "665f1c2e8a1b2c3d4e5f6789", "quantity": 2 }],
  "shippingAddress": {
    "addressLine1": "House 12, Road 5, Dhanmondi",
    "city": "Dhaka",
    "district": "Dhaka",
    "postalCode": "1205"
  },
  "notes": "Please call before delivery"
}
```

`gateway` is optional. Possible values (from `GET /api/v1/payment/methods`):

| `gateway` | What the customer sees |
| --- | --- |
| `ALL` (default) | The full SSLCommerz page with every method on your store |
| `BKASH` | bKash opens directly |
| `NAGAD` | Nagad opens directly |
| `ROCKET` | Rocket (DBBL mobile banking) opens directly |
| `UPAY` | Upay opens directly |
| `MOBILE_BANKING` | SSLCommerz page showing only mobile wallets |
| `CARD` | SSLCommerz page showing only Visa, Mastercard and Amex |
| `INTERNET_BANKING` | SSLCommerz page showing only internet banking |

What `PaymentService.initiatePayment()` does:

1. **`ordersService.priceCart()`** loads the products from MongoDB, checks availability and stock, and
   calculates subtotal + shipping (Dhaka 60 BDT, outside Dhaka 120 BDT, free from 3000 BDT).
   Any price sent by the client is ignored.
2. Checks that the total is between **10 and 500,000 BDT**, SSLCommerz's limits.
3. Generates a unique **`tran_id`** such as `FF-M3K9X2-A1B2C3D4`. SSLCommerz returns it in every
   callback, so it is how we find the order later.
4. Saves the order with `paymentDetails.status = PENDING`. Stock is **not** reduced yet.
5. Calls the **Session API** (`SslCommerzService.initSession`):

   ```
   POST https://sandbox.sslcommerz.com/gwprocess/v4/api.php
   Content-Type: application/x-www-form-urlencoded

   store_id=...&store_passwd=...&total_amount=1260.00&currency=BDT&tran_id=FF-...
   &success_url=...&fail_url=...&cancel_url=...&ipn_url=...
   &multi_card_name=mobilebank
   &cus_name=...&cus_email=...&cus_phone=...&cus_add1=...&cus_city=...&cus_postcode=...&cus_country=Bangladesh
   &shipping_method=Courier&ship_name=...&ship_add1=...&ship_city=...&ship_postcode=...&ship_country=Bangladesh
   &product_name=...&product_category=Frames&product_profile=physical-goods
   &value_a=<orderId>&value_b=<userId>
   ```

   The body must be form-urlencoded. SSLCommerz does not accept JSON here.

6. SSLCommerz answers with `status: "SUCCESS"`, a `GatewayPageURL`, and a `desc` array. Each
   `desc` entry is one gateway (bKash, Nagad, ...) with its own `redirectGatewayURL`.
7. **`resolveRedirectUrl()`** picks where to send the customer:
   - for `BKASH` / `NAGAD` / `ROCKET` / `UPAY` → that wallet's `redirectGatewayURL`, which skips the list;
   - if that wallet is not enabled on your store → the full `GatewayPageURL` (narrowed to mobile banking);
   - for `ALL` and the groups → `GatewayPageURL`.

Response:

```json
{
  "success": true,
  "message": "Payment session created. Redirect the customer to redirectUrl",
  "data": {
    "orderId": "6660...",
    "tranId": "FF-M3K9X2-A1B2C3D4",
    "amount": 1260,
    "currency": "BDT",
    "redirectUrl": "https://sandbox.sslcommerz.com/gwprocess/v4/gw.php?Q=REDIRECT&SESSIONKEY=...&cardname=bkash",
    "gateways": [{ "name": "BKash", "type": "mobilebanking", "logo": "...", "redirectUrl": "..." }]
  }
}
```

### Step 2 — the frontend redirects

```js
const res = await fetch(`${API}/api/v1/payment/initiate`, {
  method: 'POST',
  credentials: 'include',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(checkout),
});
const { data } = await res.json();
window.location.href = data.redirectUrl;
```

`data.gateways` lets you draw your own bKash/Nagad/card buttons. Each one links to its `redirectUrl`.

### Step 3 — SSLCommerz sends the customer back (success / fail / cancel)

SSLCommerz makes the customer's **browser POST a form** to one of:

| Route | When | What we do |
| --- | --- | --- |
| `POST /payment/sslcommerz/success` | Payment completed | Validate, mark PAID, redirect to `FRONTEND_URL/payment/success?orderId=..&tranId=..` |
| `POST /payment/sslcommerz/fail` | Payment failed | PENDING → FAILED, redirect to `FRONTEND_URL/payment/fail?tranId=..` |
| `POST /payment/sslcommerz/cancel` | Customer pressed cancel | PENDING → CANCELLED, redirect to `FRONTEND_URL/payment/cancel?tranId=..` |

These routes are `@Public()`. The request comes from SSLCommerz's site, so your auth cookies are
**not** sent (SameSite), and a JWT check would always fail. We identify the order by `tran_id`.

Inside `PaymentService.confirmPayment()`:

1. Find the order by `tran_id`. If it is already PAID, stop here (idempotent).
2. Call the **Validation API** with the `val_id` from the form:

   ```
   GET https://sandbox.sslcommerz.com/validator/api/validationserverAPI.php
       ?val_id=...&store_id=...&store_passwd=...&v=1&format=json
   ```

3. `assertValidationMatchesOrder()` rejects the payment unless:
   - `status` is `VALID` or `VALIDATED`,
   - `tran_id` equals the order's `tran_id`,
   - the currency is `BDT`,
   - the amount equals the order total (±0.01).
4. `ordersService.markOrderPaid()` does an **atomic** `findOneAndUpdate` that only matches orders not
   yet PAID. It stores `val_id`, `bank_tran_id`, `card_type` (for example `BKASH-BKash`) and `paidAt`,
   then reduces stock once (guarded by the `stockDeducted` flag).
5. If SSLCommerz returns `risk_level = 1`, the payment is stored as PAID but the order stays
   `PENDING` with a note, so an admin checks it before shipping.

The browser is sent on with **HTTP 303**, so it switches from POST to GET on your frontend page.

### Step 4 — IPN (Instant Payment Notification)

`POST /payment/sslcommerz/ipn` is called by SSLCommerz's server. It matters when the customer paid
but closed the tab before the redirect.

1. **Signature check**, `SslCommerzService.verifySignature()`:
   - take every field named in `verify_key`,
   - add `store_passwd = md5(STORE_PASSWORD)`,
   - sort keys alphabetically and join as `key=value&key=value`,
   - `md5(...)` must equal `verify_sign`.
2. If the status is `VALID`, run the same `confirmPayment()` as step 3. The Validation API is still called.
3. If it is `FAILED` or `CANCELLED`, mark the pending payment accordingly.

### Step 5 — status checks from the frontend

- `GET /api/v1/payment/status/:tranId` → reads the result from our database. Call it on your
  `/payment/success` page.
- `POST /api/v1/payment/status/:tranId/sync` → asks SSLCommerz directly through the **Transaction
  Query API** (`merchantTransIDvalidationAPI.php`) and updates the order. Use it if neither the
  redirect nor the IPN arrived.

### Cash on Delivery

`POST /api/v1/orders/cod` takes the same body without `gateway`. The order is created as
PROCESSING and stock is reduced immediately. When an admin marks it DELIVERED, it becomes PAID.

---

## 7. Test it in the sandbox

1. Log in with Google to get the JWT cookie (`POST /api/v1/auth/google/login`).
2. Create a product as an admin (`POST /api/v1/inventory`, multipart with `images`). To make a user
   an admin, set `role: "ADMIN"` on the user document in MongoDB.
3. Call `POST /api/v1/payment/initiate` and open `redirectUrl` in the browser.
4. Use the test credentials shown on the sandbox payment page. At the time of writing they are:
   - **Card:** VISA `4111111111111111`, any future expiry (e.g. `12/30`), CVV `111`
   - **Mobile banking (bKash/Nagad/...):** any number, OTP `111111` or `123456`
5. You land on `FRONTEND_URL/payment/success?...`. Check the order:
   `GET /api/v1/payment/status/<tranId>` → `"paymentStatus": "PAID"`.
6. The transaction also appears in the sandbox merchant panel.

Try the failure paths too: press **Cancel** on the SSLCommerz page, or use a wrong OTP, and check
that the order becomes `CANCELLED` / `FAILED`.

## 8. Going live checklist

- [ ] Get a live store from SSLCommerz (trade licence, bank details, and so on). Live credentials are
      different from sandbox ones.
- [ ] Ask SSLCommerz to enable bKash and Nagad on the live store. Unless a wallet is enabled, the
      code falls back to the full payment page.
- [ ] `SSLCOMMERZ_IS_LIVE=true`, live `SSLCOMMERZ_STORE_ID` / `SSLCOMMERZ_STORE_PASSWORD`.
- [ ] `APP_URL` = your public **https** API URL; register the IPN URL in the merchant panel.
- [ ] `NODE_ENV=production`, so cookies become `secure` + `SameSite=None` (HTTPS required).
- [ ] Refunds: cancelling a PAID online order adds a "refund required" note. Issue the refund from
      the SSLCommerz merchant panel.

## 9. Troubleshooting

| Symptom | Cause |
| --- | --- |
| `Payment gateway rejected the request: Store Credential Error Or Store is De-active` | Wrong store id/password, or sandbox credentials with `SSLCOMMERZ_IS_LIVE=true` |
| `Online payment amount must be between 10 and 500000 BDT` | SSLCommerz limits |
| Redirected to `/payment/fail?reason=validation_failed` | Validation API said INVALID, or the amount/currency/tran_id did not match (see API logs) |
| Payment is PAID in the merchant panel but PENDING here | Callback never reached you. Call `POST /payment/status/:tranId/sync`, or fix the IPN URL |
| bKash/Nagad button shows the full list instead | That wallet is not enabled on your store; ask SSLCommerz to activate it |
| CORS error on `/payment/initiate` | Add your frontend origin to `ALLOWED_ORIGINS` |
