import type { Database, Tx } from "@/infra/database";
import type { ProfileRow } from "./users.repository";
import { UsersService } from "./users.service";

const USER_ID = "8f9b6c1e-2d3a-4b5c-9d8e-7f6a5b4c3d2e";
const TX = { fake: "tx" } as unknown as Tx;

function profile(overrides: Partial<ProfileRow> = {}): ProfileRow {
  return {
    userId: USER_ID,
    displayName: null,
    avatarUrl: null,
    createdAt: new Date("2026-10-19T12:00:00.000Z"),
    updatedAt: new Date("2026-10-19T12:00:00.000Z"),
    ...overrides,
  };
}

function setup() {
  const database = {
    withUser: jest.fn((_userId: string, fn: (tx: Tx) => Promise<unknown>) => fn(TX)),
  };
  const repository = {
    findProfile: jest.fn<Promise<ProfileRow | null>, [Tx, string]>(),
    createProfileIfMissing: jest.fn<Promise<void>, [Tx, string]>().mockResolvedValue(undefined),
    updateProfile: jest.fn<Promise<ProfileRow | null>, [Tx, string, object]>(),
  };
  const service = new UsersService(database as unknown as Database, repository);
  return { service, database, repository };
}

describe("UsersService", () => {
  describe("getMe", () => {
    it("devolve o perfil existente sem criar", async () => {
      const { service, database, repository } = setup();
      repository.findProfile.mockResolvedValue(profile({ displayName: "Ana" }));

      await expect(service.getMe(USER_ID)).resolves.toEqual({
        id: USER_ID,
        displayName: "Ana",
        avatarUrl: null,
        createdAt: "2026-10-19T12:00:00.000Z",
        updatedAt: "2026-10-19T12:00:00.000Z",
      });
      expect(database.withUser).toHaveBeenCalledWith(USER_ID, expect.any(Function));
      expect(repository.createProfileIfMissing).not.toHaveBeenCalled();
    });

    it("cria o perfil na primeira chamada", async () => {
      const { service, repository } = setup();
      repository.findProfile.mockResolvedValueOnce(null).mockResolvedValueOnce(profile());

      const me = await service.getMe(USER_ID);

      expect(repository.createProfileIfMissing).toHaveBeenCalledWith(TX, USER_ID);
      expect(me.displayName).toBeNull();
    });

    it("campos ausentes saem como null, nunca string vazia", async () => {
      const { service, repository } = setup();
      repository.findProfile.mockResolvedValue(profile());
      const me = await service.getMe(USER_ID);
      expect(me.displayName).toBeNull();
      expect(me.avatarUrl).toBeNull();
    });
  });

  describe("updateMe", () => {
    it("garante o perfil e aplica só os campos enviados, dentro do withUser", async () => {
      const { service, database, repository } = setup();
      repository.findProfile.mockResolvedValue(profile());
      repository.updateProfile.mockResolvedValue(profile({ displayName: "Bia" }));

      const me = await service.updateMe(USER_ID, { displayName: "Bia" });

      expect(database.withUser).toHaveBeenCalledWith(USER_ID, expect.any(Function));
      expect(repository.updateProfile).toHaveBeenCalledWith(TX, USER_ID, {
        displayName: "Bia",
        avatarUrl: undefined,
      });
      expect(me.displayName).toBe("Bia");
    });

    it("cria o perfil antes de atualizar se ainda não existir", async () => {
      const { service, repository } = setup();
      repository.findProfile.mockResolvedValueOnce(null).mockResolvedValueOnce(profile());
      repository.updateProfile.mockResolvedValue(profile({ avatarUrl: "https://cdn/a.png" }));

      await service.updateMe(USER_ID, { avatarUrl: "https://cdn/a.png" });

      expect(repository.createProfileIfMissing).toHaveBeenCalledWith(TX, USER_ID);
    });
  });
});
