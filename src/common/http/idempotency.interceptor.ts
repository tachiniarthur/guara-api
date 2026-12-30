import {
  type CallHandler,
  type ExecutionContext,
  HttpStatus,
  Injectable,
  Logger,
  type NestInterceptor,
  SetMetadata,
} from "@nestjs/common";
import { HTTP_CODE_METADATA } from "@nestjs/common/constants";
import { Reflector } from "@nestjs/core";
import type { Response } from "express";
import { createHash } from "node:crypto";
import { type Observable, from, lastValueFrom } from "rxjs";
import type { AuthenticatedRequest } from "@/common/auth";
import { AppException } from "@/common/errors";
import { CacheService } from "@/infra/cache";
import { type RateLimit, RateLimiter } from "./rate-limiter";

const IDEMPOTENCY_HEADER = "idempotency-key";
const IDEMPOTENCY_TTL_SECONDS = 24 * 60 * 60;
/** Quanto tempo a chave fica "em execução" se o processo morrer no meio. */
const PROCESSING_TTL_SECONDS = 5 * 60;
const SKIP_IDEMPOTENCY_KEY = "skipIdempotency";
/** Chaves por conta e por dia: cada uma guarda uma resposta no Redis, que também serve as filas. */
export const IDEMPOTENCY_KEYS_PER_DAY: RateLimit = {
  name: "idempotency",
  max: 1_000,
  windowMs: IDEMPOTENCY_TTL_SECONDS * 1000,
};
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
 * - A chave é escopada por usuário e caminho: a mesma chave em outro endereço é outra operação.
 * - Rota pública (sem usuário) ignora a chave: a resposta do login, com tokens, nunca é guardada.
 * - Repetição enquanto a primeira ainda roda: CONFLICT.
 * - Mesma chave com outro body: CONFLICT.
 * - Erros não são guardados: o cliente pode tentar de novo com a mesma chave.
 * - Cada conta tem um teto de pedidos com chave por dia (429), para não encher o Redis.
 */
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  private readonly logger = new Logger(IdempotencyInterceptor.name);

  constructor(
    private readonly cache: CacheService,
    private readonly reflector: Reflector,
    private readonly limiter: RateLimiter,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== "http") return next.handle();

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const header = request.headers[IDEMPOTENCY_HEADER];
    const isSkipped = this.reflector.get<boolean>(SKIP_IDEMPOTENCY_KEY, context.getHandler());
    if (request.method !== "POST" || header === undefined || isSkipped || !request.user) {
      return next.handle();
    }
    if (typeof header !== "string" || !KEY_PATTERN.test(header)) {
      throw AppException.validation("Idempotency-Key inválida.", [
        {
          path: "Idempotency-Key",
          code: "invalid_format",
          message: "use 1 a 255 caracteres [A-Za-z0-9_.:-]",
        },
      ]);
    }

    // O caminho real (não o padrão da rota): a mesma chave em outro item é outra operação.
    const { userId } = request.user;
    const cacheKey = `idempotency:${userId}:POST:${request.path}:${header}`;
    const bodyHash = hashBody(request.body);
    return from(
      this.limiter
        .hit(IDEMPOTENCY_KEYS_PER_DAY, userId)
        .then(() => this.runOnce(cacheKey, bodyHash, context, next)),
    );
  }

  private async runOnce(
    cacheKey: string,
    bodyHash: string,
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<unknown> {
    const processing: Entry = { state: "processing", bodyHash };
    if (await this.cache.setIfAbsent(cacheKey, processing, PROCESSING_TTL_SECONDS)) {
      return this.execute(cacheKey, bodyHash, context, next);
    }
    const entry = await this.cache.get<Entry>(cacheKey);
    // Expirou entre o SET NX e o GET: trate como em andamento, o cliente tenta de novo.
    if (!entry) throw inProgress();
    if (entry.bodyHash !== bodyHash) {
      throw AppException.conflict("Essa Idempotency-Key já foi usada com outro conteúdo.", {
        reason: "idempotency_key_reused",
      });
    }
    if (entry.state === "processing") throw inProgress();
    const response = context.switchToHttp().getResponse<Response>();
    response.setHeader("Idempotent-Replayed", "true");
    response.status(entry.statusCode);
    return entry.body;
  }

  /** Executa a operação e guarda a resposta; se ela falhar, solta a chave para nova tentativa. */
  private async execute(
    cacheKey: string,
    bodyHash: string,
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<unknown> {
    let body: unknown;
    try {
      body = await lastValueFrom(next.handle(), { defaultValue: null });
    } catch (error) {
      await this.cache.delete(cacheKey).catch(this.logCacheFailure);
      throw error;
    }
    const statusCode =
      this.reflector.get<number>(HTTP_CODE_METADATA, context.getHandler()) ?? HttpStatus.CREATED;
    const completed: Entry = { state: "completed", bodyHash, statusCode, body: body ?? null };
    // A operação já aconteceu: sem conseguir guardar, responde assim mesmo. A chave segue "em
    // execução" até vencer e uma repetição recebe CONFLICT em vez de duplicar o lançamento.
    await this.cache.set(cacheKey, completed, IDEMPOTENCY_TTL_SECONDS).catch(this.logCacheFailure);
    return body;
  }

  private readonly logCacheFailure = (error: unknown): void => {
    this.logger.warn({ err: error }, "idempotência sem acesso ao cache");
  };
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
