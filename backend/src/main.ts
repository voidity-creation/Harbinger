import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Every route starts with /api, e.g. /api/trader/movements
  app.setGlobalPrefix('api');

  // Allow the frontend (different port / domain) to call this API from the browser
  const origins = (process.env.FRONTEND_URL ?? 'http://localhost:5173')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  app.enableCors({ origin: origins, credentials: false });

  // Reject request bodies that don't match the DTO classes (wrong types, missing fields, extra fields)
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));

  // Interactive API test page at http://localhost:3000/api/docs
  const config = new DocumentBuilder()
    .setTitle('BazaarPulse API')
    .setDescription('Stock ledger, regulator dashboard and public endpoints. Team Harbinger, Aethermind 2026.')
    .setVersion('0.1')
    .addBearerAuth()
    .build();
  SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, config));

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  console.log(`BazaarPulse API running on http://localhost:${port}/api  (docs: /api/docs)`);
}
bootstrap();
