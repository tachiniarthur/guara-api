export class NotImplementedError extends Error {
  constructor(integration: string, method: string) {
    super(`${integration}.${method}: não implementado`);
    this.name = "NotImplementedError";
  }
}
