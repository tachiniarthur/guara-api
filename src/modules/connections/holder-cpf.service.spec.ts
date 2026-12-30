import { ErrorCode } from "@/common/errors";
import type { MalvoClient } from "@/integrations";
import type { UsersService } from "@/modules/users/users.service";
import { HolderCpfService } from "./holder-cpf.service";

const USER_ID = "8f9b6c1e-2d3a-4b5c-9d8e-7f6a5b4c3d2e";
const ITEM_ID = "item-1";
const CPF = "529.982.247-25";

function setup({ hasCpf = true, isSameHolder = true } = {}) {
  const malvo = {
    getItemIdentity: jest.fn(() => Promise.resolve({ document: CPF })),
    deleteItem: jest.fn(() => Promise.resolve()),
  };
  const users = {
    hasCpf: jest.fn(() => Promise.resolve(hasCpf)),
    confirmCpf: jest.fn(() => Promise.resolve(isSameHolder)),
  };
  const service = new HolderCpfService(
    malvo as unknown as MalvoClient,
    users as unknown as UsersService,
  );
  return { malvo, users, service };
}

describe("HolderCpfService", () => {
  it("aceita o banco no CPF da conta", async () => {
    const { malvo, users, service } = setup();
    await expect(service.assertSameHolder(USER_ID, ITEM_ID)).resolves.toBeUndefined();
    expect(malvo.getItemIdentity).toHaveBeenCalledWith(ITEM_ID);
    expect(users.confirmCpf).toHaveBeenCalledWith(USER_ID, CPF);
    expect(malvo.deleteItem).not.toHaveBeenCalled();
  });

  it("recusa outro titular e desfaz a autorização na Malvo", async () => {
    const { malvo, service } = setup({ isSameHolder: false });
    await expect(service.assertSameHolder(USER_ID, ITEM_ID)).rejects.toMatchObject({
      code: ErrorCode.CPF_MISMATCH,
    });
    expect(malvo.deleteItem).toHaveBeenCalledWith(ITEM_ID);
  });

  it("recusa quando a conta ainda não tem CPF, sem nem consultar o titular", async () => {
    const { malvo, service } = setup({ hasCpf: false });
    await expect(service.assertSameHolder(USER_ID, ITEM_ID)).rejects.toMatchObject({
      code: ErrorCode.CPF_REQUIRED,
    });
    expect(malvo.getItemIdentity).not.toHaveBeenCalled();
    expect(malvo.deleteItem).toHaveBeenCalledWith(ITEM_ID);
  });

  it("recusa mesmo se desfazer na Malvo falhar", async () => {
    const { malvo, service } = setup({ isSameHolder: false });
    malvo.deleteItem.mockRejectedValue(new Error("fora do ar"));
    await expect(service.assertSameHolder(USER_ID, ITEM_ID)).rejects.toMatchObject({
      code: ErrorCode.CPF_MISMATCH,
    });
  });
});
