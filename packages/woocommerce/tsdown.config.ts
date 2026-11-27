import { defineConfig } from "tsdown"

export default defineConfig({
	format: ["esm"],
	entry: {
		browser: "src/browser.ts",
		server: "src/server.ts",
		"server.browser": "src/server.browser.ts",
		index: "src/index.ts",
		"checkout-validation": "src/checkout-validation.ts",
		test: "src/test/index.ts",
	},
	dts: { tsconfig: "tsconfig.build.json" },
})
