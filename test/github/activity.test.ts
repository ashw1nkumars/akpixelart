import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { ActivityError, computeStreaks, fetchActivity, parseActivity, topLanguages } from "../../src/github/index.js";

function fixture(name: string): unknown {
  return JSON.parse(readFileSync(new URL(`../../fixtures/${name}.json`, import.meta.url), "utf8"));
}

// Assembled at runtime so no token-shaped string sits in the repository.
const FAKE_TOKEN = "gh" + "p_" + "x".repeat(36);

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

describe("parseActivity on synthetic fixtures", () => {
  it("reads a sparse account", () => {
    const a = parseActivity(fixture("sparse"));
    expect(a.login).toBe("sparse-sam");
    expect(a.days).toHaveLength(365);
    expect(a.total).toBe(28);
    expect(computeStreaks(a.days)).toEqual({ current: 0, best: 1, lastDayCount: 0, activeDays: 15 });
  });

  it("reads a medium account and merges languages across repositories", () => {
    const a = parseActivity(fixture("medium"));
    expect(a.total).toBe(981);
    expect(a.languages.map((l) => [l.name, l.size])).toEqual([
      ["TypeScript", 220000],
      ["JavaScript", 90000],
      ["CSS", 24000],
    ]);
    expect(a.languages[0]!.color).toBe("#3178c6");
    expect(computeStreaks(a.days).current).toBe(6);
  });

  it("reads a heavy account and limits to the top languages", () => {
    const a = parseActivity(fixture("heavy"));
    expect(a.total).toBe(4486);
    expect(computeStreaks(a.days)).toMatchObject({ current: 134, best: 134 });
    expect(topLanguages(a, 2).map((l) => l.name)).toEqual(["Rust", "Go"]);
  });

  it("sorts days oldest first even if the response is not", () => {
    const body = {
      data: {
        user: {
          login: "x",
          contributionsCollection: {
            contributionCalendar: {
              weeks: [
                { contributionDays: [{ date: "2025-01-02", contributionCount: 2 }] },
                { contributionDays: [{ date: "2025-01-01", contributionCount: 1 }] },
              ],
            },
          },
          repositories: { nodes: [{ languages: null }] },
        },
      },
    };
    const a = parseActivity(body);
    expect(a.days.map((d) => d.date)).toEqual(["2025-01-01", "2025-01-02"]);
    expect(a.languages).toEqual([]);
  });

  it("reports a missing user and GraphQL errors", () => {
    expect(() => parseActivity({ data: { user: null } })).toThrow("user not found");
    expect(() => parseActivity({ errors: [{ message: "boom" }] })).toThrow("boom");
  });

  it("rejects malformed bodies", () => {
    expect(() => parseActivity(null)).toThrow(ActivityError);
    expect(() => parseActivity({ data: { user: { login: "x", contributionsCollection: {} } } })).toThrow(ActivityError);
  });
});

describe("fetchActivity", () => {
  it("posts the query with the login and a bearer token", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(fixture("medium")));
    const a = await fetchActivity("steady-sky", { token: FAKE_TOKEN, fetchImpl });
    expect(a.login).toBe("steady-sky");
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.github.com/graphql");
    expect((init.headers as Record<string, string>).authorization).toBe(`Bearer ${FAKE_TOKEN}`);
    const sent = JSON.parse(init.body as string) as { query: string; variables: { login: string } };
    expect(sent.variables).toEqual({ login: "steady-sky" });
    expect(sent.query).toContain("contributionCalendar");
    expect(sent.query).toContain("languages");
  });

  it("fails clearly without a token or with a bad login, without calling the network", async () => {
    const fetchImpl = vi.fn();
    await expect(fetchActivity("someone", { token: undefined, fetchImpl })).rejects.toThrow("GITHUB_TOKEN");
    await expect(fetchActivity("bad login!", { token: FAKE_TOKEN, fetchImpl })).rejects.toThrow("valid GitHub login");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("never puts the token in an error message", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ message: "Bad credentials" }, 401));
    const error = await fetchActivity("someone", { token: FAKE_TOKEN, fetchImpl }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ActivityError);
    expect(String((error as Error).message)).toContain("401");
    expect(String((error as Error).message)).not.toContain(FAKE_TOKEN);
  });
});
