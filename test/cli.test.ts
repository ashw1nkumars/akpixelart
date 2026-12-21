import { describe, expect, it } from "vitest";
import { run, VERSION } from "../src/cli.js";

function capture() {
  const out: string[] = [];
  const err: string[] = [];
  return {
    out,
    err,
    io: { out: (t: string) => out.push(t), err: (t: string) => err.push(t) },
  };
}

describe("cli", () => {
  it("prints usage with no arguments", async () => {
    const c = capture();
    expect(await run([], c.io)).toBe(0);
    expect(c.out.join("")).toContain("akpixelart render");
  });

  it("prints the version", async () => {
    const c = capture();
    expect(await run(["--version"], c.io)).toBe(0);
    expect(c.out.join("")).toBe(`${VERSION}\n`);
  });

  it("rejects unknown commands", async () => {
    const c = capture();
    expect(await run(["bogus"], c.io)).toBe(2);
    expect(c.err.join("")).toContain("unknown command: bogus");
  });
});
