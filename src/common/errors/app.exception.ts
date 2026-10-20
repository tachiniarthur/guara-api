import { HttpException } from "@nestjs/common";
import { DEFAULT_MESSAGES, ERROR_STATUS, ErrorCode } from "./error-code";

export interface ErrorBody {
  error: { code: ErrorCode; message: string; details: unknown };
}

/** Exceção de domínio. Lance esta (ou as fábricas abaixo) em vez das exceções HTTP do Nest. */
export class AppException extends HttpException {
  constructor(
    public readonly code: ErrorCode,
    message: string = DEFAULT_MESSAGES[code],
    public readonly details: unknown = null,
  ) {
    super(message, ERROR_STATUS[code]);
  }

  static notFound(message?: string): AppException {
    return new AppException(ErrorCode.NOT_FOUND, message);
  }

  static conflict(message?: string, details?: unknown): AppException {
    return new AppException(ErrorCode.CONFLICT, message, details);
  }

  static forbidden(message?: string): AppException {
    return new AppException(ErrorCode.FORBIDDEN, message);
  }

  static unauthorized(message?: string): AppException {
    return new AppException(ErrorCode.UNAUTHORIZED, message);
  }

  static planLimitReached(feature: string): AppException {
    return new AppException(ErrorCode.PLAN_LIMIT_REACHED, undefined, { feature });
  }
}
