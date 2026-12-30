import { requiresTls } from "./database";

describe("conexão com o banco", () => {
  it.each([
    ["postgresql://u:p@127.0.0.1:54322/postgres", false],
    ["postgresql://u:p@localhost:5432/postgres", false],
    ["postgresql://u:p@[::1]:5432/postgres", false],
    ["postgresql://postgres.ref:p@aws-0-sa-east-1.pooler.supabase.com:5432/postgres", true],
    ["postgresql://postgres:p@db.ref.supabase.co:5432/postgres", true],
  ])("%s exige TLS: %s", (url, expected) => {
    expect(requiresTls(url)).toBe(expected);
  });
});
