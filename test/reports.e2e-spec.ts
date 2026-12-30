import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type { App } from "supertest/types";
import { StorageClient } from "@/integrations";
import { InMemoryStorageClient } from "@/integrations/storage/testing";
import { REPORTS_BUCKET } from "@/modules/reports/report-files";
import { ReportsService } from "@/modules/reports/reports.service";
import { addDaysToDayKey, dayKeyInSaoPaulo } from "@/shared/dates";
import { createReportsRig } from "./utils/reports";
import { createSpendingRig } from "./utils/spending";
import { type TestAuth, createTestApp, createUserFactory, apiAs } from "./utils/test-app";

interface ExportBody {
  id: string;
  type: string;
  format: string;
  status: string;
  fileName: string | null;
  sizeBytes: number | null;
  error: string | null;
  readyAt: string | null;
  expiresAt: string | null;
}

/** Só deste spec: o CPF é único entre as contas. */
const CPF = "39053344705";

/** Corpo cru (binário) da resposta, para CSV, PDF e JSON. */
const raw = (req: request.Test) =>
  req.buffer(true).parse((response, callback) => {
    const chunks: Buffer[] = [];
    response.on("data", (chunk: Buffer) => chunks.push(chunk));
    response.on("end", () => callback(null, Buffer.concat(chunks)));
  });

