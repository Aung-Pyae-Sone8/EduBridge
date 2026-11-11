import { randomUUID } from 'node:crypto';
import { STATUS_CODES } from 'node:http';
import {
  Catch,
  HttpException,
  Injectable,
  Logger,
  ServiceUnavailableException,
  SetMetadata,
  type ArgumentsHost,
  type CallHandler,
  type ExceptionFilter,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { map } from 'rxjs';

const RAW_RESPONSE = Symbol('RAW_RESPONSE');
export const RawResponse = () => SetMetadata(RAW_RESPONSE, true);

export class LegacyHealthException extends ServiceUnavailableException {}

export function requestLogging(logger?: Logger) {
  return (request: Request, response: Response, next: () => void) => {
    const requestId = randomUUID();
    const start = performance.now();
    response.setHeader('X-Request-Id', requestId);
    if (logger) {
      response.once('finish', () => {
        logger.log({
          event: 'http.request',
          requestId,
          method: request.method,
          route: request.route?.path,
          statusCode: response.statusCode,
          durationMs: Math.round(performance.now() - start),
        });
      });
    }
    next();
  };
}

@Injectable()
export class ResponseInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler) {
    const raw = this.reflector.getAllAndOverride<boolean>(RAW_RESPONSE, [
      context.getHandler(),
      context.getClass(),
    ]);
    return raw
      ? next.handle()
      : next.handle().pipe(map((data: unknown) => ({ data: data ?? null })));
  }
}

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  constructor(private readonly logger?: Logger) {}

  catch(exception: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const response = http.getResponse<Response>();
    const requestId = response.getHeader('X-Request-Id');
    const status =
      exception instanceof HttpException ? exception.getStatus() : 500;
    const payload =
      exception instanceof HttpException ? exception.getResponse() : undefined;

    if (status >= 500) {
      this.logger?.error({
        event: 'http.error',
        requestId,
        statusCode: status,
        exception: exception instanceof Error ? exception.name : 'UnknownError',
      });
    }
    if (response.headersSent) {
      response.end();
      return;
    }
    if (exception instanceof LegacyHealthException) {
      response.status(status).json(payload);
      return;
    }

    const body =
      typeof payload === 'object' && payload !== null
        ? (payload as Record<string, unknown>)
        : undefined;
    const defaultMessage = STATUS_CODES[status] ?? 'Request failed';
    const message =
      status >= 500
        ? defaultMessage
        : (body?.message ??
          (typeof payload === 'string' ? payload : defaultMessage));
    response.status(status).json({
      error: {
        statusCode: status,
        code:
          status === 400 && Array.isArray(message)
            ? 'VALIDATION_FAILED'
            : (STATUS_CODES[status] ?? 'Error')
                .toUpperCase()
                .replace(/[^A-Z0-9]+/g, '_'),
        message: Array.isArray(message) ? 'Request validation failed' : message,
        ...(Array.isArray(message) ? { details: message } : {}),
        ...(status === 503 && body?.dependencies
          ? { details: body.dependencies }
          : {}),
      },
      requestId,
    });
  }
}
