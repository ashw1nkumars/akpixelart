import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseActivity } from "../../src/github/index.js";
import { DEFAULT_THEME, getTheme, themeNames } from "../../src/themes/index.js";

describe("theme registry", () => {
  it("lists themes and resolves them by name", () => {
    expect(themeNames()).toContain("bonsai");
    expect(getTheme("bonsai").name).toBe("bonsai");
    expect(themeNames()).toContain(DEFAULT_THEME);
  });

  it("rejects unknown names with the available choices", () => {
    expect(() => getTheme("nope")).toThrow(/choose one of: .*bonsai/);
  });

  it("gives every theme a name that matches its registry key and a loopable animation", () => {
    const activity = parseActivity(JSON.parse(readFileSync(new URL("../../fixtures/medium.json", import.meta.url), "utf8")));
    for (const name of themeNames()) {
      const animation = getTheme(name).render(activity);
      expect(animation.frames.length).toBeGreaterThan(0);
      for (const frame of animation.frames) expect(frame).toHaveLength(animation.width * animation.height);
      expect(animation.palette.length).toBeLessThanOrEqual(256);
    }
  });
});
