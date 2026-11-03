import { ErrorCode } from "@/common/errors";
import { CryptoService } from "@/infra/crypto";
import type { DbExecutor } from "@/infra/database";
import type { MalvoClient } from "@/integrations";
import { CPF_HASH_CONTEXT } from "../users/cpf-hash";
import { HolderCpfService } from "./holder-cpf.service";

const USER_ID = "8f9b6c1e-2d3a-4b5c-9d8e-7f6a5b4c3d2e";
const ITEM_ID = "item-1";
const CPF = "52998224725";
const crypto = new CryptoService({ get: () => Buffer.alloc(32, 5).toString("base64") } as never);

function setup({ cpfHash, document }: { cpfHash: string | null; document: string | null }) {
  const where = jest.fn().mockResolvedValue(cpfHash === undefined ? [] : [{ cpfHash }]);
  const updateWhere = jest.fn().mockResolvedValue(undefined);
  const set = jest.fn(() => ({ where: updateWhere }));
  const db = {
    select: jest.fn(() => ({ from: () => ({ where }) })),
    update: jest.fn(() => ({ set })),
  } as unknown as DbExecutor;
  const malvo = {
    getItemIdentity: jest.fn().mockResolvedValue({ document }),
    deleteItem: jest.fn().mockResolvedValue(undefined),
  } as unknown as MalvoClient & { getItemIdentity: jest.Mock; deleteItem: jest.Mock };
  return { db, malvo, set, service: new HolderCpfService(malvo, crypto) };
}

const hash = (cpf: string) => crypto.blindIndex(cpf, CPF_HASH_CONTEXT);

describe("HolderCpfService", () => {
  it("aceita o banco no CPF da conta (com ou sem máscara) e marca o CPF como confirmado", async () => {
    for (const document of [CPF, "529.982.247-25"]) {
      const { db, malvo, set, service } = setup({ cpfHash: hash(CPF), document });
      await expect(service.assertSameHolder(db, USER_ID, ITEM_ID)).resolves.toBeUndefined();
      expect(malvo.getItemIdentity).toHaveBeenCalledWith(ITEM_ID);
      expect(malvo.deleteItem).not.toHaveBeenCalled();
      expect(set).toHaveBeenCalledWith({ cpfVerifiedAt: expect.anything() });
    }
  });

  it.each([
    ["outro CPF", "11144477735"],
    ["um CNPJ", "11.222.333/0001-81"],
    ["titular sem documento", null],
    ["CPF inválido", "52998224700"],
  ])("recusa %s e desfaz a autorização na Malvo", async (_label, document) => {
    const { db, malvo, set, service } = setup({ cpfHash: hash(CPF), document });
    await expect(service.assertSameHolder(db, USER_ID, ITEM_ID)).rejects.toMatchObject({
      code: ErrorCode.CPF_MISMATCH,
    });
    expect(malvo.deleteItem).toHaveBeenCalledWith(ITEM_ID);
    expect(set).not.toHaveBeenCalled();
  });

  it("recusa quando a conta ainda não tem CPF, sem nem consultar o titular", async () => {
    const { db, malvo, service } = setup({ cpfHash: null, document: CPF });
    await expect(service.assertSameHolder(db, USER_ID, ITEM_ID)).rejects.toMatchObject({
      code: ErrorCode.CPF_REQUIRED,
    });
    expect(malvo.getItemIdentity).not.toHaveBeenCalled();
    expect(malvo.deleteItem).toHaveBeenCalledWith(ITEM_ID);
  });

  it("recusa mesmo se desfazer na Malvo falhar", async () => {
    const { db, malvo, service } = setup({ cpfHash: hash(CPF), document: "11144477735" });
    malvo.deleteItem.mockRejectedValue(new Error("fora do ar"));
    await expect(service.assertSameHolder(db, USER_ID, ITEM_ID)).rejects.toMatchObject({
      code: ErrorCode.CPF_MISMATCH,
    });
  });
});
