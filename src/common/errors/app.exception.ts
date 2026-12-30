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

  /** VALIDATION_ERROR de regra de negócio, no mesmo formato de `details.issues` do zod. */
  static validation(
    message: string,
    issues: { path: string; code: string; message: string }[],
  ): AppException {
    return new AppException(ErrorCode.VALIDATION_ERROR, message, { issues });
  }

  /** VALIDATION_ERROR de um campo só: a mesma mensagem no topo e no campo. */
  static invalidField(path: string, message: string): AppException {
    return AppException.validation(message, [{ path, code: "custom", message }]);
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

  static upstreamUnavailable(message?: string): AppException {
    return new AppException(ErrorCode.UPSTREAM_UNAVAILABLE, message);
  }

  /** `limit`: o limite do plano, quando o recurso tem um número (ex.: 2 tetos). */
  static planLimitReached(feature: string, limit?: number | null): AppException {
    return new AppException(
      ErrorCode.PLAN_LIMIT_REACHED,
      undefined,
      limit === undefined ? { feature } : { feature, limit },
    );
  }

  static subscriptionRequired(): AppException {
    return new AppException(ErrorCode.SUBSCRIPTION_REQUIRED);
  }

  static rateLimited(): AppException {
    return new AppException(ErrorCode.RATE_LIMITED);
  }

  static invalidCredentials(): AppException {
    return new AppException(ErrorCode.INVALID_CREDENTIALS);
  }

  static cpfAlreadyRegistered(): AppException {
    return new AppException(ErrorCode.CPF_ALREADY_REGISTERED);
  }

  static cpfMismatch(): AppException {
    return new AppException(ErrorCode.CPF_MISMATCH);
  }

  static cpfRequired(): AppException {
    return new AppException(ErrorCode.CPF_REQUIRED);
  }
}
