import { defineConfig } from "tsdown"

export default defineConfig({
	format: ["esm"],
	entry: { index: "src/index.ts", browser: "src/browser.ts", server: "src/server.ts", "server.browser": "src/server.browser.ts" },
	outputOptions: { legalComments: "inline" },
	dts: { tsconfig: "tsconfig.build.json" },
})
