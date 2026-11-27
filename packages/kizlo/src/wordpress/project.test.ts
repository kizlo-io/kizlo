import { execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { expect, test } from "vitest"
import { generateWordPressModule } from "./generate"
import type { IntrospectionDocument, IntrospectionOperation } from "./introspection"
import { projectBrowserIntrospection } from "./project"

function operation(access?: IntrospectionOperation["access"], schema = "store.public"): IntrospectionOperation {
	return { method: "GET", ...(access ? { access } : {}), errors: [], input: {}, responses: { "200": { body: { $ref: schema } } } }
}

function document(): IntrospectionDocument {
	return {
		version: "1.2",
		hash: `sha256:${"0".repeat(64)}`,
		diagnostics: [],
		schemas: {
			"store.public": {
				type: "object",
				properties: { image: { $ref: "store.image" }, customer: { anyOf: [{ $ref: "store.customer" }, { type: "string" }] } },
			},
			"store.image": { type: "string" },
			"store.customer": { type: "object", $extends: "store.base", properties: { related: { $ref: "store.customer" } } },
			"store.base": { type: "object", properties: { id: { type: "integer" } } },
			"store.admin": { type: "object", properties: { secret: { type: "string" } } },
		},
		apis: {
			"store.products": {
				namespace: "kizlo/v1",
				paths: { "/products": { list: operation("public"), update: { ...operation("admin", "store.admin"), method: "POST" } } },
			},
			"store.cart": { namespace: "wc/store/v1", paths: { "/cart": { retrieve: operation("custom") } } },
			"store.account": { namespace: "kizlo/v1", paths: { "/account": { retrieve: operation("authenticated") } } },
			"store.unknown": { namespace: "kizlo/v1", paths: { "/unknown": { retrieve: operation() } } },
		},
	}
}

test("browser endpoint map excludes privileged and unclassified operations while preserving shared schemas", () => {
	const source = document()
	const browser = projectBrowserIntrospection(source)
	expect(browser.apis["store.products"]?.paths["/products"]).toHaveProperty("list")
	expect(browser.apis["store.products"]?.paths["/products"]).not.toHaveProperty("update")
	expect(browser.apis).toHaveProperty("store.account")
	expect(browser.apis["store.cart"]?.paths["/cart"]?.retrieve?.access).toBe("custom")
	expect(browser.apis).not.toHaveProperty("store.unknown")
	expect(browser.schemas).toBe(source.schemas)
	expect(source.apis["store.products"]?.paths["/products"]).toHaveProperty("update")
})

test("all schema definitions remain shared regardless of browser access", () => {
	expect(Object.keys(projectBrowserIntrospection(document()).schemas).sort()).toEqual([
		"store.admin",
		"store.base",
		"store.customer",
		"store.image",
		"store.public",
	])
})

test("both maps share one set of types and use the browser-safe runtime entry", () => {
	const generated = generateWordPressModule(document()).source
	expect(generated).toContain('import { wpEndpoint } from "kizlo/browser"')
	expect(generated).toContain("import type {")
	expect(generated).toContain("WordPressClientRegistry")
	expect(generated).toContain("BrowserClientRegistry")
	expect(generated.match(/export interface WP_StoreAdmin/g)).toHaveLength(1)
	const browser = generated.split("const browserEndpoints =")[1]?.split("export const browserIntrospection")[0]
	expect(browser).toContain('"/products"')
	expect(browser).not.toContain("update:")
	expect(browser).not.toContain('"/unknown"')
	expect(generated).toContain('"/unknown"')
})

test("browser bundles discard the unused server map from the shared module", () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kizlo-shared-maps-bundle-"))
	try {
		fs.writeFileSync(path.join(dir, "introspection.ts"), generateWordPressModule(document()).source)
		const entry = path.join(dir, "entry.ts")
		fs.writeFileSync(entry, 'export { browserIntrospection } from "./introspection"')
		const output = path.join(dir, "dist")
		execFileSync(
			"pnpm",
			[
				"exec",
				"tsdown",
				entry,
				"--no-config",
				"--platform",
				"browser",
				"--format",
				"esm",
				"--no-dts",
				"--external",
				"kizlo/browser",
				"--out-dir",
				output,
			],
			{
				cwd: fileURLToPath(new URL("../../", import.meta.url)),
				stdio: "pipe",
				timeout: 30_000,
			},
		)
		const bundle = fs
			.readdirSync(output)
			.filter((name) => name.endsWith(".js"))
			.map((name) => fs.readFileSync(path.join(output, name), "utf8"))
			.join("\n")
		expect(bundle).toContain('"/products"')
		expect(bundle).toContain('"/cart"')
		expect(bundle).not.toContain('"/unknown"')
		expect(bundle).not.toContain("serverIntrospection")
	} finally {
		fs.rmSync(dir, { recursive: true, force: true })
	}
})
