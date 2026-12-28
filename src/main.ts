import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { Logger, ValidationPipe } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { DocsAppEnum } from './docs/docs-app.enum';
import {
  allDocument,
  APP_PAGES,
  appDocument,
  unplacedTags,
} from './docs/swagger-apps';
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
    .setVersion('1.0')
    .addBearerAuth()
    .build();

  // One page per app (admin, customer web app, media partner), and /api
  // with every route and a top-bar picker to switch between them.
  const document = SwaggerModule.createDocument(app, config);
  const unplaced = unplacedTags(document);
  if (unplaced.length) {
    Logger.warn(
      `Swagger: add these tags to TAG_ROUTES (src/docs/swagger-apps.ts): ${unplaced.join(', ')}`,
    );
  }
  const swaggerUi = { persistAuthorization: true, docExpansion: 'none' };
  for (const docsApp of Object.values(DocsAppEnum)) {
    SwaggerModule.setup(
      APP_PAGES[docsApp].path,
      app,
      appDocument(document, docsApp),
      {
        customSiteTitle: APP_PAGES[docsApp].title,
        swaggerOptions: swaggerUi,
      },
    );
  }
  const documentPath = 'api';
  SwaggerModule.setup(documentPath, app, allDocument(document), {
    customSiteTitle: 'VAAD API',
    explorer: true,
    swaggerOptions: {
      ...swaggerUi,
      urls: [
        ...Object.values(APP_PAGES).map((page) => ({
          url: `/${page.path}-json`,
          name: page.title,
        })),
        { url: `/${documentPath}-json`, name: 'VAAD API: all routes' },
      ],
      // Open on everything; the picker switches to one app.
      'urls.primaryName': 'VAAD API: all routes',
    },
  });

  const PORT = configService.getOrThrow('PORT');
  await app.listen(PORT);

  Logger.debug(`http://localhost:${PORT}`);
  Logger.debug(`Documentation => http://localhost:${PORT}/${documentPath}`);
  for (const page of Object.values(APP_PAGES)) {
    Logger.debug(`${page.label} docs => http://localhost:${PORT}/${page.path}`);
  }
}
bootstrap();
