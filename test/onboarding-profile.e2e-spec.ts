import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type { App } from "supertest/types";
import { INVESTOR_QUESTIONNAIRE as Q } from "@/shared/investor-profile";
import { type TestAuth, createTestApp, createUserFactory } from "./utils/test-app";

describe("onboarding e perfil de investidor (e2e)", () => {
  let app: INestApplication<App>;
  let auth: TestAuth;
  const users = createUserFactory();

  beforeAll(async () => {
    ({ app, auth } = await createTestApp());
  });

  afterAll(async () => {
    await app.close();
    await users.cleanup();
  });

  const as = async (userId: string) => {
    const authorization = `Bearer ${await auth.sign({ sub: userId })}`;
    const server = app.getHttpServer();
    return {
      get: (path: string) => request(server).get(path).set("Authorization", authorization),
      post: (path: string, body: object) =>
        request(server).post(path).set("Authorization", authorization).send(body),
      patch: (path: string, body: object) =>
        request(server).patch(path).set("Authorization", authorization).send(body),
    };
  };
  const answers = (index: number) =>
    Object.fromEntries(Q.questions.map((q) => [q.id, q.options[index]!.id]));

  it("onboarding: começa pendente, pula bancos e conclui assistentes", async () => {
    const api = await as(await users.create());

    const initial = await api.get("/v1/onboarding").expect(200);
    expect(initial.body.finished).toBe(false);
    const steps = initial.body.steps as { status: string }[];
    expect(steps.map((s) => s.status)).toEqual(["pending", "pending", "pending"]);

    const blocked = await api
      .patch("/v1/onboarding/steps/bank_connection", { status: "completed" })
      .expect(422);
    expect(blocked.body.error).toMatchObject({
      code: "VALIDATION_ERROR",
      message: expect.stringContaining("pular"),
    });

    await api.patch("/v1/onboarding/steps/bank_connection", { status: "skipped" }).expect(200);
    const after = await api
      .patch("/v1/onboarding/steps/assistants_and_channels", { status: "completed" })
      .expect(200);
    expect(after.body.steps).toEqual([
      { step: "bank_connection", status: "skipped", updatedAt: expect.any(String) },
      { step: "investor_profile", status: "pending", updatedAt: null },
      { step: "assistants_and_channels", status: "completed", updatedAt: expect.any(String) },
    ]);

    await api.patch("/v1/onboarding/steps/inexistente", { status: "skipped" }).expect(422);
  });

  it("perfil: questionário, envio, refazer e etapa concluída", async () => {
    const userId = await users.create();
    const api = await as(userId);

    const questionnaire = await api.get("/v1/investor-profile/questionnaire").expect(200);
    expect(questionnaire.body).toMatchObject({ version: Q.version, provisional: true });
    expect(questionnaire.body.questions).toHaveLength(6);

    expect((await api.get("/v1/investor-profile").expect(200)).body).toEqual({ profile: null });

    const first = await api
      .post("/v1/investor-profile", { questionnaireVersion: Q.version, answers: answers(0) })
      .expect(201);
    expect(first.body).toMatchObject({ profile: "conservative", score: 6 });
    expect(first.body.targetAllocation[0]).toEqual({
      assetClass: "fixed_income",
      label: "Renda fixa",
      targetPct: "80.00",
    });

    const redo = await api
      .post("/v1/investor-profile", { questionnaireVersion: Q.version, answers: answers(3) })
      .expect(201);
    expect(redo.body.profile).toBe("aggressive");

    const current = await api.get("/v1/investor-profile").expect(200);
    expect(current.body.profile).toMatchObject({ id: redo.body.id, profile: "aggressive" });

    const history = await users.sql`
      select profile from public.investor_profile_assessments where user_id = ${userId}
    `;
    expect(history).toHaveLength(2);

    const onboarding = await api.get("/v1/onboarding").expect(200);
    expect(onboarding.body.steps[1]).toMatchObject({
      step: "investor_profile",
      status: "completed",
    });
  });

  it("perfil: recusa versão velha, pergunta faltando e opção inválida", async () => {
    const api = await as(await users.create());
    const { horizon: _omit, ...missing } = answers(0);

    const response = await api
      .post("/v1/investor-profile", {
        questionnaireVersion: "velha",
        answers: { ...missing, goal: "nao-existe" },
      })
      .expect(422);
    const paths = (response.body.error.details.issues as { path: string }[]).map((i) => i.path);
    expect(paths).toEqual(
      expect.arrayContaining(["questionnaireVersion", "answers.horizon", "answers.goal"]),
    );
  });

  it("o histórico do perfil não pode ser alterado nem apagado pelo usuário", async () => {
    const userId = await users.create();
    const api = await as(userId);
    await api
      .post("/v1/investor-profile", { questionnaireVersion: Q.version, answers: answers(1) })
      .expect(201);

    const claims = JSON.stringify({ sub: userId, role: "authenticated" });
    for (const statement of [
      "update public.investor_profile_assessments set score = 99",
      "delete from public.investor_profile_assessments",
    ]) {
      await expect(
        users.sql.begin(async (tx) => {
          await tx`set local role authenticated`;
          await tx`select set_config('request.jwt.claims', ${claims}, true)`;
          await tx.unsafe(statement);
        }),
      ).rejects.toMatchObject({ code: "42501" });
    }
  });
});
