import { resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { defineConfig } from "vitest/config"

const HERE = fileURLToPath(new URL(".", import.meta.url))
const REPO_ROOT = resolve(HERE, "../..")

// Aliases point every workspace import at source so tests run without a build.
// Update this list when adding a new internal package that tests need to reach.
const WORKSPACE_ALIASES: Record<string, string> = {
	"kizlo/browser": resolve(REPO_ROOT, "packages/kizlo/src/browser.ts"),
	"kizlo/server": resolve(REPO_ROOT, "packages/kizlo/src/server.ts"),
	kizlo: resolve(REPO_ROOT, "packages/kizlo/src/index.ts"),
	"@kizlo/clerk/browser": resolve(REPO_ROOT, "packages/clerk/src/browser.ts"),
	"@kizlo/clerk/server": resolve(REPO_ROOT, "packages/clerk/src/server.ts"),
	"@kizlo/clerk": resolve(REPO_ROOT, "packages/clerk/src/index.ts"),
	"@kizlo/cf7": resolve(REPO_ROOT, "packages/cf7/src/index.ts"),
	"@kizlo/woocommerce/browser": resolve(REPO_ROOT, "packages/woocommerce/src/browser.ts"),
	"@kizlo/woocommerce/server": resolve(REPO_ROOT, "packages/woocommerce/src/server.ts"),
	"@kizlo/woocommerce": resolve(REPO_ROOT, "packages/woocommerce/src/index.ts"),
	"@kizlo/shared": resolve(REPO_ROOT, "packages/shared/src/index.ts"),
}

export default defineConfig({
	test: {
		include: ["src/**/*.test.{ts,tsx}"],
		testTimeout: 15_000,
		// Seeding is an explicit CLI lifecycle now; tests only read the artifact
		// written by `kizlo test`, resolved relative to the root `kizlo.config.ts`.
		typecheck: {
			// Compile-time inference tests (`*.test-d.ts`) guard the public builder
			// surfaces so a refactor can't silently widen or collapse a type.
			enabled: true,
			include: ["src/**/*.test-d.ts"],
			tsconfig: "./tsconfig.json",
		},
	},
	resolve: { alias: WORKSPACE_ALIASES },
})
