import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { Logger, ValidationPipe } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { S3Service } from './file/service/s3.service';
import { ResponseLoggerInterceptor } from '@app/util/interceptor/response-logger.interceptor';
import { ConfigService } from '@nestjs/config';
import cookieParser from 'cookie-parser';
import { EnvTypeEnum } from '@app/util/env/env.enum';
import {
  LOCAL_FRONTEND_ORIGINS,
  parseCorsOrigins,
} from '@app/util/general/function/cors-origins.function';

async function bootstrap() {
  // rawBody: the Paystack webhook checks its signature over the exact bytes.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
  });
  app.set('trust proxy', 'loopback');
  app.use(helmet());
  app.enableShutdownHooks();

  const configService = app.get(ConfigService);

  // CORS_ALLOWED_ORIGINS: comma-separated frontend origins. Outside
  // production it falls back to the three local frontends when unset.
  let allowedOrigins = parseCorsOrigins(
    configService.get<string>('CORS_ALLOWED_ORIGINS'),
  );
  if (!allowedOrigins.length) {
    if (process.env['NODE_ENV'] === EnvTypeEnum.Production) {
      Logger.warn(
        'CORS_ALLOWED_ORIGINS is not set: browsers on other origins are blocked',
      );
    } else {
      allowedOrigins = LOCAL_FRONTEND_ORIGINS;
    }
  }
  app.enableCors({
    origin: allowedOrigins,
    credentials: true,
    exposedHeaders: ['Set-Cookie'],
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Requested-With',
      'Accept',
    ],
  });

  // The same origins may read uploads (PDFs and other documents) straight
  // from the private bucket through signed links. Without bucket CORS,
  // browsers block PDF viewers and downloads. Failure only logs a warning.
  if (allowedOrigins.length) {
    const bucket = configService.getOrThrow<string>('AWS_S3_BUCKET');
    app
      .get(S3Service)
      .allowBrowserReads(bucket, allowedOrigins)
      .then(() => Logger.log(`S3 bucket CORS set for ${bucket}`))
      .catch((error) =>
        Logger.warn(
          `Couldn't set CORS on S3 bucket ${bucket} (browsers may block PDF previews): ${error}`,
        ),
      );
  }

  app.use(cookieParser());
  app.useGlobalPipes(new ValidationPipe({ transform: true }));
  app.useGlobalInterceptors(new ResponseLoggerInterceptor());

  const config = new DocumentBuilder()
    .setTitle('VAAD API')
    .setDescription(
      [
        'The VAAD API documentation.',
        '',
        '**Auth:** routes with a lock need `Authorization: Bearer <accessToken>`. Get a token from POST /auth/users/login, /auth/media-partners/login or /auth/admins/login, then click Authorize. Admin routes also need an admin token, or they return 403.',
        '',
        'Login also sets an accessToken cookie, which works instead of the header. Note: if a request carries any cookie, the server reads only the accessToken cookie and ignores the Authorization header, so an unrelated cookie without accessToken gives 401.',
        '',
        '**Errors** look like `{ "statusCode": 400, "message": "...", "error": "Bad Request" }`. When a body or query fails validation, message is a list of problems.',
        '',
        '**Lists** are paged as `{ count, limit, totalPages, nextPage, currentPage, foundItems }`.',
        '',
        '**Dates** are ISO 8601. Day-based features use Lagos time (Africa/Lagos). Money is in naira.',
        '',
        '**Customer sign-up:** 1) POST /auth/users/sign-up (with an optional referralCode from a friend) emails a verify link (24 hours) to {FRONTEND_USER_BASEURL}/auth/verify-email?data=<base64 {token, email}>. 2) That page sends the token and email to POST /auth/users/generate-tokens, which verifies the email and logs the customer in (the welcome email is sent then). Until then login answers 403; offer POST /auth/users/resend-verification. Outside production the sign-up and resend responses also carry token and link, for testing.',
        '',
        '**Admin accounts:** an admin creates another with POST /auth/admins/create (admin token), which returns a verify link to pass on (no email is sent yet). The new admin opens it; the page sends the token and email to POST /auth/admins/generate-tokens (verifies and logs in). Then POST /auth/admins/login; tokens renew with POST /auth/admins/refresh-tokens.',
        '',
        '**Forgot password (customers, media partners, admins):** POST /auth/{users|media-partners|admins}/forget-password emails a link (30 minutes) to {frontend}/auth/reset-password?data=<base64 {token}>. The reset page sends { token, password } to POST /auth/{users|media-partners|admins}/reset-password with no login; the token alone identifies the account (it is long and random, and only works for the kind of account it was sent to). The link works once; reusing the current password is refused (400) and the link keeps working; on success the account is logged out everywhere. Confirm Password is checked on the page.',
        '',
        '**Media partner sign-up:** 1) POST /auth/media-partners/sign-up emails a verify link. 2) The link page sends its token and email to POST /auth/media-partners/generate-tokens (verifies and logs in). 3) The 3 steps: POST /media-partners/me/files for uploads, then PATCH /media-partners/me/registration/business, /contacts and /locations (each saves on its own, so Skip works). 4) POST /media-partners/me/registration/submit. 5) An admin reviews each document (PATCH /media-partners/admins/{id}/documents/{kind}/review), then Approve & Activate or Decline with PATCH /media-partners/admins/{id}/verification. Approval needs every document approved; only then can their boards be approved. Media Partner IDs are made by hand: an admin creates one and assigns it to the partner (POST /media-partner-ids/admins), and the partner needs one to add boards. A declined partner fixes the rejected documents and submits again.',
        '',
        '**Admin Media Partners:** cards GET /media-partners/admins/stats; table GET /media-partners/admins; CSV GET /media-partners/admins/export; Review Application and Details GET /media-partners/admins/{id}/registration; Associated boards GET /media-partners/admins/{id}/boards; Manage: PATCH /media-partners/admins/{id} (Edit details), PATCH .../suspend, PATCH .../reactivate, DELETE /media-partners/admins/{id}. Reason dropdowns: GET /media-partners/admins/reasons. Suspended partners are logged out and cannot log in until reactivated.',
        '',
        '**Admin Customers:** cards GET /customers/admins/stats; Sign up Rate GET /customers/admins/signups?period=week|month|year; table GET /customers/admins (search, status, date joined); Export CSV GET /customers/admins/export (same filters). Details: GET /customers/admins/{id}, with Booking history .../bookings and Payment history .../payments. Manage: PATCH /customers/admins/{id} (Edit details), PATCH .../deactivate (reasons from GET /customers/admins/reasons), PATCH .../reactivate (Activate Account), DELETE /customers/admins/{id}. Nudge Customer: GET /customers/admins/{id}/nudge for the modal (reasons that fit, suggested one, whether the 24-hour limit allows it), then POST .../nudge with reason and an optional message. Deactivated customers are logged out and cannot log in until activated; deleted customers leave the pages but their bookings and payments stay. Needs Customers access (VIEW to read and export, MANAGE to edit, deactivate, activate, nudge or delete); what an admin does here shows on their Activity Log in Settings.',
        '',
        '**Review board (admin):** boards a media partner adds or edits are Pending. The Review board dialog loads GET /billboards/admins/{id} and sends POST /billboards/admins/{id}/review with decision APPROVE (Approve & publish), REQUEST_CHANGES (Changes Requested; note required) or CANCEL (Declined), and an optional note. The partner is emailed the decision; their next edit of a Changes Requested board makes it Pending again.',
        '',
        '**Booking details (admin):** GET /orders/admins/bookings/{id}. Media Partner ID links use board.mediaPartnerId (the partner account _id). payment holds Payment Status, Payment Method and Transaction ID. Cancel Booking: reasons from GET /orders/admins/bookings/cancellation-reasons, then PATCH /orders/admins/bookings/{id}/cancel with reason and note (needed for CUSTOM); it frees the board but does not refund (use Transactions).',
        '',
        '**Campaign deployment tracker:** deploymentTracker on the booking details. Stages: Production Ongoing, Dispatch to site, Installation Ongoing, Live, Monitoring / Compliance, Expired, each dated when reached. Complete sends POST /orders/admins/bookings/{id}/deployment/complete (going Live needs a campaign image); at Live, Give report opens the Campaign Report. A campaign becomes Expired on its own within the hour after its end date.',
        '',
        '**Watch Board:** a customer watches a board that is not available yet with POST /watch-boards/{billboardId} (DELETE to stop; GET /watch-boards/me for their list, GET /watch-boards/me/{billboardId} for the button). When the board becomes bookable they get one email (checked every 10 minutes). Opening a watched board (GET /billboards/{id}) records a view. Admins: cards GET /watch-boards/admins/stats; table GET /watch-boards/admins (filters from GET /watch-boards/admins/filters); details GET /watch-boards/admins/{customerId} and .../boards; Nudge Customer POST .../nudge; Delete From Watch List DELETE /watch-boards/admins/{customerId}.',
        '',
        '**Board photos:** the S3 bucket is private, so stored links answer 403. Upload with POST /files/uploads/many: save its fileUrls in photos and show its previewUrls. Every board response (lists, details, cart, Watch Board, bookings, and the create and edit responses) returns photos as signed links that work for 1 hour; refetch rather than cache them. Edit forms can send kept photos back as shown: the database keeps the plain links.',
        '',
        '**Website (no login):** blog pages (GET /blogs, /blogs/{id}, /blogs/{id}/comments, POST /blogs/comments), Contact Us (POST /contact-us), newsletter (POST /newsletters/join and /leave), and media plan or consultation requests (POST /requests/media-plans, /requests/consultations). Submissions are saved for the VAAD team; no email is sent. Publishing a blog post (POST /blogs) needs an admin login with Blog post access.',
        '',
        "**Subscribers (admin):** newsletter sign-ups from POST /newsletters/join. Unsubscribing (POST /newsletters/leave) keeps them as Expired; joining again makes them Active with a new subscribedAt. Cards GET /newsletters/admins/stats; table GET /newsletters/admins (search, status=ACTIVE|EXPIRED, range=all|last7days|last30days or from/to for Custom, page, limit); Export CSV GET /newsletters/admins/export with the same filters (All Subscribers sends no search; matching current filters sends the table's); bin icon DELETE /newsletters/admins/{subscriberId}. Needs Subscriptions access (VIEW to read, MANAGE to delete).",
        '',
        '**Settings, roles and permissions:** every admin is a Super Admin (every section) or has a custom role that gives sidebar sections with VIEW (open pages: GET) or MANAGE (also change things). Admins from before roles existed are Super Admins. A team member calling a route outside their role gets 403 "Your role does not give access to <section>", or "Your role can only view <section>" for a change with VIEW; deactivated or deleted admins are refused on their next request. GET /settings/profile returns the signed-in admin\'s permissions: show only those sidebar sections. Roles: GET /settings/roles (with GET /settings/roles/sections for the Add role form), POST, PATCH and DELETE /settings/roles/{id}. Team: cards GET /settings/team-members/stats; table GET /settings/team-members; Invite POST /settings/team-members (emails {FRONTEND_ADMIN_BASEURL}/auth/accept-invite?data=..., valid 7 days; that page calls POST /auth/admins/invitations/details and /invitations/accept); details GET /settings/team-members/{id} and .../activity; Edit PATCH .../{id}; Deactivate PATCH .../{id}/deactivate (reasons from GET /settings/team-members/deactivation-reasons), Activate PATCH .../{id}/activate; Delete DELETE .../{id}. Admin Profile: GET and PATCH /settings/profile, PATCH /settings/profile/password. Nobody changes their own role or deactivates or deletes themselves; only Super Admins manage Super Admins; other team members can only give access their own role has.',
        '',
        "**Prices:** subtotal = each board's pricePerMonth x durationInMonths, added up. serviceFee = the checkout fee set on Settings > Payment & Checkout Fees: a percentage of subtotal (never above the maximum fee, when one is set) or a fixed amount; 0 when the fee is off or the platform absorbs it (serviceFeePaidBy PLATFORM). Until an admin saves that page it is 10% paid by the customer. vat = 7.5% of subtotal. totalAmount = subtotal + serviceFee + vat (e.g. at 10%: 150,000 + 15,000 + 11,250 = 176,250). An order keeps the fee it was placed with.",
        '',
        "**Checkout fee and commission (admin Settings):** Payment & Checkout Fees: GET /settings/checkout-fee, PATCH /settings/checkout-fee (Save changes; the Enable checkout fee toggle sends just { enabled }). Commission Configuration: GET /settings/commission (both cards, with dropdown labels in options), PATCH /settings/commission/booking (Booking Commission > Save changes), PATCH /settings/commission/referral (Referral Commission > Save changes, and its toggle). Each PATCH takes only what changed and returns the page, including the preview on an example booking of ₦100,000. The booking commission is the platform's share of each booking (on the board's normal price x months, or the amount after discounts; for all bookings or only selected media partners). It is worked out when the booking is placed and kept on it, does not change what the customer pays, and shows only on the admin booking details (commission). Needs Settings access (VIEW to read, MANAGE to change).",
        '',
        "**Referrals:** each customer has a referral code (GET /referrals/me, with who signed up with it and the rewards earned). A friend sends it as referralCode on POST /auth/users/sign-up (optional; 400 if it doesn't exist). When referral rewards are on and a referred customer's payment is confirmed (verify or webhook), the referrer earns the reward the Referral Commission card gives: a percentage of the order's bookings or of the platform commission on them, or a fixed amount; on their first paid order only, or on every one. One reward per order.",
        '',
        '**Payments (Paystack):** 1) POST /orders/initiate-payments with paymentType CONFIRMED (or POST /orders/{id}/pay for a Pay Later order) returns paymentLink and paymentReference, and saves a PENDING transaction. 2) Send the customer to paymentLink. 3) Paystack returns them to the callback page with ?reference=...; that page calls GET /payments/verify?reference=... and shows the result. PAID marks the order paid; PENDING means check again in a few seconds. Paystack also confirms payments by webhook, so a payment is recorded even if the customer closes the tab. Admins see payments under Admin Transactions, and can refund them (POST /transactions/admins/{id}/refund; refunds settle by webhook or POST .../refund/check).',
      ].join('\n'),
    )
    .setVersion('1.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, config);
  const documentPath = 'api';
  SwaggerModule.setup(documentPath, app, document, {
    swaggerOptions: { persistAuthorization: true },
  });

  const PORT = configService.getOrThrow('PORT');
  await app.listen(PORT);

  Logger.debug(`http://localhost:${PORT}`);
  Logger.debug(`Documentation => http://localhost:${PORT}/${documentPath}`);
}
bootstrap();
