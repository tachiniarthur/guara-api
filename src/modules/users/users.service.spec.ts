import { ErrorCode } from "@/common/errors";
import { CryptoService } from "@/infra/crypto";
import type { Database, Tx } from "@/infra/database";
import { CPF_HASH_CONTEXT, cpfAad } from "./cpf-hash";
import type { ProfileRow, UsersRepository } from "./users.repository";
import { UsersService } from "./users.service";

const USER_ID = "8f9b6c1e-2d3a-4b5c-9d8e-7f6a5b4c3d2e";
const TX = { fake: "tx" } as unknown as Tx;
const CPF = "52998224725";
const crypto = new CryptoService({ get: () => Buffer.alloc(32, 3).toString("base64") } as never);

function profile(overrides: Partial<ProfileRow> = {}): ProfileRow {
  return {
    userId: USER_ID,
    displayName: null,
    avatarUrl: null,
    cpfEncrypted: null,
    cpfHash: null,
    cpfVerifiedAt: null,
    phone: null,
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
    setCpfIfMissing: jest
      .fn<Promise<ProfileRow | null>, [Tx, string, { cpfEncrypted: string; cpfHash: string }]>()
      .mockResolvedValue(null),
    markCpfVerified: jest.fn<Promise<boolean>, [Tx, string, string]>().mockResolvedValue(true),
  };
  const service = new UsersService(
    database as unknown as Database,
    repository as unknown as UsersRepository,
    crypto,
  );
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
        cpfMasked: null,
        phone: null,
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
        phone: undefined,
      });
      expect(me.displayName).toBe("Bia");
    });

    it("grava o celular", async () => {
      const { service, repository } = setup();
      repository.findProfile.mockResolvedValue(profile());
      repository.updateProfile.mockResolvedValue(profile({ phone: "+5511987654321" }));

      const me = await service.updateMe(USER_ID, { phone: "+5511987654321" });

      expect(repository.updateProfile).toHaveBeenCalledWith(TX, USER_ID, {
        displayName: undefined,
        avatarUrl: undefined,
        phone: "+5511987654321",
      });
      expect(me.phone).toBe("+5511987654321");
    });

    it("cria o perfil antes de atualizar se ainda não existir", async () => {
      const { service, repository } = setup();
      repository.findProfile.mockResolvedValueOnce(null).mockResolvedValueOnce(profile());
      repository.updateProfile.mockResolvedValue(profile({ avatarUrl: "https://cdn/a.png" }));

      await service.updateMe(USER_ID, { avatarUrl: "https://cdn/a.png" });

      expect(repository.createProfileIfMissing).toHaveBeenCalledWith(TX, USER_ID);
    });
  });

  describe("confirmCpf", () => {
    it("compara pelo índice cego, com ou sem máscara", async () => {
      const { service, repository } = setup();
      for (const document of [CPF, "529.982.247-25"]) {
        await expect(service.confirmCpf(USER_ID, document)).resolves.toBe(true);
      }
      const hash = crypto.blindIndex(CPF, CPF_HASH_CONTEXT);
      expect(repository.markCpfVerified.mock.calls).toEqual([
        [TX, USER_ID, hash],
        [TX, USER_ID, hash],
      ]);
      repository.markCpfVerified.mockResolvedValueOnce(false);
      await expect(service.confirmCpf(USER_ID, "11144477735")).resolves.toBe(false);
    });

    it.each([
      ["um CNPJ", "11.222.333/0001-81"],
      ["titular sem documento", null],
      ["CPF inválido", "52998224700"],
    ])("recusa %s sem consultar a conta", async (_label, document) => {
      const { service, repository } = setup();
      await expect(service.confirmCpf(USER_ID, document)).resolves.toBe(false);
      expect(repository.markCpfVerified).not.toHaveBeenCalled();
    });
  });

  describe("setCpf", () => {
    const hash = crypto.blindIndex(CPF, CPF_HASH_CONTEXT);
    const stored = () =>
      profile({ cpfEncrypted: crypto.encrypt(CPF, cpfAad(USER_ID)), cpfHash: hash });

    it("grava o CPF cifrado e com o índice cego, e devolve só o miolo", async () => {
      const { service, repository } = setup();
      repository.findProfile.mockResolvedValue(profile());
      repository.setCpfIfMissing.mockResolvedValue(stored());

      const me = await service.setCpf(USER_ID, { cpf: CPF });

      const patch = repository.setCpfIfMissing.mock.calls[0]![2];
      expect(patch.cpfHash).toBe(hash);
      expect(patch.cpfEncrypted).not.toContain(CPF);
      expect(crypto.decrypt(patch.cpfEncrypted, cpfAad(USER_ID))).toBe(CPF);
      expect(me.cpfMasked).toBe("***.982.247-**");
      expect(JSON.stringify(me)).not.toContain(CPF);
    });

    it("informar o mesmo CPF de novo não muda nada", async () => {
      const { service, repository } = setup();
      repository.findProfile.mockResolvedValue(stored());
      await expect(service.setCpf(USER_ID, { cpf: CPF })).resolves.toMatchObject({
        cpfMasked: "***.982.247-**",
      });
      expect(repository.setCpfIfMissing).not.toHaveBeenCalled();
    });

    it("recusa trocar por outro CPF", async () => {
      const { service, repository } = setup();
      repository.findProfile.mockResolvedValue(stored());
      await expect(service.setCpf(USER_ID, { cpf: "11144477735" })).rejects.toMatchObject({
        code: ErrorCode.CONFLICT,
      });
    });

    it("dois pedidos juntos: o segundo não troca o CPF do primeiro", async () => {
      const { service, repository } = setup();
      repository.findProfile.mockResolvedValueOnce(profile()).mockResolvedValueOnce(stored());
      await expect(service.setCpf(USER_ID, { cpf: "11144477735" })).rejects.toMatchObject({
        code: ErrorCode.CONFLICT,
      });
      repository.findProfile.mockResolvedValueOnce(profile()).mockResolvedValueOnce(stored());
      await expect(service.setCpf(USER_ID, { cpf: CPF })).resolves.toMatchObject({
        cpfMasked: "***.982.247-**",
      });
    });

    it("CPF de outra conta vira CPF_ALREADY_REGISTERED", async () => {
      const { service, repository } = setup();
      repository.findProfile.mockResolvedValue(profile());
      repository.setCpfIfMissing.mockRejectedValue({
        cause: { code: "23505", constraint_name: "profiles_cpf_hash_key" },
      });
      await expect(service.setCpf(USER_ID, { cpf: CPF })).rejects.toMatchObject({
        code: ErrorCode.CPF_ALREADY_REGISTERED,
      });
    });
  });
});
