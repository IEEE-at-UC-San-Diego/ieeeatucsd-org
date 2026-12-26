import { defineConfig } from "vitest/config";

// Resolve the same aliases as the app without starting the SSR and dev server plugins.
export default defineConfig({
	resolve: { tsconfigPaths: true },
});
