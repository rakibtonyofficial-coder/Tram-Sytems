import path from "node:path";
import { defineConfig } from "vitest/config";

// Unit tests for pure business logic only (money maths, status
// rules, catalog shapes). Server modules that need a live Supabase
// session stay out of scope here; they are covered by the manual
// live-verification passes.
export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
