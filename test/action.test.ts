import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { runAction } from "../src/action.js";
import { decodeGif } from "./gif/decode.js";

const FIXTURE = readFileSync(new URL("../fixtures/heavy.json", import.meta.url), "utf8");
const FAKE_TOKEN = "gh" + "p_" + "x".repeat(36);

let dir: string;
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "akpixelart-action-"));
});
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("runAction", () => {
  it("reads inputs, masks the token, writes the GIF and sets the output", async () => {
    const lines: string[] = [];
    const fetchImpl = vi.fn(async () => new Response(FIXTURE, { status: 200 }));
    const outputFile = join(dir, "github_output");
    const out = join(dir, "activity.gif");
    const code = await runAction(
      {
        INPUT_TOKEN: FAKE_TOKEN,
        INPUT_OUT: out,
        INPUT_SCALE: "1",
        GITHUB_REPOSITORY_OWNER: "heavy-hana",
        GITHUB_OUTPUT: outputFile,
      },
      (l) => lines.push(l),
      fetchImpl,
    );
    expect(code).toBe(0);
    expect(lines[0]).toBe(`::add-mask::${FAKE_TOKEN}`);
    expect(lines.slice(1).join("\n")).not.toContain(FAKE_TOKEN);
    expect(readFileSync(outputFile, "utf8")).toBe(`path=${out}\n`);
    expect(decodeGif(readFileSync(out)).frames).toHaveLength(36);
    const body = JSON.parse((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body as string) as {
      variables: { login: string };
    };
    expect(body.variables.login).toBe("heavy-hana");
  });

  it("passes the theme and thresholds inputs through", async () => {
    const fetchImpl = vi.fn(async () => new Response(FIXTURE, { status: 200 }));
    const base = { INPUT_USER: "heavy-hana", INPUT_TOKEN: FAKE_TOKEN, INPUT_SCALE: "1" };
    const inked = join(dir, "t-ink.gif");
    const hole = join(dir, "t-hole.gif");
    const plain = join(dir, "t-plain.gif");
    await runAction({ ...base, INPUT_INK: "#00ff88", INPUT_BACKGROUND: "#000000", INPUT_OUT: inked }, () => undefined, fetchImpl);
    expect(decodeGif(readFileSync(inked)).frames).toHaveLength(36);
    await runAction({ ...base, INPUT_THRESHOLDS: "10000,20000,30000,40000", INPUT_OUT: hole }, () => undefined, fetchImpl);
    await runAction({ ...base, INPUT_OUT: plain }, () => undefined, fetchImpl);
    expect(readFileSync(hole).equals(readFileSync(plain))).toBe(false);
    expect(readFileSync(inked).equals(readFileSync(plain))).toBe(false);
    const lines: string[] = [];
    expect(await runAction({ ...base, INPUT_THEME: "nope", INPUT_OUT: plain }, (l) => lines.push(l), fetchImpl)).toBe(1);
    expect(lines.join("\n")).toContain("unknown theme");
  });

  it("prefers the user input over the repository owner", async () => {
    const fetchImpl = vi.fn(async () => new Response(FIXTURE, { status: 200 }));
    await runAction(
      { INPUT_USER: "heavy-hana", INPUT_TOKEN: FAKE_TOKEN, INPUT_OUT: join(dir, "u.gif"), INPUT_SCALE: "1", GITHUB_REPOSITORY_OWNER: "other" },
      () => undefined,
      fetchImpl,
    );
    const body = JSON.parse((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body as string) as {
      variables: { login: string };
    };
    expect(body.variables.login).toBe("heavy-hana");
  });

  it("reports failures as an error annotation and a non-zero code", async () => {
    const lines: string[] = [];
    const code = await runAction({ INPUT_TOKEN: FAKE_TOKEN, INPUT_USER: "bad login!" }, (l) => lines.push(l));
    expect(code).toBe(1);
    expect(lines.some((l) => l.startsWith("::error::"))).toBe(true);
    expect(lines.join("\n")).not.toContain(`::error::${FAKE_TOKEN}`);
  });
});
