import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { build } from "tsdown"
import { expect, test } from "vitest"

const root = fileURLToPath(new URL("../", import.meta.url))

test.each(["woocommerce", "clerk", "kizlo"])("%s entry points keep browser and server modules separate", async (name) => {
	const cache = path.join(root, ".cache")
	fs.mkdirSync(cache, { recursive: true })
	const dir = fs.mkdtempSync(path.join(cache, "runtime-entry-"))
	try {
		for (const target of ["browser", "server"] as const) {
			const factory =
				name === "kizlo" ? `create${target === "browser" ? "Browser" : "Server"}Integration` : name === "clerk" ? "clerk" : "woocommerce"
			const entry = path.join(dir, `${target}.ts`)
			const options = name === "kizlo" ? '{ id: "feature" }' : ""
			const specifier = name === "kizlo" ? `kizlo/${target}` : `@kizlo/${name}/${target}`
			fs.writeFileSync(entry, `import { ${factory} } from "${specifier}"; export const integration = ${factory}(${options})`)
			const modules = new Set<string>()
			await build({
				config: false,
				tsconfig: false,
				entry,
				outDir: path.join(dir, target),
				platform: target === "browser" ? "browser" : "node",
				format: ["esm"],
				dts: false,
				noExternal: [/.*/],
				plugins: [
					{
						name: "runtime-boundary",
						moduleParsed({ id }) {
							modules.add(id)
						},
					},
				],
			})
			const opposite = target === "browser" ? "server" : "browser"
			const forbidden = [...modules].filter(
				(id) => /\/packages\/(?:kizlo|woocommerce|clerk)\//.test(id) && new RegExp(`/(?:src|dist)/${opposite}\\.[cm]?[jt]s$`).test(id),
			)
			expect([...modules].some((id) => id.endsWith(`/packages/${name}/dist/${target}.js`))).toBe(true)
			expect(forbidden).toEqual([])
			if (target === "server") {
				await expect(
					build({
						config: false,
						tsconfig: false,
						entry,
						outDir: path.join(dir, "invalid-browser"),
						platform: "browser",
						format: ["esm"],
						dts: false,
						noExternal: [/.*/],
					}),
				).rejects.toThrow(/not exported|cannot be imported|MISSING_EXPORT/)
				for (const condition of ["edge-light", "workerd"]) {
					await build({
						config: false,
						tsconfig: false,
						entry,
						outDir: path.join(dir, condition),
						platform: "browser",
						format: ["esm"],
						dts: false,
						noExternal: [/.*/],
						inputOptions: { resolve: { conditionNames: [condition, "browser", "import", "default"] } },
					})
				}
			}
		}
	} finally {
		fs.rmSync(dir, { recursive: true, force: true })
	}
})