describe("relatórios e exportação (e2e)", () => {
  const users = createUserFactory();
  const storage = new InMemoryStorageClient();
  const today = dayKeyInSaoPaulo(new Date());
  let app: INestApplication<App>;
  let auth: TestAuth;
  let reports: Awaited<ReturnType<typeof createReportsRig>>;
  let spending: Awaited<ReturnType<typeof createSpendingRig>>;

  beforeAll(async () => {
    ({ app, auth } = await createTestApp([[StorageClient, storage]]));
    reports = await createReportsRig(storage);
    spending = await createSpendingRig();
  });

  afterAll(async () => {
    await app?.close();
    await reports?.close();
    await spending?.close();
    await users.cleanup();
  });

  async function as(userId: string) {
    const api = await apiAs(app, auth, userId);
    return {
      get: api.get,
      put: api.put,
      delete: api.delete,
      post: (body: object) => api.post("/v1/reports/exports", body),
      download: (id: string) => raw(api.get(`/v1/reports/exports/${id}/download`)),
    };
  }

  const statusOf = async (id: string) =>
    (
      await users.sql<{ status: string; storage_path: string | null }[]>`
      select status, storage_path from public.report_exports where id = ${id}
    `
    )[0];

  it("extrato: 202, gera no worker, avisa, e o download traz o CSV do período", async () => {
    const userId = await users.create();
    await spending.seed(userId);
    const api = await as(userId);
    const from = addDaysToDayKey(today, -30);

    const created = await api
      .post({ type: "transactions", format: "csv", from, to: today })
      .expect(202);
    const body = created.body as ExportBody;
    expect(body).toMatchObject({
      type: "transactions",
      format: "csv",
      status: "queued",
      fileName: null,
    });

    // Antes de ficar pronto: 409.
    const early = await api.download(body.id).expect(409);
    expect(JSON.parse((early.body as Buffer).toString()).error.code).toBe("CONFLICT");

    expect(await reports.generate(userId, body.id)).toBe("ready");
    const ready = (await api.get(`/v1/reports/exports/${body.id}`).expect(200)).body as ExportBody;
    expect(ready).toMatchObject({
      status: "ready",
      fileName: `guara-extrato-${from}-a-${today}.csv`,
      error: null,
    });
    const days = (Date.parse(ready.expiresAt!) - Date.parse(ready.readyAt!)) / 86_400_000;
    expect(days).toBe(7);

    const file = await api.download(body.id).expect(200);
    expect(file.headers["content-type"]).toBe("text/csv; charset=utf-8");
    expect(file.headers["content-disposition"]).toBe(
      `attachment; filename="guara-extrato-${from}-a-${today}.csv"`,
    );
    const csv = (file.body as Buffer).toString("utf8");
    expect(ready.sizeBytes).toBe((file.body as Buffer).length);
    expect(
      csv.startsWith("\uFEFFData;Descrição;Estabelecimento;Categoria;Conta;Tipo;Valor (R$)\r\n"),
    ).toBe(true);
    const [{ count }] = await users.sql<[{ count: number }]>`
      select count(*)::int as count from public.transactions
      where user_id = ${userId} and occurred_on between ${from} and ${today}
    `;
    const lines = csv.trimEnd().split("\r\n").slice(1);
    expect(lines).toHaveLength(count);
    expect(lines.some((line) => /;Uber;Transporte;.*;Compra;-\d+,\d{2}$/.test(line))).toBe(true);

    const notices = await users.sql<{ type: string; data: { exportId: string } }[]>`
      select type, data from public.notifications where user_id = ${userId} and type = 'report_ready'
    `;
    expect(notices).toEqual([
      { type: "report_ready", data: expect.objectContaining({ exportId: body.id }) },
    ]);
    // Rodar o job de novo não gera outro arquivo nem outro aviso.
    expect(await reports.generate(userId, body.id)).toBe("skipped");
  });

  it("gastos do mês em PDF, carteira em CSV e a cópia completa em JSON", async () => {
    const userId = await users.create();
    const other = await users.create();
    await spending.seed(userId);
    await spending.seed(other);
    await users.sql`
      insert into public.user_devices (user_id, expo_push_token, platform)
      values (${userId}, 'ExponentPushToken[segredo]', 'ios')
    `;
    const api = await as(userId);
    await api.put("/v1/me/cpf", { cpf: CPF }).expect(200);

    const monthly = (
      await api
        .post({ type: "monthly_spending", format: "pdf", month: today.slice(0, 7) })
        .expect(202)
    ).body as ExportBody;
    const portfolio = (await api.post({ type: "portfolio", format: "csv" }).expect(202))
      .body as ExportBody;
    expect(await reports.generate(userId, monthly.id)).toBe("ready");
    expect(await reports.generate(userId, portfolio.id)).toBe("ready");
    const full = (await api.post({ type: "full_export", format: "json" }).expect(202))
      .body as ExportBody;
    expect(await reports.generate(userId, full.id)).toBe("ready");

    const pdf = await api.download(monthly.id).expect(200);
    expect(pdf.headers["content-type"]).toBe("application/pdf");
    expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe("%PDF-");

    const positions = (await api.download(portfolio.id).expect(200)).body as Buffer;
    expect(positions.toString("utf8")).toMatch(/^\uFEFFClasse;Ativo;Ticker;Quantidade;/);

    const json = await api.download(full.id).expect(200);
    expect(json.headers["content-type"]).toBe("application/json; charset=utf-8");
    const data = JSON.parse((json.body as Buffer).toString("utf8")) as {
      cpf: string | null;
      tables: Record<string, Array<Record<string, unknown>>>;
    };
    const [{ count }] = await users.sql<[{ count: number }]>`
      select count(*)::int as count from public.transactions where user_id = ${userId}
    `;
    expect(data.tables.transactions).toHaveLength(count);
    expect(data.tables.bank_accounts!.length).toBeGreaterThan(0);
    expect(data.tables.report_exports!.map((row) => row.id)).toEqual(
      expect.arrayContaining([monthly.id, portfolio.id, full.id]),
    );
    // Sem a coluna do dono e sem o token do aparelho; nada da outra conta.
    expect(data.tables.transactions![0]).not.toHaveProperty("userId");
    expect(data.tables.user_devices).toEqual([
      expect.not.objectContaining({ expoPushToken: expect.anything() }),
    ]);
    // O CPF sai legível; a cifra e o índice, não.
    expect(data.cpf).toBe(CPF);
    expect(data.tables.profiles![0]).not.toHaveProperty("cpfHash");
    expect(JSON.stringify(data)).not.toContain(other);
    expect(JSON.stringify(data)).not.toContain("ExponentPushToken");
  });

  it("validações do pedido", async () => {
    const api = await as(await users.create());
    await api.post({ type: "transactions", format: "pdf", from: today, to: today }).expect(422);
    await api.post({ type: "transactions", format: "csv", from: today }).expect(422);
    await api.post({ type: "portfolio", format: "csv", month: "2026-01" }).expect(422);
    await api.post({ type: "full_export", format: "csv" }).expect(422);
    await api
      .post({ type: "transactions", format: "csv", from: addDaysToDayKey(today, -400), to: today })
      .expect(422);
    await api
      .post({ type: "transactions", format: "csv", from: today, to: addDaysToDayKey(today, 1) })
      .expect(422);
    await api.post({ type: "monthly_spending", format: "csv", month: "2999-01" }).expect(422);
  });

  it("pedido que falhou ou parou no meio: avisa que precisa pedir de novo", async () => {
    const userId = await users.create();
    const api = await as(userId);
    const { id } = (await api.post({ type: "portfolio", format: "csv" }).expect(202))
      .body as ExportBody;
    await users.sql`
      update public.report_exports
      set status = 'processing', created_at = now() - interval '2 hours' where id = ${id}
    `;
    expect((await api.get(`/v1/reports/exports/${id}`).expect(200)).body).toMatchObject({
      status: "failed",
      error: "Não conseguimos gerar o relatório. Tente pedir de novo.",
    });
    const download = await api.download(id).expect(409);
    expect((download.body as Buffer).toString()).toContain("Tente pedir de novo");
  });

  it("no máximo 2 pedidos em andamento; pronto libera a vaga", async () => {
    const userId = await users.create();
    const api = await as(userId);
    const first = (await api.post({ type: "portfolio", format: "csv" }).expect(202))
      .body as ExportBody;
    await api.post({ type: "full_export", format: "json" }).expect(202);
    const blocked = await api.post({ type: "portfolio", format: "pdf" }).expect(409);
    expect(blocked.body.error.message).toContain("2 relatórios");

    expect(await reports.generate(userId, first.id)).toBe("ready");
    await api.post({ type: "portfolio", format: "pdf" }).expect(202);
  });

  it("outra conta não vê, não baixa e não apaga", async () => {
    const owner = await users.create();
    const created = (await (await as(owner)).post({ type: "portfolio", format: "csv" }).expect(202))
      .body as ExportBody;
    expect(await reports.generate(owner, created.id)).toBe("ready");

    const stranger = await as(await users.create());
    await stranger.get(`/v1/reports/exports/${created.id}`).expect(404);
    await stranger.download(created.id).expect(404);
    await stranger.delete(`/v1/reports/exports/${created.id}`).expect(404);
    expect((await stranger.get("/v1/reports/exports").expect(200)).body.data).toEqual([]);
    // O worker procura pelo dono: com outro usuário, não acha.
    expect(await reports.generate(await users.create(), created.id)).toBe("skipped");
  });

  it("expiração: aparece como expired, download 409, e a limpeza apaga o arquivo", async () => {
    const userId = await users.create();
    const api = await as(userId);
    const created = (await api.post({ type: "portfolio", format: "csv" }).expect(202))
      .body as ExportBody;
    expect(await reports.generate(userId, created.id)).toBe("ready");
    const path = (await statusOf(created.id))!.storage_path!;
    expect(storage.paths(REPORTS_BUCKET)).toContain(path);

    await users.sql`
      update public.report_exports set expires_at = now() - interval '1 minute' where id = ${created.id}
    `;
    expect((await api.get(`/v1/reports/exports/${created.id}`).expect(200)).body.status).toBe(
      "expired",
    );
    await api.download(created.id).expect(409);

    const result = await reports.purger.purgeExpired();
    expect(result.expired).toBeGreaterThanOrEqual(1);
    expect(storage.paths(REPORTS_BUCKET)).not.toContain(path);
    expect(await statusOf(created.id)).toEqual({ status: "expired", storage_path: null });
  });

  it("apagar remove o arquivo; pedido apagado antes de gerar não deixa arquivo órfão", async () => {
    const userId = await users.create();
    const api = await as(userId);
    const done = (await api.post({ type: "portfolio", format: "csv" }).expect(202))
      .body as ExportBody;
    expect(await reports.generate(userId, done.id)).toBe("ready");
    await api.delete(`/v1/reports/exports/${done.id}`).expect(204);
    expect(storage.paths(REPORTS_BUCKET).filter((p) => p.startsWith(userId))).toEqual([]);
    expect(await statusOf(done.id)).toBeUndefined();

    const pending = (await api.post({ type: "portfolio", format: "csv" }).expect(202))
      .body as ExportBody;
    await api.delete(`/v1/reports/exports/${pending.id}`).expect(204);
    expect(await reports.generate(userId, pending.id)).toBe("skipped");
    expect(storage.paths(REPORTS_BUCKET).filter((p) => p.startsWith(userId))).toEqual([]);
  });

  it("a limpeza diária apaga arquivo sem pedido e mantém o dos pedidos prontos", async () => {
    const userId = await users.create();
    const api = await as(userId);
    const done = (await api.post({ type: "portfolio", format: "csv" }).expect(202))
      .body as ExportBody;
    expect(await reports.generate(userId, done.id)).toBe("ready");
    const kept = (await statusOf(done.id))!.storage_path!;
    const orphans = [
      `${userId}/${randomUUID()}.csv`,
      // Conta que já não existe.
      `${randomUUID()}/${randomUUID()}.json`,
    ];
    for (const path of [...orphans, "outra-coisa/arquivo.txt"]) {
      await storage.upload(REPORTS_BUCKET, path, Buffer.from("x"), "text/csv");
    }
    await reports.purger.purgeOrphans();
    const paths = storage.paths(REPORTS_BUCKET);
    expect(paths).toEqual(expect.arrayContaining([kept, "outra-coisa/arquivo.txt"]));
    for (const path of orphans) expect(paths).not.toContain(path);
  });

  it("falha: tenta de novo enquanto há tentativas; na última, failed com o motivo", async () => {
    const userId = await users.create();
    const api = await as(userId);
    const created = (await api.post({ type: "portfolio", format: "csv" }).expect(202))
      .body as ExportBody;
    const upload = jest.spyOn(storage, "upload").mockRejectedValue(new Error("storage fora"));
    try {
      await expect(
        reports.generator.generate(userId, created.id, { finalAttempt: false }),
      ).rejects.toThrow("storage fora");
      expect((await statusOf(created.id))!.status).toBe("processing");
      expect(await reports.generate(userId, created.id)).toBe("failed");
    } finally {
      upload.mockRestore();
    }
    const failed = (await api.get(`/v1/reports/exports/${created.id}`).expect(200))
      .body as ExportBody;
    expect(failed).toMatchObject({
      status: "failed",
      error: expect.stringContaining("Tente pedir de novo"),
    });
    // Falho não conta no limite.
    await api.post({ type: "portfolio", format: "csv" }).expect(202);
    await api.post({ type: "portfolio", format: "csv" }).expect(202);
  });

  it("C3: purgeUser apaga os arquivos do usuário e só dele", async () => {
    const userId = await users.create();
    const other = await users.create();
    for (const id of [userId, other]) {
      const created = (await (await as(id)).post({ type: "portfolio", format: "csv" }).expect(202))
        .body as ExportBody;
      expect(await reports.generate(id, created.id)).toBe("ready");
    }
    await app.get(ReportsService).purgeUser(userId);
    const paths = storage.paths(REPORTS_BUCKET);
    expect(paths.filter((p) => p.startsWith(userId))).toEqual([]);
    expect(paths.filter((p) => p.startsWith(other))).toHaveLength(1);
  });

  it("exige login", async () => {
    await request(app.getHttpServer()).get("/v1/reports/exports").expect(401);
  });
});
