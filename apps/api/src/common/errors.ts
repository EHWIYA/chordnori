/** 공통 오류 응답 (명세 7장): {code, message, requestId, fieldErrors?} */
export type ErrorCode =
  | 'BAD_REQUEST'
  | 'VALIDATION_FAILED'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'EMAIL_TAKEN'
  | 'ATTEMPT_CONFLICT'
  | 'REVISION_CONFLICT'
  | 'REVIEW_INCOMPLETE'
  | 'NO_CHANGES'
  | 'RATE_LIMITED'
  | 'INTERNAL';

export interface FieldError {
  path: string;
  message: string;
}

export interface ErrorBody {
  code: ErrorCode;
  message: string;
  requestId: string;
  fieldErrors?: FieldError[];
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    readonly fieldErrors?: FieldError[],
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export const badRequest = (message: string, fieldErrors?: FieldError[]) =>
  new ApiError(400, fieldErrors ? 'VALIDATION_FAILED' : 'BAD_REQUEST', message, fieldErrors);
export const unauthorized = (message = '로그인이 필요합니다') =>
  new ApiError(401, 'UNAUTHORIZED', message);
export const forbidden = (message = '권한이 없습니다') => new ApiError(403, 'FORBIDDEN', message);
export const notFound = (message = '찾을 수 없습니다') => new ApiError(404, 'NOT_FOUND', message);
export const conflict = (code: ErrorCode, message: string) => new ApiError(409, code, message);
