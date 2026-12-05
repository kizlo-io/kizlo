import { defineConfig } from "vitest/config"

export default defineConfig({
	resolve: {
		alias: [
			{ find: "kizlo/server", replacement: new URL("../kizlo/src/server.ts", import.meta.url).pathname },
			{ find: "kizlo/browser", replacement: new URL("../kizlo/src/browser.ts", import.meta.url).pathname },
			{ find: "kizlo", replacement: new URL("../kizlo/src/index.ts", import.meta.url).pathname },
			{ find: "@kizlo/shared", replacement: new URL("../shared/src/index.ts", import.meta.url).pathname },
		],
	},
	test: {
		include: ["src/**/*.test.ts"],
		testTimeout: 15_000,
	},
})
