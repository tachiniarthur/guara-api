import { z } from "zod";

const dependencyStatusSchema = z.enum(["up", "down"]);

export const healthResponseSchema = z.object({
  status: z.enum(["ok", "error"]),
  checks: z.object({ database: dependencyStatusSchema, redis: dependencyStatusSchema }),
});
export type HealthResponse = z.output<typeof healthResponseSchema>;
