import { z } from "zod";

const optionalString = z
  .string()
  .trim()
  .transform((value) => (value === "" ? undefined : value))
  .optional();

const csv = z
  .string()
  .trim()
  .transform((value) =>
    value
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean),
  );

const booleanFlag = z
  .enum(["true", "false"], { message: 'use "true" ou "false"' })
  .transform((value) => value === "true");

/**
 * Chaves de serviços externos. Em development e test são opcionais (sem elas, a parte que
 * depende do serviço responde indisponível); em produção, a subida falha se alguma faltar.
 */
const EXTERNAL_KEYS = [
  "BRAPI_TOKEN",
  "ANTHROPIC_API_KEY",
  "RESEND_API_KEY",
  "EMAIL_FROM",
  "EXPO_ACCESS_TOKEN",
] as const;

export const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().positive().default(3333),
    LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
    CORS_ORIGINS: csv.pipe(z.array(z.url()).min(1)),

    DATABASE_URL: z.url(),
    // Conexão dos workers (sem RLS). Se ausente, usa a DATABASE_URL em outro pool.
    DATABASE_SERVICE_URL: optionalString.pipe(z.url().optional()),
    // session: conexão direta ou pooler em modo sessão. transaction: pooler em modo transação
    // (porta 6543), que não aceita prepared statements. Vale para as duas URLs acima.
    DATABASE_POOL_MODE: z.enum(["session", "transaction"]).default("session"),

    SUPABASE_URL: z.url(),
    SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
    // jwks (recomendado pelo Supabase): chaves assimétricas em /auth/v1/.well-known/jwks.json.
    // secret: JWT secret legado (HS256), só por compatibilidade.
    SUPABASE_JWT_VERIFICATION: z.enum(["jwks", "secret"]).default("jwks"),
    SUPABASE_JWT_SECRET: optionalString,
    SUPABASE_JWT_ISSUER: optionalString.pipe(z.url().optional()),
    SUPABASE_JWT_AUDIENCE: z.string().default("authenticated"),

    REDIS_URL: z.url(),

    // 32 bytes em base64 (gere com `openssl rand -base64 32`).
    ENCRYPTION_KEY: z.string().refine((value) => Buffer.from(value, "base64").length === 32, {
      message: "ENCRYPTION_KEY precisa ter 32 bytes em base64",
    }),

    BRAPI_TOKEN: optionalString,
    BRAPI_BASE_URL: z.url().default("https://brapi.dev/api"),
    // Plano contratado: define lote de tickers, histórico máximo e recursos pagos (proventos,
    // balanço, cripto). Recurso fora do plano vira null sem chamar a Brapi.
    BRAPI_PLAN: z.enum(["free", "startup", "pro"]).default("free"),
    // Twelve Data (ações e ETFs listados nos EUA). Sem chave, as cotações dos EUA ficam null.
    TWELVE_DATA_API_KEY: optionalString,
    TWELVE_DATA_BASE_URL: z.url().default("https://api.twelvedata.com"),
    // Licença do plano contratado. `dev` (plano gratuito: uso interno, sem exibir a terceiros):
    // só os usuários de TWELVE_DATA_ALLOWED_USER_IDS recebem cotação dos EUA; os demais, null.
    // `commercial` (plano pago com licença de exibição) libera todos.
    TWELVE_DATA_LICENSE: z.enum(["dev", "commercial"]).default("dev"),
    TWELVE_DATA_ALLOWED_USER_IDS: csv.pipe(z.array(z.uuid())).default([]),
    // Cota do plano (gratuito: 8 créditos por minuto e 800 por dia). A API para antes do teto:
    // usa no máximo TWELVE_DATA_BUDGET_RATIO de cada cota.
    TWELVE_DATA_CREDITS_PER_MINUTE: z.coerce.number().int().min(1).default(8),
    TWELVE_DATA_CREDITS_PER_DAY: z.coerce.number().int().min(1).default(800),
    TWELVE_DATA_BUDGET_RATIO: z.coerce.number().gt(0).max(1).default(0.8),
    // Agenda dos jobs recorrentes no worker. Desligada nos testes.
    SCHEDULER_ENABLED: booleanFlag.default(true),
    // Sobe o worker no mesmo processo da API. Só para ambiente de teste com uma máquina só
    // (plano gratuito do Render, sem worker separado); em produção, o worker é outro processo.
    RUN_WORKER_IN_PROCESS: booleanFlag.default(false),
    // false: sobe em produção sem as chaves de serviços externos (ambiente de teste). Cada
    // client sem chave se comporta como em development.
    REQUIRE_EXTERNAL_KEYS: booleanFlag.default(true),
    // true: `POST /v1/me/plan` ativa o plano escolhido sem pagamento. Só no ambiente de teste,
    // enquanto a compra pela loja não existe. Em produção, false.
    ALLOW_PLAN_SELF_SERVICE: booleanFlag.default(false),
    ANTHROPIC_API_KEY: optionalString,
    // Modelo do Lobo Guará, o assistente do chat (consulta os dados com tools).
    AI_ASSISTANT_MODEL: z.string().min(1).default("claude-sonnet-5-5"),
    // Travas de custo (valem mesmo com o plano liberando o recurso). PROVISÓRIO: valores
    // iniciais para o dono do produto revisar.
    AI_ASSISTANT_MAX_TOKENS: z.coerce.number().int().min(256).default(4096),
    // Rodadas de tool use por mensagem do usuário.
    AI_MAX_TOOL_ROUNDS: z.coerce.number().int().min(1).max(32).default(8),
    // Tempo total para responder uma mensagem (todas as chamadas), em ms.
    AI_TIMEOUT_MS: z.coerce.number().int().min(1000).default(60_000),
    // Teto diário por usuário (dia de São Paulo): entrada + escrita de cache + saída.
    AI_DAILY_TOKEN_LIMIT: z.coerce.number().int().min(1).default(300_000),
    // Histórico enviado ao modelo: as últimas mensagens da conversa até esta estimativa.
    AI_HISTORY_MAX_TOKENS: z.coerce.number().int().min(500).default(8_000),
    RESEND_API_KEY: optionalString,
    RESEND_BASE_URL: z.url().default("https://api.resend.com"),
    // Remetente dos e-mails, ex.: "Guará <avisos@guara.com.br>" (domínio verificado no Resend).
    EMAIL_FROM: optionalString,
    EXPO_ACCESS_TOKEN: optionalString,
    EXPO_PUSH_BASE_URL: z.url().default("https://exp.host/--/api/v2/push"),

    // Malvo (Open Finance): nomes provisórios, confirmar na documentação da Malvo.
    MALVO_BASE_URL: optionalString.pipe(z.url().optional()),
    MALVO_CLIENT_ID: optionalString,
    MALVO_CLIENT_SECRET: optionalString,
    MALVO_WEBHOOK_SECRET: optionalString,
  })
  .superRefine((env, ctx) => {
    if (env.SUPABASE_JWT_VERIFICATION === "secret" && !env.SUPABASE_JWT_SECRET) {
      ctx.addIssue({
        code: "custom",
        path: ["SUPABASE_JWT_SECRET"],
        message: "obrigatório quando SUPABASE_JWT_VERIFICATION=secret",
      });
    }
    // 6543 é a porta do pooler em modo transação no Supabase: com prepared statements ligados,
    // as queries falham ("prepared statement does not exist") ou travam.
    for (const key of ["DATABASE_URL", "DATABASE_SERVICE_URL"] as const) {
      const url = env[key];
      if (env.DATABASE_POOL_MODE === "session" && url && new URL(url).port === "6543") {
        ctx.addIssue({
          code: "custom",
          path: ["DATABASE_POOL_MODE"],
          message: `use "transaction": ${key} aponta para a porta 6543 (pooler em modo transação)`,
        });
      }
    }
    if (env.NODE_ENV === "production" && env.REQUIRE_EXTERNAL_KEYS) {
      for (const key of EXTERNAL_KEYS) {
        if (!env[key]) {
          ctx.addIssue({ code: "custom", path: [key], message: "obrigatório em produção" });
        }
      }
      if (env.ALLOW_PLAN_SELF_SERVICE) {
        ctx.addIssue({
          code: "custom",
          path: ["ALLOW_PLAN_SELF_SERVICE"],
          message: "libera plano pago de graça: só no ambiente de teste",
        });
      }
    }
  })
  .transform((env) => ({
    ...env,
    DATABASE_SERVICE_URL: env.DATABASE_SERVICE_URL ?? env.DATABASE_URL,
    SUPABASE_JWT_ISSUER:
      env.SUPABASE_JWT_ISSUER ?? `${env.SUPABASE_URL.replace(/\/$/, "")}/auth/v1`,
  }));

export type Env = z.output<typeof envSchema>;
