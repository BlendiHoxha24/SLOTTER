import { HttpException, HttpStatus } from '@nestjs/common';

/** Application error with a stable machine-readable code. */
export class AppError extends HttpException {
  constructor(
    public readonly code: string,
    message: string,
    status: HttpStatus = HttpStatus.BAD_REQUEST,
    public readonly details?: { path: string; message: string }[],
  ) {
    super({ code, message, details }, status);
  }
}

export const notFound = (what = 'Resource') => new AppError('NOT_FOUND', `${what} not found`, HttpStatus.NOT_FOUND);
export const forbidden = (message = 'You do not have access to this resource') => new AppError('FORBIDDEN', message, HttpStatus.FORBIDDEN);
export const conflict = (code: string, message: string) => new AppError(code, message, HttpStatus.CONFLICT);
export const unprocessable = (code: string, message: string) => new AppError(code, message, HttpStatus.UNPROCESSABLE_ENTITY);

/** PostgreSQL exclusion-constraint violation (double booking) surfaced through Prisma's pg adapter. */
export function isExclusionViolation(e: unknown): boolean {
  return hasPgCode(e, '23P01');
}

export function isUniqueViolation(e: unknown): boolean {
  if (typeof e === 'object' && e !== null && (e as { code?: string }).code === 'P2002') return true;
  return hasPgCode(e, '23505');
}

function hasPgCode(e: unknown, code: string): boolean {
  const seen = new Set<unknown>();
  const visit = (v: unknown, depth: number): boolean => {
    if (!v || typeof v !== 'object' || seen.has(v) || depth > 6) return false;
    seen.add(v);
    const o = v as Record<string, unknown>;
    if (o.code === code || o.originalCode === code) return true;
    if (typeof o.message === 'string' && o.message.includes(code)) return true;
    return ['cause', 'meta', 'driverAdapterError', 'original'].some((k) => visit(o[k], depth + 1));
  };
  return visit(e, 0) || (e instanceof Error && /exclusion constraint|conflicting key value/i.test(e.message) && code === '23P01');
}
