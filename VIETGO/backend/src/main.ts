import 'reflect-metadata';
import { existsSync, readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';
import type { ValidationError } from 'class-validator';
import type { NextFunction, Request, Response } from 'express';
import { parse as parseYaml } from 'yaml';
import { AppModule } from './app.module.js';
import { ApiException, type ErrorDetail } from './common/filters/api-exception.filter.js';
import { EnvService } from './config/env.service.js';

function validationDetails(errors: ValidationError[], parent = ''): ErrorDetail[] {
  return errors.flatMap((error) => {
    const field = parent ? `${parent}.${error.property}` : error.property;
    const own = Object.values(error.constraints ?? {}).map((reason) => ({ field, reason }));
    return [...own, ...validationDetails(error.children ?? [], field)];
  });
}

function contractPath(): string {
  const relative = 'docs/D08-architecture-api/openapi.yaml';
  const candidates = [resolve(process.cwd(), '..', relative), resolve(process.cwd(), relative)];
  const found = candidates.find(existsSync);
  if (!found) throw new Error(`Cannot find ${relative}`);
  return found;
}

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  const env = app.get(EnvService);
  const logger = new Logger('Http');

  app.use((request: Request & { requestId?: string }, response: Response, next: NextFunction) => {
    const inbound = request.header('x-request-id');
    const requestId = inbound && /^[A-Za-z0-9._-]{1,100}$/.test(inbound) ? inbound : randomUUID();
    request.requestId = requestId;
    response.setHeader('x-request-id', requestId);
    const startedAt = Date.now();
    response.on('finish', () => {
      logger.log(`${request.method} ${request.path} ${response.statusCode} ${Date.now() - startedAt}ms requestId=${requestId}`);
    });
    next();
  });

  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
    exceptionFactory: (errors) => new ApiException(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ', validationDetails(errors)),
  }));
  app.enableCors({ origin: env.corsOrigins, credentials: false });
  app.enableShutdownHooks();

  if (process.env.NODE_ENV !== 'production') {
    const contract = parseYaml(readFileSync(contractPath(), 'utf8')) as OpenAPIObject;
    if (contract.info?.version !== '1.0.0') throw new Error('Expected API Contract v1.0.0');
    SwaggerModule.setup('api-docs', app, contract);
  }

  await app.listen(env.port, '127.0.0.1');
  logger.log(`VietGo backend listening on http://127.0.0.1:${env.port}/api/v1`);
}

void bootstrap();
