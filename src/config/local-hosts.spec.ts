import { isLocalUrl } from "./local-hosts";

describe("isLocalUrl", () => {
  it.each([
    ["postgresql://u:p@127.0.0.1:54322/postgres", true],
    ["postgresql://u:p@localhost:5432/postgres", true],
    ["postgresql://u:p@[::1]:5432/postgres", true],
    ["redis://localhost:6380", true],
    ["postgresql://postgres.ref:p@aws-0-sa-east-1.pooler.supabase.com:5432/postgres", false],
    ["https://localhost.exemplo.com", false],
  ])("%s é local: %s", (url, expected) => {
    expect(isLocalUrl(url)).toBe(expected);
  });
});
