import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';
import { ZodError } from 'zod';
import type { ErrorResponse } from '@portfolio/shared';

/**
 * Throw this from services/routes for any *expected* failure.
 * The error handler below turns it into `{ error: { code, message } }`.
 */
export class AppError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly statusCode: number = 400,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

function send(reply: FastifyReply, statusCode: number, code: string, message: string) {
  const body: ErrorResponse = { error: { code, message } };
  return reply.status(statusCode).send(body);
}

/** Fallback code when a Fastify/plugin error has a status but no machine-readable code of ours. */
function codeForStatus(statusCode: number): string {
  switch (statusCode) {
    case 400:
      return 'BAD_REQUEST';
    case 401:
      return 'UNAUTHORIZED';
    case 403:
      return 'FORBIDDEN';
    case 404:
      return 'NOT_FOUND';
    case 413:
      return 'PAYLOAD_TOO_LARGE';
    case 415:
      return 'UNSUPPORTED_MEDIA_TYPE';
    case 429:
      return 'RATE_LIMITED';
    default:
      return 'ERROR';
  }
}

export function errorHandler(error: FastifyError, request: FastifyRequest, reply: FastifyReply) {
  if (error instanceof AppError) {
    return send(reply, error.statusCode, error.code, error.message);
  }

  // Services/routes call `schema.parse(...)`; a failed parse lands here.
  if (error instanceof ZodError) {
    const message = error.issues
      .map((issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`)
      .join('; ');
    return send(reply, 400, 'VALIDATION_ERROR', message);
  }

  // Errors raised by Fastify itself or its plugins (invalid JSON, body too large, ...) carry a
  // 4xx statusCode and a message that is safe to show.
  const status = error.statusCode;
  if (status && status >= 400 && status < 500) {
    return send(reply, status, codeForStatus(status), error.message);
  }

  // Anything else is a bug: log the details, but never leak them to the client.
  request.log.error({ err: error }, 'Unhandled error');
  return send(reply, 500, 'INTERNAL_ERROR', 'Something went wrong on our side.');
}

export function notFoundHandler(request: FastifyRequest, reply: FastifyReply) {
  return send(reply, 404, 'NOT_FOUND', `Route ${request.method} ${request.url} not found.`);
}
