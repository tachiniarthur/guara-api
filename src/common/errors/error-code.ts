/**
 * Códigos de erro estáveis da API. Os fronts dependem destes valores: nunca renomeie um código
 * existente, só adicione novos.
 */
export enum ErrorCode {
  BAD_REQUEST = "BAD_REQUEST",
  UNAUTHORIZED = "UNAUTHORIZED",
  FORBIDDEN = "FORBIDDEN",
  NOT_FOUND = "NOT_FOUND",
  VALIDATION_ERROR = "VALIDATION_ERROR",
  PLAN_LIMIT_REACHED = "PLAN_LIMIT_REACHED",
  CONFLICT = "CONFLICT",
  INTERNAL_ERROR = "INTERNAL_ERROR",
  /** Um serviço externo (ex.: cotações) falhou e não havia cópia em cache para servir. */
  UPSTREAM_UNAVAILABLE = "UPSTREAM_UNAVAILABLE",
  /** O teto diário de uso dos assistentes (tokens) acabou; volta no dia seguinte. */
  AI_USAGE_LIMIT_REACHED = "AI_USAGE_LIMIT_REACHED",
  /** O usuário não tem plano em vigor (todos os planos são pagos). */
  SUBSCRIPTION_REQUIRED = "SUBSCRIPTION_REQUIRED",
  /** Pedidos demais em pouco tempo (rotas públicas, ex.: conferir se o e-mail tem conta). */
  RATE_LIMITED = "RATE_LIMITED",
  /** E-mail, CPF ou senha errados no login (401 sem derrubar a sessão: não há sessão ainda). */
  INVALID_CREDENTIALS = "INVALID_CREDENTIALS",
  /** O CPF já está em outra conta. */
  CPF_ALREADY_REGISTERED = "CPF_ALREADY_REGISTERED",
  /** O banco conectado está em outro CPF (ou num CNPJ): a conexão é desfeita. */
  CPF_MISMATCH = "CPF_MISMATCH",
  /** A conta ainda não tem CPF: ele vem antes de conectar um banco. */
  CPF_REQUIRED = "CPF_REQUIRED",
}

export const ERROR_STATUS: Record<ErrorCode, number> = {
  [ErrorCode.BAD_REQUEST]: 400,
  [ErrorCode.UNAUTHORIZED]: 401,
  [ErrorCode.FORBIDDEN]: 403,
  [ErrorCode.NOT_FOUND]: 404,
  [ErrorCode.VALIDATION_ERROR]: 422,
  [ErrorCode.PLAN_LIMIT_REACHED]: 403,
  [ErrorCode.CONFLICT]: 409,
  [ErrorCode.INTERNAL_ERROR]: 500,
  [ErrorCode.UPSTREAM_UNAVAILABLE]: 503,
  [ErrorCode.AI_USAGE_LIMIT_REACHED]: 429,
  [ErrorCode.SUBSCRIPTION_REQUIRED]: 402,
  [ErrorCode.RATE_LIMITED]: 429,
  [ErrorCode.INVALID_CREDENTIALS]: 401,
  [ErrorCode.CPF_ALREADY_REGISTERED]: 409,
  [ErrorCode.CPF_MISMATCH]: 409,
  [ErrorCode.CPF_REQUIRED]: 409,
};

/** Mensagens padrão em pt-BR, mostradas ao usuário quando a exceção não traz uma própria. */
export const DEFAULT_MESSAGES: Record<ErrorCode, string> = {
  [ErrorCode.BAD_REQUEST]: "Requisição inválida.",
  [ErrorCode.UNAUTHORIZED]: "Sua sessão expirou. Entre novamente.",
  [ErrorCode.FORBIDDEN]: "Você não tem permissão para isso.",
  [ErrorCode.NOT_FOUND]: "Não encontramos o que você procurou.",
  [ErrorCode.VALIDATION_ERROR]: "Alguns dados estão inválidos.",
  [ErrorCode.PLAN_LIMIT_REACHED]: "Esse recurso não está disponível no seu plano.",
  [ErrorCode.CONFLICT]: "Essa operação conflita com outra em andamento.",
  [ErrorCode.INTERNAL_ERROR]: "Algo deu errado do nosso lado. Tente de novo em instantes.",
  [ErrorCode.UPSTREAM_UNAVAILABLE]:
    "Não conseguimos buscar esses dados agora. Tente de novo em alguns minutos.",
  [ErrorCode.AI_USAGE_LIMIT_REACHED]:
    "Você chegou ao limite de uso dos assistentes por hoje. Ele volta amanhã.",
  [ErrorCode.SUBSCRIPTION_REQUIRED]: "Escolha um plano para continuar usando o Guará.",
  [ErrorCode.RATE_LIMITED]: "Muitas tentativas em pouco tempo. Espere um minuto e tente de novo.",
  [ErrorCode.INVALID_CREDENTIALS]: "E-mail, CPF ou senha incorretos.",
  [ErrorCode.CPF_ALREADY_REGISTERED]: "Esse CPF já tem uma conta no Guará.",
  [ErrorCode.CPF_MISMATCH]:
    "Esse banco está em outro CPF. Conecte um banco em que você é o titular, com o CPF da sua conta.",
  [ErrorCode.CPF_REQUIRED]: "Informe seu CPF antes de conectar um banco.",
};
