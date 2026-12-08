import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";

export default defineConfig([
  ...nextVitals,
  // These existing exits intentionally perform a full page navigation.
  {
    files: ["app/ai-navi/DemoClient.tsx", "app/components/AuthShell.tsx", "app/components/Footer.tsx", "app/components/SignupForm.tsx", "app/plaza/page.tsx"],
    rules: { "@next/next/no-html-link-for-pages": "warn" },
  },
  globalIgnores([".worktrees/**", "backups/**", ".next/**", "generated/**", "unity/**", "public/unity/**", "test-results/**", "playwright-report/**"]),
]);
