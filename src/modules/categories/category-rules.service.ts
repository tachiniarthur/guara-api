import { InjectQueue } from "@nestjs/bullmq";
import { Injectable } from "@nestjs/common";
import type { Queue } from "bullmq";
import { AppException } from "@/common/errors";
import { Database, type DbExecutor, isUniqueViolation } from "@/infra/database";
import { type ApplyCategoryRuleJobData, QueueName, SpendingJob } from "@/infra/queue";
import { AccountsService } from "@/modules/accounts/accounts.service";
import { normalizeText } from "@/shared/categories";
import type {
  CategoryRule,
  CategoryRuleListResponse,
  CreateCategoryRuleRequest,
  UpdateCategoryRuleRequest,
} from "@/shared/schemas";
import { CategoriesRepository } from "./categories.repository";
import { toCategoryRule } from "./category-rule.mapper";
import {
  type CategoryRuleRow,
  CategoryRulesRepository,
  type NewCategoryRule,
} from "./category-rules.repository";

/** Regras por usuário. PROVISÓRIO. */
const MAX_RULES_PER_USER = 200;

const MATCH_KEY = "category_rules_user_match_key";

const duplicate = () => AppException.conflict("Você já tem uma regra igual a essa.");

/** Padrão normalizado; com menos de 2 caracteres úteis, 422. */
function normalizedPattern(pattern: string): string {
  const normalized = normalizeText(pattern);
  if (normalized.length < 2) {
    throw AppException.invalidField(
      "pattern",
      "O texto da regra precisa ter pelo menos 2 letras ou números.",
    );
  }
  return normalized;
}

/**
 * Regras de categorização do usuário ("aplicar aos próximos"). A correção de categoria de um
 * lançamento (E04) também cria regra por aqui.
 */
@Injectable()
export class CategoryRulesService {
  constructor(
    private readonly database: Database,
    private readonly repository: CategoryRulesRepository,
    private readonly categories: CategoriesRepository,
    private readonly accounts: AccountsService,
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
        if (values.accountId) await this.assertAccount(tx, userId, values.accountId);
        return this.insertWithinLimit(tx, userId, values);
      });
      return toCategoryRule(row);
    } catch (error) {
      if (isUniqueViolation(error, MATCH_KEY)) throw duplicate();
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
        if (patch.accountId) await this.assertAccount(tx, userId, patch.accountId);
        const min =
          patch.minAmountCents !== undefined ? patch.minAmountCents : current.minAmountCents;
        const max =
          patch.maxAmountCents !== undefined ? patch.maxAmountCents : current.maxAmountCents;
        if (min != null && max != null && min > max) {
          throw AppException.invalidField("minAmountCents", "O valor mínimo passa do máximo.");
        }
        return this.repository.update(tx, userId, id, patch);
      });
      if (!row) throw AppException.notFound("Não encontramos essa regra.");
      return toCategoryRule(row);
    } catch (error) {
      if (isUniqueViolation(error, MATCH_KEY)) throw duplicate();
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
    // Pedidos repetidos enquanto a regra espera ou roda viram um só; editada nesse meio-tempo,
    // ela é reaplicada com o que mudou.
    await this.queue.add(
      SpendingJob.APPLY_CATEGORY_RULE,
      { userId, ruleId: id } satisfies ApplyCategoryRuleJobData,
      { deduplication: { id: `apply-rule-${id}-${row.updatedAt.getTime()}` } },
    );
    return { queued: true };
  }

  /**
   * "Aplicar aos próximos" da correção de um lançamento (E04): o estabelecimento passa a ir para a
   * categoria em qualquer conta e valor; cria a regra se não existir. Roda na transação de quem
   * corrige, para a correção e a regra valerem juntas.
   */
  async upsertMerchantRule(
    db: DbExecutor,
    userId: string,
    merchantName: string,
    categoryId: string,
  ): Promise<CategoryRule> {
    const pattern = normalizedPattern(merchantName);
    await this.repository.lockUserRules(db, userId);
    const existing = await this.repository.findForAnyAccount(db, userId, "merchant", pattern);
    const row = existing
      ? await this.repository.update(db, userId, existing.id, {
          categoryId,
          minAmountCents: null,
          maxAmountCents: null,
        })
      : await this.insertWithinLimit(db, userId, {
          categoryId,
          matchType: "merchant",
          pattern,
          accountId: null,
          minAmountCents: null,
          maxAmountCents: null,
        });
    return toCategoryRule(row!);
  }

  async remove(userId: string, id: string): Promise<void> {
    const removed = await this.database.withUser(userId, (tx) =>
      this.repository.remove(tx, userId, id),
    );
    if (!removed) throw AppException.notFound("Não encontramos essa regra.");
  }

  private async insertWithinLimit(
    db: DbExecutor,
    userId: string,
    values: NewCategoryRule,
  ): Promise<CategoryRuleRow> {
    await this.repository.lockUserRules(db, userId);
    if ((await this.repository.countForUser(db, userId)) >= MAX_RULES_PER_USER) {
      throw AppException.conflict(
        `Você chegou ao limite de ${MAX_RULES_PER_USER} regras. Apague uma para criar outra.`,
      );
    }
    return this.repository.insert(db, userId, values);
  }

  /** O banco não tem FK para a conta: sem isto, a regra de uma conta alheia nunca casaria. */
  private async assertAccount(db: DbExecutor, userId: string, accountId: string): Promise<void> {
    const balances = await this.accounts.balances(db, userId);
    if (!balances?.accounts.some((account) => account.id === accountId)) {
      throw AppException.invalidField("accountId", "Conta desconhecida.");
    }
  }

  private async assertCategory(db: DbExecutor, categoryId: string): Promise<void> {
    const known = await this.categories.ids(db);
    if (!known.has(categoryId))
      throw AppException.invalidField("categoryId", "Categoria desconhecida.");
  }
}
