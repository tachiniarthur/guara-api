import { Injectable, Logger } from "@nestjs/common";
import { Database } from "@/infra/database";
import {
  type LayoutResponse,
  type LayoutScreen,
  type SaveLayoutRequest,
  layoutBlockSchema,
} from "@/shared/schemas";
import { LayoutsRepository } from "./layouts.repository";

/**
 * Layout personalizado das telas Início e Gastos, por usuário. Guarda só a disposição dos blocos
 * (ordem, tamanho, oculto); o conteúdo vem das rotas de sempre.
 */
@Injectable()
export class LayoutsService {
  private readonly logger = new Logger(LayoutsService.name);

  constructor(
    private readonly database: Database,
    private readonly repository: LayoutsRepository,
  ) {}

  async get(userId: string, screen: LayoutScreen): Promise<LayoutResponse> {
    const row = await this.database.withUser(userId, (tx) =>
      this.repository.find(tx, userId, screen),
    );
    if (!row) return { screen, version: null, blocks: null, updatedAt: null };
    // Linha gravada por outra versão do formato que não valida mais: volta ao padrão.
    const blocks = layoutBlockSchema.array().safeParse(row.blocks);
    if (!blocks.success) {
      this.logger.warn({ screen }, "layout salvo fora do formato; usando o padrão");
      return { screen, version: null, blocks: null, updatedAt: null };
    }
    return {
      screen,
      version: row.version,
      blocks: blocks.data,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async save(
    userId: string,
    screen: LayoutScreen,
    body: SaveLayoutRequest,
  ): Promise<LayoutResponse> {
    const row = await this.database.withUser(userId, (tx) =>
      this.repository.upsert(tx, userId, screen, body),
    );
    return {
      screen,
      version: row.version,
      blocks: body.blocks,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async reset(userId: string, screen: LayoutScreen): Promise<void> {
    await this.database.withUser(userId, (tx) => this.repository.remove(tx, userId, screen));
  }
}
