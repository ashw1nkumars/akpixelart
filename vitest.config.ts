import { defineConfig } from "vitest/config";

// Rendering a 48 frame glyph field takes a second or two, more when tests run side by side.
export default defineConfig({ test: { testTimeout: 30_000 } });
