import { Injectable } from "@nestjs/common";

/**
 * Relatórios e exportação (E14). Por enquanto só o contrato C3, que a exclusão de conta (E17)
 * chama para apagar os arquivos de exportação do usuário no Storage.
 */
@Injectable()
export class ReportsService {
  /**
   * Contrato C3: apaga todos os arquivos de exportação do usuário (no bucket privado de
   * relatórios). Idempotente: chamar de novo, ou para quem nunca exportou, não falha. As linhas
   * de `report_exports` somem em cascata com o usuário; os arquivos, não, por isso esta chamada.
   *
   * STUB do contrato: não faz nada. A implementação entra com a E14.
   */
  purgeUser(_userId: string): Promise<void> {
    return Promise.resolve();
  }
}
