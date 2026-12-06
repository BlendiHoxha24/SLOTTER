import { StandardSchemaValidationPipe, VersioningType } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from './app.module.js';
import { AllExceptionsFilter } from './common/http-exception.filter.js';
import { proxySignatureMiddleware } from './common/proxy-signature.js';
import { config } from './config.js';

/** Builds the configured application (shared by main.ts and the integration tests). */
export async function createApp() {
  const c = config();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: c.NODE_ENV === 'test' ? ['error'] : ['log', 'warn', 'error'],
    bodyParser: false,
  });
  if (c.TRUST_PROXY) app.set('trust proxy', c.TRUST_PROXY);
  app.disable('x-powered-by');
  app.use(proxySignatureMiddleware(c.PROXY_SIGNING_SECRET));
  app.useBodyParser('json', { limit: '100kb' });
  app.use(helmet({ contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } }, crossOriginResourcePolicy: { policy: 'same-site' } }));
  app.use(cookieParser());
  app.enableCors({ origin: c.corsOrigins, credentials: true, methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], allowedHeaders: ['content-type', 'x-csrf-token'] });
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableShutdownHooks();
  return app;
}
