import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { Logger, ValidationPipe } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { ResponseLoggerInterceptor } from '@app/util/interceptor/response-logger.interceptor';
import { ConfigService } from '@nestjs/config';
import cookieParser from 'cookie-parser';

async function bootstrap() {
  // rawBody: the Paystack webhook checks its signature over the exact bytes.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
  });
  app.set('trust proxy', 'loopback');
  app.use(helmet());
  app.enableShutdownHooks();
  app.enableCors({
    origin: [
      'http://localhost:3000', // Local development
      //   'http://localhost:3001', // Alternative dev port
      //   'http://localhost:3002',
      //   'https://vaad-web-new-admin.vercel.app',
      //   'https://vaad-web-new-media-partner.vercel.app',
      //   'https://vaad-web-new-user.vercel.app', // Production
      //   'https://www.vaad.com', // Production with www
      //   'https://admin.vaad.com', // Admin subdomain,
    ],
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
        '**Media partner sign-up:** 1) POST /auth/media-partners/sign-up emails a verify link. 2) The link page sends its token and email to POST /auth/media-partners/generate-tokens (verifies and logs in). 3) The 3 steps: POST /media-partners/me/files for uploads, then PATCH /media-partners/me/registration/business, /contacts and /locations (each saves on its own, so Skip works). 4) POST /media-partners/me/registration/submit. 5) An admin approves or rejects with PATCH /media-partners/admins/{id}/verification; only then can the partner boards be approved.',
        '',
        "**Prices:** subtotal = each board's pricePerMonth x durationInMonths, added up. serviceFee = 10% of subtotal. vat = 7.5% of subtotal. totalAmount = subtotal + serviceFee + vat (e.g. 150,000 + 15,000 + 11,250 = 176,250).",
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

  const configService = app.get(ConfigService);

  const PORT = configService.getOrThrow('PORT');
  await app.listen(PORT);

  Logger.debug(`http://localhost:${PORT}`);
  Logger.debug(`Documentation => http://localhost:${PORT}/${documentPath}`);
}
bootstrap();
