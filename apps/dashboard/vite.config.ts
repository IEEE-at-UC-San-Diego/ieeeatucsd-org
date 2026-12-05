import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig, type PluginOption } from "vite";
import viteTsConfigPaths from "vite-tsconfig-paths";

const appRoot = fileURLToPath(new URL(".", import.meta.url));
const serverExternalPackages = [
	/^@tanstack\//,
	/^@tiptap\//,
	/^@orpc\//,
	/^prosemirror-/,
	"@convex-dev/react-query",
	"@logto/react",
	"@vitejs/plugin-react",
	"babel-plugin-react-compiler",
	"convex",
	"framer-motion",
	"googleapis",
	"heic2any",
	"imapflow",
	"lucide-react",
	"radix-ui",
	"react",
	"react-dom",
	"react-dom/server",
	"react/jsx-runtime",
	"recharts",
	"sonner",
	"vaul",
];

function shouldExternalizeServerPackage(id: string) {
	return serverExternalPackages.some((entry) =>
		typeof entry === "string"
			? id === entry || id.startsWith(`${entry}/`)
			: entry.test(id),
	);
}

const config = defineConfig({
	root: appRoot,
	server: {
		// Free ngrok hostnames rotate; the leading dot allows any subdomain.
		allowedHosts: [".ngrok-free.dev"],
	},
	resolve: {
		alias: {
			"@": fileURLToPath(new URL("./src", import.meta.url)),
		},
		dedupe: ["react", "react-dom"],
	},
	ssr: {
		// Keep React external in SSR builds so bundled routes and externalized
		// packages (radix-ui, convex, sonner, lucide-react, etc.) share the single
		// node_modules/react instance shipped by `pnpm deploy` in Docker. Bundling
		// React creates a second dispatcher and breaks SSR with invalid hook calls.
		noExternal: [/^@tanstack\//],
	},
	plugins: [
		devtools() as PluginOption,
		nitro({
			preset: "node-server",
			externals: {
				trace: false,
				external: serverExternalPackages,
			},
			rollupConfig: {
				external: shouldExternalizeServerPackage,
			},
		}) as PluginOption,
		// this is the plugin that enables path aliases
		viteTsConfigPaths({
			projects: ["./tsconfig.json"],
		}),
		tailwindcss(),
		tanstackStart(),
		viteReact({
			babel: {
				plugins: ["babel-plugin-react-compiler"],
			},
		}),
	],
});

export default config;
