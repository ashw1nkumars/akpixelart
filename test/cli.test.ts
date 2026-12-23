import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { run, VERSION } from "../src/cli.js";
import { decodeGif } from "./gif/decode.js";

const FIXTURE = new URL("../fixtures/medium.json", import.meta.url).pathname;
const FAKE_TOKEN = "gh" + "p_" + "x".repeat(36);

function capture() {
  const out: string[] = [];
  const err: string[] = [];
  return {
    out,
    err,
    io: { out: (t: string) => out.push(t), err: (t: string) => err.push(t) },
  };
}

let dir: string;
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "akpixelart-cli-"));
});
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("cli", () => {
  it("prints usage with no arguments", async () => {
    const c = capture();
    expect(await run([], c.io, { env: {} })).toBe(0);
    expect(c.out.join("")).toContain("akpixelart render");
  });

  it("prints the version", async () => {
    const c = capture();
    expect(await run(["--version"], c.io, { env: {} })).toBe(0);
    expect(c.out.join("")).toBe(`${VERSION}\n`);
  });

  it("rejects unknown commands", async () => {
    const c = capture();
    expect(await run(["bogus"], c.io, { env: {} })).toBe(2);
    expect(c.err.join("")).toContain("unknown command: bogus");
  });
});

describe("akpixelart render", () => {
  it("renders the cosmos theme by default, as a looping GIF at the default scale", async () => {
    const out = join(dir, "nested", "medium.gif");
    const c = capture();
    expect(await run(["render", "--fixture", FIXTURE, "--out", out], c.io, { env: {} })).toBe(0);
    const bytes = readFileSync(out);
    const gif = decodeGif(bytes);
    expect([gif.width, gif.height]).toEqual([960, 600]);
    expect(gif.frames).toHaveLength(36);
    expect(gif.loops).toBe(0);
    expect(c.out.join("")).toContain(`(${bytes.length} bytes)`);
  });

  it("renders the cosmos theme and honours --thresholds", async () => {
    const a = join(dir, "cosmos-a.gif");
    const b = join(dir, "cosmos-b.gif");
    expect(await run(["render", "--fixture", FIXTURE, "--theme", "cosmos", "--out", a, "--scale", "1"], capture().io, { env: {} })).toBe(0);
    expect(await run(["render", "--fixture", FIXTURE, "--theme", "cosmos", "--thresholds", "1,2,3,4", "--out", b, "--scale", "1"], capture().io, { env: {} })).toBe(0);
    expect(readFileSync(a).equals(readFileSync(b))).toBe(false);
    const c = capture();
    expect(await run(["render", "--fixture", FIXTURE, "--theme", "cosmos", "--thresholds", "9,8", "--out", a], c.io, { env: {} })).toBe(1);
    expect(c.err.join("")).toContain("thresholds must be");
  });

  it("takes --ink and --background as hex colors", async () => {
    const out = join(dir, "colors.gif");
    expect(await run(["render", "--fixture", FIXTURE, "--ink", "#ffcc00", "--background", "112233", "--out", out, "--scale", "1"], capture().io, { env: {} })).toBe(0);
    const gif = decodeGif(readFileSync(out));
    expect(gif.frames).toHaveLength(36);
    const plain = join(dir, "plain.gif");
    await run(["render", "--fixture", FIXTURE, "--out", plain, "--scale", "1"], capture().io, { env: {} });
    expect(readFileSync(out).equals(readFileSync(plain))).toBe(false);
    const c = capture();
    expect(await run(["render", "--fixture", FIXTURE, "--ink", "red", "--out", out], c.io, { env: {} })).toBe(1);
    expect(c.err.join("")).toContain("ink must be a hex color");
  });

  it("rejects themes that no longer exist", async () => {
    const c = capture();
    expect(await run(["render", "--fixture", FIXTURE, "--theme", "bonsai", "--out", join(dir, "gone.gif")], c.io, { env: {} })).toBe(1);
    expect(c.err.join("")).toContain("choose one of: cosmos");
  });

  it("honours --scale", async () => {
    const out = join(dir, "small.gif");
    expect(await run(["render", "--fixture", FIXTURE, "--out", out, "--scale", "1"], capture().io, { env: {} })).toBe(0);
    const gif = decodeGif(readFileSync(out));
    expect([gif.width, gif.height]).toEqual([480, 300]);
  });

  it("renders the same bytes twice", async () => {
    const a = join(dir, "a.gif");
    const b = join(dir, "b.gif");
    await run(["render", "--fixture", FIXTURE, "--out", a, "--scale", "1"], capture().io, { env: {} });
    await run(["render", "--fixture", FIXTURE, "--out", b, "--scale", "1"], capture().io, { env: {} });
    expect(readFileSync(a).equals(readFileSync(b))).toBe(true);
  });

  it("rejects an unknown theme and lists the choices", async () => {
    const c = capture();
    const code = await run(["render", "--fixture", FIXTURE, "--theme", "nope", "--out", join(dir, "t.gif")], c.io, { env: {} });
    expect(code).toBe(1);
    expect(c.err.join("")).toContain("unknown theme");
    expect(c.err.join("")).toContain("cosmos");
  });

  it("asks for a user or a fixture", async () => {
    const c = capture();
    expect(await run(["render"], c.io, { env: {} })).toBe(2);
    expect(c.err.join("")).toContain("--user or --fixture");
  });

  it("rejects unknown flags and bad scales", async () => {
    expect(await run(["render", "--nope"], capture().io, { env: {} })).toBe(2);
    const c = capture();
    expect(await run(["render", "--fixture", FIXTURE, "--out", join(dir, "x.gif"), "--scale", "9"], c.io, { env: {} })).toBe(1);
    expect(c.err.join("")).toContain("scale must be");
  });

  it("reports a missing fixture file", async () => {
    const c = capture();
    expect(await run(["render", "--fixture", join(dir, "missing.json")], c.io, { env: {} })).toBe(1);
    expect(c.err.join("")).toContain("cannot read fixture");
  });

  it("needs a token for a live user and never prints it", async () => {
    const c = capture();
    expect(await run(["render", "--user", "someone", "--out", join(dir, "u.gif")], c.io, { env: {} })).toBe(1);
    expect(c.err.join("")).toContain("GITHUB_TOKEN");

    const fetchImpl = vi.fn(async () => new Response("{}", { status: 401 }));
    const d = capture();
    const code = await run(["render", "--user", "someone", "--out", join(dir, "u.gif")], d.io, {
      env: { GITHUB_TOKEN: FAKE_TOKEN },
      fetchImpl,
    });
    expect(code).toBe(1);
    expect(d.err.join("") + d.out.join("")).not.toContain(FAKE_TOKEN);
  });

  it("fetches a live user through the API client", async () => {
    const body = readFileSync(FIXTURE, "utf8");
    const fetchImpl = vi.fn(async () => new Response(body, { status: 200 }));
    const out = join(dir, "live.gif");
    const c = capture();
    const code = await run(["render", "--user", "steady-sky", "--out", out, "--scale", "1"], c.io, {
      env: { GITHUB_TOKEN: FAKE_TOKEN },
      fetchImpl,
    });
    expect(code).toBe(0);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(decodeGif(readFileSync(out)).width).toBe(480);
  });
});
