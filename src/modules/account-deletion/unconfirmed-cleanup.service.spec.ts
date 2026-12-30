import type { ServiceDatabase } from "@/infra/database";
import type { AuthAdminClient } from "@/integrations";
import { AccountsRepository } from "./accounts.repository";
import { UNCONFIRMED_MAX_AGE_DAYS, UnconfirmedCleanupService } from "./unconfirmed-cleanup.service";

function setup(ids: string[]) {
  const execute = jest.fn().mockResolvedValue(ids.map((id) => ({ id })));
  const serviceDb = { db: { execute } } as unknown as ServiceDatabase;
  const deleteUser = jest.fn().mockResolvedValue(undefined);
  const authAdmin = { deleteUser } as unknown as AuthAdminClient;
  return {
    execute,
    deleteUser,
    service: new UnconfirmedCleanupService(serviceDb, new AccountsRepository(), authAdmin),
  };
}

describe("UnconfirmedCleanupService", () => {
  it("apaga no Supabase Auth os cadastros que a função devolve", async () => {
    const { execute, deleteUser, service } = setup(["u-1", "u-2"]);
    await expect(service.run()).resolves.toEqual({ found: 2, deleted: 2, failed: 0 });
    expect(deleteUser).toHaveBeenNthCalledWith(1, "u-1");
    expect(deleteUser).toHaveBeenNthCalledWith(2, "u-2");
    const query = JSON.stringify(execute.mock.calls[0]![0]);
    expect(query).toContain("stale_unconfirmed_users");
    expect(query).toContain(String(UNCONFIRMED_MAX_AGE_DAYS));
  });

  it("uma falha não para as outras e entra na contagem", async () => {
    const { deleteUser, service } = setup(["u-1", "u-2", "u-3"]);
    deleteUser.mockRejectedValueOnce(new Error("fora do ar"));
    await expect(service.run()).resolves.toEqual({ found: 3, deleted: 2, failed: 1 });
    expect(deleteUser).toHaveBeenCalledTimes(3);
  });

  it("sem nada para apagar, não chama o Supabase", async () => {
    const { deleteUser, service } = setup([]);
    await expect(service.run()).resolves.toEqual({ found: 0, deleted: 0, failed: 0 });
    expect(deleteUser).not.toHaveBeenCalled();
  });
});
