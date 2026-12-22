import { describe, expect, it } from "vitest";
import { parseHexColor } from "../../src/art/color.js";

describe("parseHexColor", () => {
  it("reads GitHub language colors and rejects junk", () => {
    expect(parseHexColor("#3178c6")).toEqual([49, 120, 198]);
    expect(parseHexColor("3178C6")).toEqual([49, 120, 198]);
    expect(parseHexColor("blue")).toBeNull();
  });
});
