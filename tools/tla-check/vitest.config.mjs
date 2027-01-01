import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const dashboard = resolve(here, "../../apps/dashboard");
const skill = process.env.TLA_CHECK_SKILL;

// The tests sit outside apps/dashboard, so their bare imports have no
// node_modules above them. Resolve those as if the dashboard asked.
const resolveFromDashboard = {
  name: "resolve-from-dashboard",
  enforce: "pre",
  resolveId(source, importer) {
    const ours = importer?.startsWith(skill) || importer?.startsWith(here);
    if (!ours || /^[./]/.test(source) || source.startsWith("@/")) return null;
    return this.resolve(source, join(dashboard, "package.json"), { skipSelf: true });
  },
};

export default {
  root: dashboard,
  plugins: [resolveFromDashboard],
  resolve: {
    alias: {
      "@": join(dashboard, "src"),
      "@convex": join(dashboard, "convex"),
    },
  },
  oxc: { jsx: { runtime: "automatic" } },
  server: { fs: { strict: false } },
  test: {
    dir: skill,
    include: ["real-code.test.{ts,tsx}"],
    reporters: ["verbose"],
    silent: "passed-only",
  },
};
