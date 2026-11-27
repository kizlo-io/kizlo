import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { tanstackStart } from "@tanstack/react-start/plugin/vite"
import viteReact from "@vitejs/plugin-react"
import { defineConfig, loadEnv } from "vite"

const root = fileURLToPath(new URL("../../", import.meta.url))
const sourceEntries = {
	kizlo: "packages/kizlo/src/index.ts",
	"kizlo/browser": "packages/kizlo/src/browser.ts",
	"kizlo/server": "packages/kizlo/src/server.ts",
	"kizlo/test": "packages/kizlo/src/test/index.ts",
	"kizlo/tanstack-start/react/server": "packages/kizlo/src/integrations/tanstack-start/react/server.ts",
	"kizlo/tanstack-start/server": "packages/kizlo/src/integrations/tanstack-start/server.ts",
	"@kizlo/woocommerce": "packages/woocommerce/src/index.ts",
	"@kizlo/woocommerce/browser": "packages/woocommerce/src/browser.ts",
	"@kizlo/woocommerce/server": "packages/woocommerce/src/server.ts",
	"@kizlo/clerk/browser": "packages/clerk/src/browser.ts",
	"@kizlo/clerk/server": "packages/clerk/src/server.ts",
	"@kizlo/shared": "packages/shared/src/index.ts",
}

export default defineConfig(({ mode }) => {
	const env = loadEnv(mode, fileURLToPath(new URL("./", import.meta.url)), "")
	let fixtureUrl = "http://localhost:8889"
	try {
		fixtureUrl = JSON.parse(readFileSync(new URL("../../.kizlo/test.json", import.meta.url), "utf8")).url
	} catch {
		// The UI can start before the local WordPress stack exists.
	}
	return {
		define: {
			"import.meta.env.VITE_KIZLO_WP_URL": JSON.stringify(env.PLAYGROUND_WP_URL || fixtureUrl),
		},
		environments: { client: { define: { "process.env": "{}" } } },
		optimizeDeps: { exclude: ["@kinde/tsr"] },
		ssr: { noExternal: ["@kinde/tsr"] },
		server: { allowedHosts: ["host.docker.internal"] },
		resolve: {
			// Resolve exact entry points to source so SDK edits hot-reload without publishing or rebuilding.
			alias: Object.entries(sourceEntries).map(([name, path]) => ({
				find: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`),
				replacement: `${root}${path}`,
			})),
		},
		plugins: [tanstackStart(), viteReact()],
	}
})
