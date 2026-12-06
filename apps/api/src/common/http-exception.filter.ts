import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Response } from 'express';
import { isExclusionViolation } from './errors.js';

const STATUS_CODES: Record<number, string> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  422: 'UNPROCESSABLE',
  429: 'RATE_LIMITED',
};

/** Single error shape: { error: { code, message, details? } }. Internal errors never leak details. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Errors');

  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    if (res.headersSent) return;

    if (isExclusionViolation(exception)) {
      res.status(409).json({ error: { code: 'SLOT_UNAVAILABLE', message: 'That time was just taken. Please pick another time.' } });
      return;
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse() as string | Record<string, unknown>;
      let code = STATUS_CODES[status] ?? 'ERROR';
      let message = typeof body === 'string' ? body : typeof body.message === 'string' ? body.message : exception.message;
      let details: { path: string; message: string }[] | undefined;
      if (typeof body === 'object') {
        if (typeof body.code === 'string') code = body.code;
        if (Array.isArray(body.details)) details = body.details as typeof details;
        // Standard Schema validation errors arrive as an array of issue messages / objects.
        const issues = (body.issues ?? (Array.isArray(body.message) ? body.message : undefined)) as unknown[] | undefined;
        if (issues) {
          code = 'VALIDATION_FAILED';
          details = issues.map((i) =>
            typeof i === 'string'
              ? (() => {
                  const m = /^([\w.[\]]+): (.+)$/s.exec(i);
                  return m ? { path: m[1], message: m[2] } : { path: '', message: i };
                })()
              : {
                  path: ((i as { path?: (string | number | { key: string | number })[] }).path ?? [])
                    .map((p) => (typeof p === 'object' ? String(p.key) : String(p)))
                    .join('.'),
                  message: String((i as { message?: string }).message ?? 'Invalid value'),
                },
          );
          message = details.length === 1 && details[0].path ? `${details[0].path}: ${details[0].message}` : 'Some fields are invalid';
        }
      }
      if (status === HttpStatus.TOO_MANY_REQUESTS) message = 'Too many requests. Please wait a moment and try again.';
      res.status(status).json({ error: { code, message, ...(details ? { details } : {}) } });
      return;
    }

    // Body parser errors (malformed JSON, too large) carry a status.
    const maybe = exception as { status?: number; type?: string };
    if (typeof maybe?.status === 'number' && maybe.status >= 400 && maybe.status < 500) {
      res.status(maybe.status).json({ error: { code: STATUS_CODES[maybe.status] ?? 'BAD_REQUEST', message: 'The request could not be read' } });
      return;
    }

    this.logger.error(exception instanceof Error ? exception.stack ?? exception.message : String(exception));
    res.status(500).json({ error: { code: 'INTERNAL', message: 'Something went wrong on our side. Please try again.' } });
  }
}
