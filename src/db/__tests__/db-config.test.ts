import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

let normalizeDbUrl: typeof import("../index").normalizeDbUrl;
let normalizeAuthToken: typeof import("../index").normalizeAuthToken;

beforeAll(async () => {
  vi.stubEnv("DATABASE_URL", "file::memory:");
  vi.stubEnv("DATABASE_AUTH_TOKEN", "");
  ({ normalizeDbUrl, normalizeAuthToken } = await import("../index"));
});

afterAll(() => vi.unstubAllEnvs());

describe("normalizeDbUrl", () => {
  it.each([undefined, "", " \n\t "])("defaults %j to the local database file", (raw) => {
    expect(normalizeDbUrl(raw)).toBe("file:./data/roottrace.db");
  });

  it("strips surrounding quotes and whitespace", () => {
    expect(normalizeDbUrl(' \t" file:./data/custom.db "\n')).toBe("file:./data/custom.db");
  });

  it("adds libsql:// to a bare Turso hostname", () => {
    expect(normalizeDbUrl("roottrace-example.turso.io")).toBe("libsql://roottrace-example.turso.io");
  });

  it.each([
    "file:./data/custom.db",
    ":memory:",
    "https://roottrace-example.turso.io",
    "libsql://roottrace-example.turso.io",
  ])("preserves %s", (url) => {
    expect(normalizeDbUrl(url)).toBe(url);
  });
});

describe("normalizeAuthToken", () => {
  it.each([undefined, "", " \n\t "])("treats %j as absent", (raw) => {
    expect(normalizeAuthToken(raw)).toBeUndefined();
  });

  it.each([
    ["'example.token'", "example.token"],
    ["bEaReR example.token", "example.token"],
    [" exam\nple.\r\n to\tken ", "example.token"],
    [' \t" Bearer\n exam ple.token "\n', "example.token"],
  ])("normalizes %j", (raw, expected) => {
    expect(normalizeAuthToken(raw)).toBe(expected);
  });
});
