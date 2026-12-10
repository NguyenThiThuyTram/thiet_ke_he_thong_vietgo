import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';

export interface ErrorDetail {
  field: string;
  reason: string;
}

export class ApiException extends HttpException {
  constructor(status: number, code: string, message: string, details: ErrorDetail[] = []) {
    super({ code, message, details }, status);
  }
}

const statusCodes: Record<number, string> = {
  400: 'VALIDATION_ERROR',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  422: 'BUSINESS_RULE_VIOLATION',
  502: 'CARRIER_ERROR',
  503: 'SERVICE_UNAVAILABLE',
  504: 'CARRIER_TIMEOUT',
};

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const request = context.getRequest<Request & { requestId?: string }>();
    const response = context.getResponse<Response>();
    const status = exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    const body = exception instanceof HttpException ? exception.getResponse() : null;
    const record = typeof body === 'object' && body !== null ? body as Record<string, unknown> : {};
    const code = typeof record.code === 'string' ? record.code : statusCodes[status] ?? 'INTERNAL_ERROR';
    const message = status >= 500
      ? 'Yêu cầu không thể hoàn tất'
      : typeof record.message === 'string' ? record.message : 'Yêu cầu không thể hoàn tất';
    const details = Array.isArray(record.details) ? record.details as ErrorDetail[] : [];
    const requestId = request.requestId ?? randomUUID();

    if (status >= 500) {
      this.logger.error(`${request.method} ${request.path} ${status} requestId=${requestId}`);
    }
    response.setHeader('x-request-id', requestId);
    response.status(status).json({ error: { code, message, details, requestId } });
  }
}
