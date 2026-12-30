const UNIQUE_VIOLATION = "23505";

/** Se o erro é a violação deste índice ou restrição única (o Drizzle guarda o do driver em `cause`). */
export function isUniqueViolation(error: unknown, constraint: string): boolean {
  for (let current = error; current instanceof Object;) {
    const candidate = current as { code?: unknown; constraint_name?: unknown; cause?: unknown };
    if (candidate.code === UNIQUE_VIOLATION) return candidate.constraint_name === constraint;
    current = candidate.cause;
  }
  return false;
}
