import {
  type CallHandler,
  type ExecutionContext,
  HttpStatus,
  Injectable,
  type NestInterceptor,
  SetMetadata,
} from "@nestjs/common";
import { HTTP_CODE_METADATA } from "@nestjs/common/constants";
import { Reflector } from "@nestjs/core";
import type { Response } from "express";
import { createHash } from "node:crypto";
import { type Observable, from, of, switchMap, tap, catchError, throwError } from "rxjs";
import type { AuthenticatedRequest } from "@/common/auth";
import { AppException, ErrorCode } from "@/common/errors";
import { CacheService } from "@/infra/cache";

export const IDEMPOTENCY_HEADER = "idempotency-key";
export const IDEMPOTENCY_TTL_SECONDS = 24 * 60 * 60;
/** Quanto tempo a chave fica "em execução" se o processo morrer no meio. */
const PROCESSING_TTL_SECONDS = 5 * 60;
const SKIP_IDEMPOTENCY_KEY = "skipIdempotency";
const KEY_PATTERN = /^[\w.:-]{1,255}$/;

/**
 * A rota ignora a `Idempotency-Key`: para respostas em streaming, que não passam pelo retorno do
 * handler e por isso não têm como ser guardadas nem repetidas.
 */
export const SkipIdempotency = (): MethodDecorator => SetMetadata(SKIP_IDEMPOTENCY_KEY, true);

type Entry =
  | { state: "processing"; bodyHash: string }
  | { state: "completed"; bodyHash: string; statusCode: number; body: unknown };

/**
 * `Idempotency-Key` para POST. Se o header vier, a primeira resposta de sucesso fica guardada
 * no Redis por 24 horas e repetições com a mesma chave recebem a mesma resposta, sem executar
 * o handler de novo.
 *
 * - A chave é escopada por usuário e rota: a mesma chave em outro endpoint é outra operação.
 * - Repetição enquanto a primeira ainda roda: CONFLICT.
 * - Mesma chave com outro body: CONFLICT.
 * - Erros não são guardados: o cliente pode tentar de novo com a mesma chave.
 */
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(
    private readonly cache: CacheService,
    private readonly reflector: Reflector,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== "http") return next.handle();

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const header = request.headers[IDEMPOTENCY_HEADER];
    const isSkipped = this.reflector.get<boolean>(SKIP_IDEMPOTENCY_KEY, context.getHandler());
    if (request.method !== "POST" || header === undefined || isSkipped) return next.handle();

    if (typeof header !== "string" || !KEY_PATTERN.test(header)) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, "Idempotency-Key inválida.", {
        issues: [
          {
            path: "Idempotency-Key",
            code: "invalid_format",
            message: "use 1 a 255 caracteres [A-Za-z0-9_.:-]",
          },
        ],
      });
    }

    const response = context.switchToHttp().getResponse<Response>();
    const route = (request.route as { path?: string } | undefined)?.path ?? request.path;
    const cacheKey = `idempotency:${request.user?.userId ?? "anonymous"}:POST:${route}:${header}`;
    const bodyHash = hashBody(request.body);
    const statusCode =
      this.reflector.get<number>(HTTP_CODE_METADATA, context.getHandler()) ?? HttpStatus.CREATED;

    const processing: Entry = { state: "processing", bodyHash };

    return from(this.cache.setIfAbsent(cacheKey, processing, PROCESSING_TTL_SECONDS)).pipe(
      switchMap((acquired) => {
        if (acquired) {
          return next.handle().pipe(
            switchMap((body: unknown) => {
              const completed: Entry = {
                state: "completed",
                bodyHash,
                statusCode,
                body: body ?? null,
              };
              return from(this.cache.set(cacheKey, completed, IDEMPOTENCY_TTL_SECONDS)).pipe(
                switchMap(() => of(body)),
              );
            }),
            catchError((error: unknown) =>
              from(this.cache.delete(cacheKey)).pipe(switchMap(() => throwError(() => error))),
            ),
          );
        }
        return from(this.cache.get<Entry>(cacheKey)).pipe(
          switchMap((entry) => {
            if (!entry) {
              // Expirou entre o SET NX e o GET: trate como em andamento, o cliente tenta de novo.
              throw inProgress();
            }
            if (entry.bodyHash !== bodyHash) {
              throw AppException.conflict("Essa Idempotency-Key já foi usada com outro conteúdo.", {
                reason: "idempotency_key_reused",
              });
            }
            if (entry.state === "processing") throw inProgress();
            response.setHeader("Idempotent-Replayed", "true");
            return of(entry.body).pipe(tap(() => response.status(entry.statusCode)));
          }),
        );
      }),
    );
  }
}

function inProgress(): AppException {
  return AppException.conflict(
    "Essa operação ainda está em andamento. Tente de novo em instantes.",
    {
      reason: "idempotency_in_progress",
    },
  );
}

/** Hash estável do body (ordem das chaves não importa). */
export function hashBody(body: unknown): string {
  return createHash("sha256")
    .update(stableStringify(body ?? null))
    .digest("hex");
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => item !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, item]) => `${JSON.stringify(key)}:${stableStringify(item)}`);
  return `{${entries.join(",")}}`;
}
