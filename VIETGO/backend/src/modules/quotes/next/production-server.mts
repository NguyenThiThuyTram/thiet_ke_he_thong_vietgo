import 'reflect-metadata';
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';

if (process.argv[2] !== '--quote-only' || process.env.NODE_ENV === 'production') throw new Error('LOCAL_QUOTE_ONLY_REQUIRED');
process.env.CARRIER_MODE = 'live';
const { AppModule } = await import('../../../app.module.js');
const app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
// Local harness only. Booking cannot reach a controller, even if a demo user clicks confirm.
app.use((req: { method: string; path: string }, res: { status: (n: number) => { json: (v: unknown) => void } }, next: () => void) => {
  if (req.method !== 'GET' && req.method !== 'OPTIONS' && !['/api/v1/auth/register', '/api/v1/auth/login', '/api/v1/quotes'].includes(req.path)) {
    res.status(403).json({ code: 'LOCAL_QUOTE_ONLY_NO_BOOKING' }); return;
  }
  next();
});
app.setGlobalPrefix('api/v1');
app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));
app.enableCors({ origin: 'http://127.0.0.1:5185' });
await app.listen(3025, '127.0.0.1');
console.log('LOCAL_PRODUCTION_QUOTES_ONLY http://127.0.0.1:3025/api/v1; Booking writes denied; real Auth required; TTL 60min');
const shutdown = () => { void app.close().then(() => process.exit(0)); };
process.once('SIGTERM', shutdown); process.once('SIGINT', shutdown); setTimeout(shutdown, 3600000);
