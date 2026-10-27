import { InjectQueue } from "@nestjs/bullmq";
import { Injectable } from "@nestjs/common";
import type { Queue } from "bullmq";
import { AppException } from "@/common/errors";
import { Database, type DbExecutor } from "@/infra/database";
import { type ApplyCategoryRuleJobData, QueueName, SpendingJob } from "@/infra/queue";
import { normalizeText } from "@/shared/categories";
import type {
  CategoryRule,
  CategoryRuleListResponse,
  CreateCategoryRuleRequest,
  UpdateCategoryRuleRequest,
} from "@/shared/schemas";
import { CategoriesRepository } from "./categories.repository";
import {
  type CategoryRuleRow,
  CategoryRulesRepository,
  type NewCategoryRule,
} from "./category-rules.repository";

/** Regras por usuário. PROVISÓRIO. */
export const MAX_RULES_PER_USER = 200;

const issue = (path: string, message: string) =>
  AppException.validation(message, [{ path, code: "custom", message }]);

/** Violação do único (mesmo tipo, padrão e conta), mesmo embrulhada pelo driver. */
function isDuplicate(error: unknown): boolean {
  for (let current = error; current; current = (current as { cause?: unknown }).cause) {
    const pg = current as { code?: string; constraint_name?: string };
    if (pg.code === "23505" && pg.constraint_name === "category_rules_user_match_key") return true;
  }
  return false;
}

const duplicate = () => AppException.conflict("Você já tem uma regra igual a essa.");

export function toCategoryRule(row: CategoryRuleRow): CategoryRule {
  return {
    id: row.id,
    categoryId: row.categoryId,
    matchType: row.matchType as CategoryRule["matchType"],
    pattern: row.pattern,
    accountId: row.accountId,
    minAmountCents: row.minAmountCents,
    maxAmountCents: row.maxAmountCents,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Padrão normalizado; com menos de 2 caracteres úteis, 422. */
function normalizedPattern(pattern: string): string {
  const normalized = normalizeText(pattern);
  if (normalized.length < 2) {
    throw issue("pattern", "O texto da regra precisa ter pelo menos 2 letras ou números.");
  }
  return normalized;
}

/**
 * Regras de categorização do usuário ("aplicar aos próximos"). A correção de categoria de um
 * lançamento (E04) também cria regra por aqui. Reaplicar nos lançamentos antigos depende do C1.
 */
@Injectable()
export class CategoryRulesService {
  constructor(
    private readonly database: Database,
    private readonly repository: CategoryRulesRepository,
    private readonly categories: CategoriesRepository,
    @InjectQueue(QueueName.SPENDING) private readonly queue: Queue,
  ) {}

  async list(userId: string): Promise<CategoryRuleListResponse> {
    const rows = await this.database.withUser(userId, (tx) => this.repository.list(tx, userId));
    return { data: rows.map(toCategoryRule) };
  }

  async create(userId: string, body: CreateCategoryRuleRequest): Promise<CategoryRule> {
    const values: NewCategoryRule = {
      categoryId: body.categoryId,
      matchType: body.matchType,
      pattern: normalizedPattern(body.pattern),
      accountId: body.accountId ?? null,
      minAmountCents: body.minAmountCents ?? null,
      maxAmountCents: body.maxAmountCents ?? null,
    };
    try {
      const row = await this.database.withUser(userId, async (tx) => {
        await this.assertCategory(tx, values.categoryId);
        if ((await this.repository.countForUser(tx, userId)) >= MAX_RULES_PER_USER) {
          throw AppException.conflict(
            `Você chegou ao limite de ${MAX_RULES_PER_USER} regras. Apague uma para criar outra.`,
          );
        }
        return this.repository.insert(tx, userId, values);
      });
      return toCategoryRule(row);
    } catch (error) {
      if (isDuplicate(error)) throw duplicate();
      throw error;
    }
  }

  async update(userId: string, id: string, body: UpdateCategoryRuleRequest): Promise<CategoryRule> {
    const patch: Partial<NewCategoryRule> = {};
    if (body.categoryId !== undefined) patch.categoryId = body.categoryId;
    if (body.matchType !== undefined) patch.matchType = body.matchType;
    if (body.pattern !== undefined) patch.pattern = normalizedPattern(body.pattern);
    if (body.accountId !== undefined) patch.accountId = body.accountId;
    if (body.minAmountCents !== undefined) patch.minAmountCents = body.minAmountCents;
    if (body.maxAmountCents !== undefined) patch.maxAmountCents = body.maxAmountCents;
    try {
      const row = await this.database.withUser(userId, async (tx) => {
        const current = await this.repository.find(tx, userId, id);
        if (!current) return null;
        if (patch.categoryId) await this.assertCategory(tx, patch.categoryId);
        const min =
          patch.minAmountCents !== undefined ? patch.minAmountCents : current.minAmountCents;
        const max =
          patch.maxAmountCents !== undefined ? patch.maxAmountCents : current.maxAmountCents;
        if (min != null && max != null && min > max) {
          throw issue("minAmountCents", "O valor mínimo passa do máximo.");
        }
        return this.repository.update(tx, userId, id, patch);
      });
      if (!row) throw AppException.notFound("Não encontramos essa regra.");
      return toCategoryRule(row);
    } catch (error) {
      if (isDuplicate(error)) throw duplicate();
      throw error;
    }
  }

  /**
   * Pede para reaplicar a regra nos lançamentos dos últimos 90 dias (num job). Escolha feita à
   * mão nunca muda.
   */
  async apply(userId: string, id: string): Promise<{ queued: true }> {
    const row = await this.database.withUser(userId, (tx) => this.repository.find(tx, userId, id));
    if (!row) throw AppException.notFound("Não encontramos essa regra.");
    await this.queue.add(SpendingJob.APPLY_CATEGORY_RULE, {
      userId,
      ruleId: id,
    } satisfies ApplyCategoryRuleJobData);
    return { queued: true };
  }

  /**
   * "Aplicar aos próximos" da correção de um lançamento (E04): a regra geral (sem conta nem
   * faixa) do estabelecimento passa a apontar para a categoria; cria se não existir.
   */
  async upsertMerchantRule(
    userId: string,
    merchantName: string,
    categoryId: string,
  ): Promise<CategoryRule> {
    const pattern = normalizedPattern(merchantName);
    const existing = (await this.list(userId)).data.find(
      (rule) =>
        rule.matchType === "merchant" &&
        rule.pattern === pattern &&
        rule.accountId === null &&
        rule.minAmountCents === null &&
        rule.maxAmountCents === null,
    );
    if (existing) return this.update(userId, existing.id, { categoryId });
    return this.create(userId, { categoryId, matchType: "merchant", pattern });
  }

  async remove(userId: string, id: string): Promise<void> {
    const removed = await this.database.withUser(userId, (tx) =>
      this.repository.remove(tx, userId, id),
    );
    if (!removed) throw AppException.notFound("Não encontramos essa regra.");
  }

  private async assertCategory(db: DbExecutor, categoryId: string): Promise<void> {
    const known = await this.categories.ids(db);
    if (!known.has(categoryId)) throw issue("categoryId", "Categoria desconhecida.");
  }
}
