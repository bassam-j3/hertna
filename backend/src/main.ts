import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { ValidationPipe } from '@nestjs/common';
import { AllExceptionsFilter } from './http-exception.filter';
import { applyHttpHardening } from './security/http-hardening';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
  });

  // W13/W14: API vs page security headers, explicit 1mb body limits, trust
  // proxy (prod), and the same-origin web app when WEB_DIST_DIR is set.
  applyHttpHardening(app);

  // Enable CORS dynamically for Vite development and any local network requests
  const defaultOrigins =
    process.env.NODE_ENV !== 'production'
      ? 'http://localhost:5173,http://localhost:5174'
      : '';
  const allowedOrigins = (process.env.CORS_ORIGINS ?? defaultOrigins)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (process.env.NODE_ENV === 'production' && allowedOrigins.length === 0) {
    throw new Error('CORS_ORIGINS must be set in production');
  }

  // Production cookies must be Secure. Refuse to boot rather than silently
  // issuing a session cookie over plaintext HTTP.
  if (
    process.env.NODE_ENV === 'production' &&
    process.env.COOKIE_SECURE !== 'true'
  ) {
    throw new Error('COOKIE_SECURE must be true in production');
  }

  app.enableCors({
    origin: (origin, callback) => {
      // Allow requests with no origin (like mobile apps or curl requests)
      if (!origin) return callback(null, true);

      if (allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
  });

  // Global Exception Filter
  app.useGlobalFilters(new AllExceptionsFilter());

  // Global validation pipe
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
    }),
  );

  // Global API Prefix
  app.setGlobalPrefix('api');

  await app.listen(process.env.PORT ?? 3000, '0.0.0.0');
}
bootstrap();
