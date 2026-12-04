import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ValidationPipe } from '@nestjs/common';
import helmet from '@fastify/helmet';
import { AppModule } from './app.module';

function isPrivateWebOrigin(origin: string): boolean {
  try {
    const url = new URL(origin);
    if (!['http:', 'https:'].includes(url.protocol) || url.port !== '3001') return false;
    const host = url.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host.endsWith('.local')) return true;
    const parts = host.split('.').map(Number);
    if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
    return parts[0] === 10
      || (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31)
      || (parts[0] === 192 && parts[1] === 168)
      || (parts[0] === 169 && parts[1] === 254);
  } catch {
    return false;
  }
}

async function bootstrap() {
  const trustProxy = process.env.TRUST_PROXY === 'true' ? ['127.0.0.1', '::1', '::ffff:127.0.0.1'] : false;
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, new FastifyAdapter({ logger: process.env.NODE_ENV !== 'production', trustProxy }));
  app.setGlobalPrefix('api');
  app.enableShutdownHooks();
  // The dashboard runs on port 3001 during local development while the API
  // runs on port 3002. Allow that origin by default so browser requests work
  // without extra setup, while keeping production origins explicitly scoped.
  const corsOrigins = process.env.CORS_ORIGIN
    ?.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean) ?? ['http://localhost:3001', 'http://127.0.0.1:3001'];
  app.enableCors({
    origin: (origin, callback) => {
      const allowed = !origin
        || corsOrigins.includes(origin)
        || (process.env.NODE_ENV !== 'production' && isPrivateWebOrigin(origin));
      callback(null, allowed);
    },
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });
  await app.register(helmet, { contentSecurityPolicy: false });
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: false, forbidUnknownValues: true }));
  const config = new DocumentBuilder().setTitle('Smart Attendance & Payroll API').setDescription('Attendance, employee, leave, overtime and payroll management API.').setVersion('1.0.0').addBearerAuth().build();
  SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, config));
  const port = Number(process.env.PORT ?? 3002);
  await app.listen(port, process.env.HOST ?? '0.0.0.0');
}
void bootstrap();
