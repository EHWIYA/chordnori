import { Catch, HttpException, Logger } from '@nestjs/common';
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import { InvalidAnswerError } from '@chordnori/quiz-engine';
import { ApiError } from './errors.js';
import type { ErrorBody, ErrorCode } from './errors.js';
import type { HttpRequest, HttpResponse } from './http.js';

const STATUS_CODE: Record<number, ErrorCode> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  413: 'BAD_REQUEST',
  429: 'RATE_LIMITED',
};

/** 모든 오류를 공통 형식으로 바꾼다. 500은 내용을 숨기고 requestId만 남긴다. */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger('Error');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<HttpRequest>();
    const res = ctx.getResponse<HttpResponse>();
    const requestId = req.requestId ?? 'unknown';
    const { status, body } = toBody(exception, requestId);
    if (status >= 500) {
      // 요청 본문·헤더(토큰·비밀번호)는 남기지 않는다
      const err =
        exception instanceof Error ? `${exception.name}: ${exception.message}` : 'unknown';
      this.logger.error(`${requestId} ${req.method} ${req.url.split('?')[0]} ${err}`);
    }
    res.status(status).json(body);
  }
}

export function toBody(exception: unknown, requestId: string): { status: number; body: ErrorBody } {
  if (exception instanceof ApiError) {
    return {
      status: exception.status,
      body: {
        code: exception.code,
        message: exception.message,
        requestId,
        ...(exception.fieldErrors ? { fieldErrors: exception.fieldErrors } : {}),
      },
    };
  }
  if (exception instanceof InvalidAnswerError) {
    return { status: 400, body: { code: 'BAD_REQUEST', message: exception.message, requestId } };
  }
  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    // body-parser의 잘못된 JSON 등은 Nest가 400 HttpException으로 넘긴다
    const message =
      status === 400
        ? '요청 형식이 올바르지 않습니다'
        : status === 404
          ? '찾을 수 없습니다'
          : exception.message;
    return { status, body: { code: STATUS_CODE[status] ?? 'INTERNAL', message, requestId } };
  }
  const status = (exception as { status?: number; type?: string })?.status;
  if (status === 400 || status === 413) {
    // express body-parser 오류 (잘못된 JSON, 너무 큰 본문)
    return {
      status,
      body: { code: 'BAD_REQUEST', message: '요청 형식이 올바르지 않습니다', requestId },
    };
  }
  return {
    status: 500,
    body: { code: 'INTERNAL', message: '서버 오류가 발생했습니다', requestId },
  };
}
