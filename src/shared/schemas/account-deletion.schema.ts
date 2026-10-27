import { z } from "zod";

/** Body de `DELETE /v1/me`: a confirmação explícita, para nunca apagar por engano. */
export const deleteAccountRequestSchema = z.strictObject({
  confirm: z.literal(true).describe("O usuário confirmou que quer apagar a conta e os dados"),
});
export type DeleteAccountRequest = z.output<typeof deleteAccountRequestSchema>;
