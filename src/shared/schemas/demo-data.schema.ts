import { z } from "zod";

/** `GET`, `POST` e `DELETE /v1/me/demo-data`. */
export const demoDataStatusSchema = z.object({
  available: z
    .boolean()
    .describe("Se o ambiente oferece dados de exemplo (ALLOW_DEMO_DATA). Em produção, false"),
  seeded: z.boolean().describe("Se a conta está com os dados de exemplo agora"),
});
export type DemoDataStatus = z.output<typeof demoDataStatusSchema>;
