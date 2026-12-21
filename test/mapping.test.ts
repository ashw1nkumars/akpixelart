import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseActivity } from "../src/github/index.js";
import { growthFor, parseHexColor, sceneFromActivity, spiritsFor } from "../src/mapping.js";

function fixture(name: string) {
  const body: unknown = JSON.parse(readFileSync(new URL(`../fixtures/${name}.json`, import.meta.url), "utf8"));
  return parseActivity(body);
}

describe("growthFor", () => {
  it("is zero for no activity and never above one", () => {
    expect(growthFor(0)).toBe(0);
    expect(growthFor(5000)).toBe(1);
    expect(growthFor(1_000_000)).toBe(1);
  });

  it("rises with contributions but flattens", () => {
    const values = [1, 10, 100, 1000, 3000].map(growthFor);
    for (let i = 1; i < values.length; i++) expect(values[i]!).toBeGreaterThan(values[i - 1]!);
    expect(growthFor(2000) - growthFor(1000)).toBeLessThan(growthFor(200) - growthFor(100) + 0.2);
  });
});

describe("spiritsFor", () => {
  it("adds one spirit each time the best streak doubles", () => {
    expect([0, 1, 2, 3, 4, 8, 15, 16, 134].map(spiritsFor)).toEqual([0, 0, 1, 1, 2, 3, 3, 4, 7]);
  });
});

describe("parseHexColor", () => {
  it("reads GitHub language colors and rejects junk", () => {
    expect(parseHexColor("#3178c6")).toEqual([49, 120, 198]);
    expect(parseHexColor("3178C6")).toEqual([49, 120, 198]);
    expect(parseHexColor("blue")).toBeNull();
  });
});

describe("sceneFromActivity", () => {
  it("maps a sparse, idle account to a small tree under an overcast sky", () => {
    const scene = sceneFromActivity(fixture("sparse"));
    expect(scene.weather).toBe("overcast");
    expect(scene.growth).toBeLessThan(0.35);
    expect(scene.blossoms).toBe(0);
    expect(scene.spirits).toBe(0);
    expect(scene.leafColors).toEqual([[53, 114, 165]]);
    expect(scene.seed).toBe("sparse-sam");
  });

  it("maps a medium account with a short live streak", () => {
    const scene = sceneFromActivity(fixture("medium"));
    expect(scene.weather).toBe("clear");
    expect(scene.blossoms).toBeCloseTo(6 / 30);
    expect(scene.spirits).toBe(3);
    expect(scene.leafColors).toHaveLength(3);
  });

  it("maps a heavy account to a full tree with many spirits", () => {
    const scene = sceneFromActivity(fixture("heavy"));
    expect(scene.growth).toBeGreaterThan(0.95);
    expect(scene.blossoms).toBe(1);
    expect(scene.spirits).toBe(7);
  });

  it("lowercases the seed so a login is one tree regardless of case", () => {
    const activity = fixture("medium");
    expect(sceneFromActivity({ ...activity, login: "Steady-Sky" }).seed).toBe("steady-sky");
  });
});
