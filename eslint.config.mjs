import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "data/**",
    "treinamentoDoModelo/**",
    "notebooks/**",
    "docs/**",
    "**/.venv/**",
    "**/.agents/**",
    "**/.devin/**",
    "**/.claude/**",
    "**/.cursor/**",
    "api/database/prisma/generated/**",
    "api/database/prisma/migrations-v8/snapshots/**",
  ]),
]);

export default eslintConfig;
