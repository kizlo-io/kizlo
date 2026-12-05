import { execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import ts from "typescript"
import { expect, test } from "vitest"
import { generateWordPressClient, generateWordPressModule } from "./generate"
import type { IntrospectionDocument, IntrospectionSchema } from "./introspection"

const KIZLO_TYPES = fileURLToPath(new URL("../../dist/index.d.ts", import.meta.url))
const WOOCOMMERCE_TYPES = fileURLToPath(new URL("../../../woocommerce/dist/index.d.ts", import.meta.url))

function itemSchema(field: string): IntrospectionSchema {
	return {
		type: "object",
		properties: {
			kizlo: {
				type: "object",
				required: true,
				properties: {
					custom: {
						type: "object",
						required: true,
						properties: { [field]: { type: "string", required: true } },
					},
				},
			},
		},
	}
}

function introspection(prefix: string): IntrospectionDocument {
	const document: IntrospectionDocument = {
		version: "1.2",
		hash: `sha256:${prefix.padEnd(64, "0")}`,
		schemas: {
			"woocommerce.additional-fields.address.read": {
				type: "object",
				properties: { [`${prefix}/reference`]: { type: "string" } },
				additionalProperties: false,
			},
			"woocommerce.additional-fields.address.write": {
				type: "object",
				properties: { [`${prefix}/reference`]: { type: "string", required: true } },
				additionalProperties: false,
			},
			"woocommerce.additional-fields.contact.read": {
				type: "object",
				properties: { [`${prefix}/opt-in`]: { type: "boolean" } },
				additionalProperties: false,
			},
			"woocommerce.additional-fields.checkout.read": {
				type: "object",
				properties: {
					[`${prefix}/opt-in`]: { type: "boolean" },
					[`${prefix}/slot`]: { type: "string", enum: ["", "morning", "afternoon"] },
				},
				additionalProperties: false,
			},
			"woocommerce.additional-fields.checkout.write": {
				type: "object",
				properties: {
					[`${prefix}/opt-in`]: { type: "boolean" },
					[`${prefix}/slot`]: { type: "string", enum: ["", "morning", "afternoon"] },
				},
				additionalProperties: false,
			},
			"acme.empty": { type: "object", additionalProperties: false },
			"acme.reference": { $ref: "woocommerce.additional-fields.contact.read" },
			"kizlo.post-types.page.item": itemSchema(`${prefix}Page`),
			"kizlo.post-types.post.item": itemSchema(`${prefix}Post`),
			"kizlo.post-types.product.item": itemSchema(`${prefix}Product`),
			"kizlo.taxonomies.category.item": itemSchema(`${prefix}Category`),
			"kizlo.taxonomies.post_tag.item": itemSchema(`${prefix}Tag`),
		},
		apis: {
			"kizlo.post-types.post": {
				namespace: "kizlo/v1",
				paths: {
					"/post-types/post/{identifier}": {
						retrieve: {
							method: "GET",
							errors: ["rest_not_found"],
							input: {
								params: {
									type: "object",
									properties: { identifier: { type: "string", required: true } },
								},
							},
							responses: {
								"200": { content_type: "application/json", body: { $ref: "kizlo.post-types.post.item" } },
								"404": { content_type: "application/json", body: { type: "object" } },
							},
						},
					},
				},
			},
		},
		events: { "post.updated": { data: { type: "object", properties: { post_id: { type: "integer", required: true } } } } },
		diagnostics: [],
	}

	// Final models retain the same registered data without an SDK response wrapper.
	for (const [path, field] of [
		["post", "Post"],
		["page", "Page"],
		["taxonomies.category", "Category"],
		["taxonomies.post_tag", "Tag"],
	]) {
		const custom: IntrospectionSchema = {
			type: "object",
			required: true,
			properties: { [`${prefix}${field}`]: { type: "string", required: true } },
		}
		document.apis[`kizlo.content.${path}`] = {
			namespace: "kizlo/v1",
			paths: {
				[`/content/${path}/{identifier}`]: {
					retrieve: {
						method: "GET",
						errors: [],
						input: {},
						responses: { "200": { content_type: "application/json", body: { type: "object", properties: { custom } } } },
					},
				},
			},
		}
	}

	document.schemas["woocommerce.final.product"] = {
		type: "object",
		properties: { custom: { type: "object", required: true, properties: { [`${prefix}Product`]: { type: "string", required: true } } } },
	}
	const address: IntrospectionSchema = {
		type: "object",
		required: true,
		properties: {
			additional_fields: {
				$extends: "woocommerce.additional-fields.address.read",
				type: "object",
				required: true,
				additionalProperties: { oneOf: [{ type: "string" }, { type: "boolean" }] },
			},
		},
	}
	document.schemas["woocommerce.final.cart"] = {
		type: "object",
		properties: {
			billing_address: { ...address, properties: { ...address.properties, tax_id: { type: "string", required: true } } },
			shipping_address: address,
		},
	}
	for (const model of ["checkout", "order"])
		document.schemas[`woocommerce.final.${model}`] = {
			type: "object",
			properties: { additional_fields: { $ref: "woocommerce.additional-fields.checkout.read", required: true } },
		}
	return document
}

function usage(prefix: string): string {
	return `import type { Category, Page, Post, Tag, WP_Schema, WP_EndpointInput, WP_EndpointResult } from "kizlo"
 import type { Product, Cart, Checkout, UpdateCartAddressInput, UpdateCheckoutInput, ConfirmCheckoutInput, RetryCheckoutInput, Order } from "@kizlo/woocommerce"
 import { createServerClient } from "kizlo/server"
 import { serverIntrospection as introspection } from "./introspection"
 type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false
 type Assert<T extends true> = T
 type IsAny<T> = 0 extends 1 & T ? true : false
 const client = createServerClient({ serverIntrospection: introspection, credentials: { url: "https://wp.example", username: "a", password: "b" } })
 type Retrieve = typeof client.kizlo.post_types.post.retrieve
 type Input = Assert<Equal<Parameters<Retrieve>[0], { params: { identifier: string } }>>
 type Result = Assert<Equal<Awaited<ReturnType<Retrieve>>, WP_EndpointResult<"kizlo.post_types.post.retrieve">>>
 // @ts-expect-error identifiers are strings
 client.kizlo.post_types.post.retrieve({ params: { identifier: 7 } })
 // @ts-expect-error unknown namespaces are never accepted
 client.future
 type PostFields = Assert<Equal<NonNullable<Post["custom"]>, { ${prefix}Post: string }>>
 type PageFields = Assert<Equal<NonNullable<Page["custom"]>, { ${prefix}Page: string }>>
 type CategoryFields = Assert<Equal<Category["custom"], { ${prefix}Category: string }>>
 type TagFields = Assert<Equal<Tag["custom"], { ${prefix}Tag: string }>>
 type ProductFields = Assert<Equal<Product["custom"], { ${prefix}Product: string }>>
 type NotAny = Assert<Equal<IsAny<Post["custom"]>, false>>
 type Named = Assert<Equal<WP_Schema<"acme.reference">, { "${prefix}/opt-in"?: boolean }>>
 const empty: WP_Schema<"acme.empty"> = {}
 // @ts-expect-error closed empty schemas reject invented fields
 const invented: WP_Schema<"acme.empty"> = { invented: true }
 type Address = Assert<Equal<Cart["billing_address"]["additional_fields"]["${prefix}/reference"], string | undefined>>
 type Shipping = Assert<Equal<Cart["shipping_address"]["additional_fields"]["${prefix}/reference"], string | undefined>>
 type Contact = Assert<Equal<Checkout["additional_fields"]["${prefix}/opt-in"], boolean | undefined>>
 type Slot = Assert<Equal<Order["additional_fields"]["${prefix}/slot"], "" | "morning" | "afternoon" | undefined>>
 const update: UpdateCheckoutInput = { additional_fields: { "${prefix}/opt-in": false, "${prefix}/slot": "" } }
 // @ts-expect-error checkbox fields reject strings
 const wrongType: UpdateCheckoutInput = { additional_fields: { "${prefix}/opt-in": "false" } }
 // @ts-expect-error registered enum is preserved
 const wrongSlot: UpdateCheckoutInput = { additional_fields: { "${prefix}/slot": "evening" } }
 // @ts-expect-error native billing projection rejects a duplicate raw tax ID
 const duplicate: UpdateCartAddressInput = { billing_address: { tax_id: "GB", additional_fields: { "kizlo/tax-id": "GB" } } }
 const confirm: ConfirmCheckoutInput["additional_fields"] = { "${prefix}/opt-in": false }
 const retry: RetryCheckoutInput["additional_fields"] = { "${prefix}/slot": "morning" }
 `
}

function compile(dir: string, entries: readonly string[] = ["introspection.ts", "usage.ts"], overrides: ts.CompilerOptions = {}): string[] {
	const options: ts.CompilerOptions = {
		baseUrl: dir,
		lib: ["lib.es2022.d.ts", "lib.dom.d.ts"],
		module: ts.ModuleKind.ESNext,
		moduleResolution: ts.ModuleResolutionKind.Bundler,
		noEmit: true,
		paths: {
			"@kizlo/woocommerce": [WOOCOMMERCE_TYPES],
			"@kizlo/woocommerce/browser": [fileURLToPath(new URL("../../../woocommerce/dist/browser.d.ts", import.meta.url))],
			"@kizlo/woocommerce/server": [fileURLToPath(new URL("../../../woocommerce/dist/server.d.ts", import.meta.url))],
			kizlo: [KIZLO_TYPES],
			"kizlo/server": [fileURLToPath(new URL("../../dist/server.d.ts", import.meta.url))],
			"kizlo/browser": [fileURLToPath(new URL("../../dist/browser.d.ts", import.meta.url))],
			"kizlo/astro/server": [fileURLToPath(new URL("../../dist/astro/server.d.ts", import.meta.url))],
			"kizlo/nextjs/server": [fileURLToPath(new URL("../../dist/nextjs/server.d.ts", import.meta.url))],
			"kizlo/tanstack-start/cloudflare": [fileURLToPath(new URL("../../dist/tanstack-start/cloudflare.d.ts", import.meta.url))],
			"kizlo/tanstack-start/server": [fileURLToPath(new URL("../../dist/tanstack-start/server.d.ts", import.meta.url))],
			"kizlo/tanstack-start/solid/server": [fileURLToPath(new URL("../../dist/tanstack-start/solid/server.d.ts", import.meta.url))],
			"kizlo/tanstack-start/react/server": [fileURLToPath(new URL("../../dist/tanstack-start/react/server.d.ts", import.meta.url))],
			"@tanstack/react-start": [fileURLToPath(new URL("../../node_modules/@tanstack/react-start/dist/esm/index.d.ts", import.meta.url))],
		},
		resolveJsonModule: true,
		skipLibCheck: true,
		strict: true,
		target: ts.ScriptTarget.ES2022,
	}
	Object.assign(options, overrides)
	const files = entries.map((entry) => path.join(dir, entry))
	const program = ts.createProgram(files, options)
	return ts
		.getPreEmitDiagnostics(program)
		.map((diagnostic) => `${diagnostic.code}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n")}`)
}

test("published declarations retain generated registries across regeneration", () => {
	expect(fs.existsSync(KIZLO_TYPES)).toBe(true)
	expect(fs.existsSync(WOOCOMMERCE_TYPES)).toBe(true)

	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kizlo-declaration-consumer-"))
	try {
		fs.writeFileSync(path.join(dir, "introspection.ts"), generateWordPressClient(introspection("initial")))
		fs.writeFileSync(path.join(dir, "usage.ts"), usage("initial"))
		expect(compile(dir)).toEqual([])

		// Simulate a schema change in the consuming app. Only its generated module and call-site
		// expectations change; both packages remain on the declarations built before this test.
		fs.writeFileSync(path.join(dir, "introspection.ts"), generateWordPressClient(introspection("updated")))
		fs.writeFileSync(path.join(dir, "usage.ts"), usage("updated"))
		expect(compile(dir)).toEqual([])
	} finally {
		fs.rmSync(dir, { force: true, recursive: true })
	}
}, 30_000)

test("empty registered buckets keep scalar reads and reject invented literal writes", () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kizlo-empty-fields-consumer-"))
	try {
		const document = introspection("empty")
		for (const id of Object.keys(document.schemas)) {
			if (id.startsWith("woocommerce.additional-fields."))
				document.schemas[id] = { type: "object", properties: {}, additionalProperties: false }
		}
		fs.writeFileSync(path.join(dir, "introspection.ts"), generateWordPressClient(document))
		fs.writeFileSync(
			path.join(dir, "usage.ts"),
			`import type { Cart, UpdateCartAddressInput, UpdateCheckoutInput } from "@kizlo/woocommerce"
		import type { WP_Schema } from "kizlo"
		import "./introspection"
		const empty: WP_Schema<"woocommerce.additional-fields.address.read"> = {}
		const update: UpdateCartAddressInput = { billing_address: { additional_fields: {} } }
		const checkout: UpdateCheckoutInput = { additional_fields: {} }
		declare const cart: Cart
		const dynamic: string | boolean | undefined = cart.billing_address.additional_fields["future/field"]
		// @ts-expect-error a present empty registry has no registered write keys
		const invented: UpdateCartAddressInput = { shipping_address: { additional_fields: { "future/field": true } } }
		// @ts-expect-error projecting an empty billing registry must not invent writable fields
		const inventedBilling: UpdateCartAddressInput = { billing_address: { additional_fields: { "future/field": true } } }
		export { empty, update, checkout, dynamic, invented, inventedBilling }`,
		)
		expect(compile(dir)).toEqual([])
	} finally {
		fs.rmSync(dir, { force: true, recursive: true })
	}
}, 30_000)

const BILLING_FIELDS_USAGE = `import { type Cart, type CartBillingAddressInput, CartBillingAddressSubmission, type UpdateCartAddressInput, type ConfirmCheckoutInput, type RetryCheckoutInput, type CheckoutBillingAddressInput, type CheckoutShippingAddressInput } from "@kizlo/woocommerce"
	import type { WP_Schema } from "kizlo"
	import "./introspection"

	type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false
	type Assert<T extends true> = T
	type ConfirmFields = ConfirmCheckoutInput["billing_address"]["additional_fields"]
	type RetryFields = RetryCheckoutInput["billing_address"]["additional_fields"]
	type ConfirmAlias = Assert<Equal<ConfirmFields, ConfirmCheckoutInput["billing_address"]["additional_fields"]>>
	type RetryAlias = Assert<Equal<RetryFields, RetryCheckoutInput["billing_address"]["additional_fields"]>>
	type AddressAlias = Assert<Equal<ConfirmFields, CartBillingAddressInput["additional_fields"]>>
	type SchemaInput = Assert<Equal<ConfirmFields, typeof CartBillingAddressSubmission["_input"]["additional_fields"]>>
	const partialBilling: CheckoutBillingAddressInput = { additional_fields: { "billing/choice": "home", "billing/flag": false } }
	const partialShipping: CheckoutShippingAddressInput = { city: "London", additional_fields: { "billing/choice": "office", "kizlo/tax-id": "excluded" } }
	const partialConfirm: ConfirmCheckoutInput = { billing_address: partialBilling, shipping_address: partialShipping, payment_method: "bacs" }
	const partialRetry: RetryCheckoutInput = { billing_address: partialBilling, payment_method: "bacs", key: "key", order_id: 42 }
	const inferredConfirm: ConfirmCheckoutInput = partialConfirm
	const inferredRetry: RetryCheckoutInput = partialRetry
	// @ts-expect-error a partial core address still requires registered answers
	const missingAnswer: CheckoutBillingAddressInput = { additional_fields: {} }
	// @ts-expect-error a supplied shipping address retains registered requirements
	const missingShippingAnswer: CheckoutShippingAddressInput = { additional_fields: {} }
	// @ts-expect-error billing remains required on confirmation
	const missingBilling: ConfirmCheckoutInput = { payment_method: "bacs" }
	// @ts-expect-error billing remains required on retry
	const missingRetryBilling: RetryCheckoutInput = { payment_method: "bacs", key: "key", order_id: 42 }
	type RequiredChoice = Assert<Equal<ConfirmFields["billing/choice"], "home" | "office">>
	type OptionalFlag = Assert<Equal<ConfirmFields["billing/flag"], boolean | undefined>>
	type ReadChoice = Assert<Equal<Cart["billing_address"]["additional_fields"]["billing/choice"], "" | "home" | "office" | undefined>>
	type ReadFlag = Assert<Equal<Cart["billing_address"]["additional_fields"]["billing/flag"], boolean | undefined>>
	type RawTaxId = Assert<Equal<WP_Schema<"woocommerce.additional-fields.address.write">["kizlo/tax-id"], string>>
	type ProjectedTaxId = Assert<Equal<ConfirmFields["kizlo/tax-id"], undefined>>
	type NativeTaxId = Assert<Equal<Cart["billing_address"]["tax_id"], string>>

	const confirmation: ConfirmFields = { "billing/choice": "home", "billing/flag": false }
	const retry: RetryFields = { "billing/choice": "office" }
	const partial: UpdateCartAddressInput = { billing_address: { additional_fields: {} } }
	const partialFlag: UpdateCartAddressInput = { billing_address: { tax_id: "", additional_fields: { "billing/flag": false } } }
	// @ts-expect-error confirmation must retain the registered required answer
	const missingConfirm: ConfirmFields = {}
	// @ts-expect-error retry must retain the registered required answer
	const missingRetry: RetryFields = {}
	// @ts-expect-error confirmation must retain the registered enum
	const invalidConfirm: ConfirmFields = { "billing/choice": "warehouse" }
	// @ts-expect-error retry must retain the registered enum
	const invalidRetry: RetryFields = { "billing/choice": "warehouse" }
	// @ts-expect-error a required select excludes the editable empty placeholder
	const placeholder: ConfirmFields = { "billing/choice": "" }
	// @ts-expect-error named checkbox types survive an open scalar index
	const invalidFlag: ConfirmFields = { "billing/choice": "home", "billing/flag": "false" }
	// @ts-expect-error partial updates retain named enum types
	const invalidPartial: UpdateCartAddressInput = { billing_address: { additional_fields: { "billing/choice": "warehouse" } } }
	// @ts-expect-error partial updates retain named checkbox types
	const invalidPartialFlag: UpdateCartAddressInput = { billing_address: { additional_fields: { "billing/flag": "false" } } }
	// @ts-expect-error raw Tax ID remains forbidden alongside valid required answers
	const duplicate: ConfirmFields = { "billing/choice": "home", "kizlo/tax-id": "GB" }
	// @ts-expect-error retry keeps the same native-only projection
	const duplicateRetry: RetryFields = { "billing/choice": "office", "kizlo/tax-id": "GB" }
	// @ts-expect-error partial updates also reject a raw projected key
	const duplicatePartial: UpdateCartAddressInput = { billing_address: { additional_fields: { "kizlo/tax-id": "GB" } } }

	type ShippingFields = NonNullable<ConfirmCheckoutInput["shipping_address"]>["additional_fields"]
	type ShippingChoice = Assert<Equal<ShippingFields["billing/choice"], "home" | "office">>
	type CheckoutFlag = Assert<Equal<NonNullable<ConfirmCheckoutInput["additional_fields"]>["billing/opt-in"], boolean | undefined>>
	declare const cart: Cart
	const unknownRead: string | boolean | undefined = cart.billing_address.additional_fields["future/field"]
`

test.each(["closed", "indexed"] as const)(
	"published billing declarations preserve %s registered field contracts",
	(registration) => {
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kizlo-billing-fields-consumer-"))
		try {
			const document = introspection("billing")
			for (const mode of ["read", "write"] as const) {
				document.schemas[`woocommerce.additional-fields.address.${mode}`] = {
					type: "object",
					properties: {
						"billing/choice": {
							type: "string",
							enum: mode === "write" ? ["home", "office"] : ["", "home", "office"],
							required: mode === "write",
						},
						"billing/flag": { type: "boolean" },
						"kizlo/tax-id": { type: "string", required: mode === "write" },
					},
					additionalProperties: registration === "indexed" ? { anyOf: [{ type: "string" }, { type: "boolean" }] } : false,
				}
			}
			fs.writeFileSync(path.join(dir, "introspection.ts"), generateWordPressClient(document))
			fs.writeFileSync(path.join(dir, "usage.ts"), BILLING_FIELDS_USAGE)
			expect(compile(dir)).toEqual([])
		} finally {
			fs.rmSync(dir, { force: true, recursive: true })
		}
	},
	30_000,
)

test("published declarations expose trusted client IP configuration", () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kizlo-client-ip-consumer-"))
	try {
		fs.copyFileSync(fileURLToPath(new URL("../../../../introspection.ts", import.meta.url)), path.join(dir, "introspection.ts"))
		fs.writeFileSync(
			path.join(dir, "usage.ts"),
			`
			import { createGeoAdapter, geoCloudflareNext, geoVercelNext, WordPressTransport } from "kizlo/server"
			import { toNextJsHandler } from "kizlo/nextjs/server"
   import { toAstroHandler } from "kizlo/astro/server"
   import { createApiHandlers } from "kizlo/tanstack-start/server"
			import { createCdnHeaders, geoCloudflare, revalidateTag, revalidateUrl, withCloudflare, revalidator } from "kizlo/tanstack-start/cloudflare"
			import * as cloudflareApi from "kizlo/tanstack-start/cloudflare"
import { eventIntrospection } from "./introspection"
			import { matchMiddleware } from "kizlo/tanstack-start/react/server"
			import { createMiddleware, createStart } from "@tanstack/react-start"
			const coreHandler = async (_request: Request) => new Response(null)
   const { GET, POST, PUT, PATCH, DELETE, OPTIONS, HEAD } = toNextJsHandler(coreHandler)
   const astroRoute: (context: { request: Request; params: Record<string, string> }) => Response | Promise<Response> = toAstroHandler(coreHandler)
   const startRoute: (context: { request: Request; params: Record<string, string> }) => Response | Promise<Response> = createApiHandlers(coreHandler).POST
   // @ts-expect-error Astro wrapper requires a Request/Response handler
   toAstroHandler(async (_request: Request) => "invalid")
   // @ts-expect-error Start wrapper requires a Request/Response handler
   createApiHandlers(async (_request: Request) => "invalid")
            const nextRoute: (request: Request, route: { params: Promise<{ rest: string[] }> }) => Response | Promise<Response> = GET
            // @ts-expect-error the adapter requires a Request/Response handler
            toNextJsHandler(async (_request: Request) => "invalid")
			const startWorker = withCloudflare({
                fetch(_request: Request, options: { context: { env: { SITE: string }; executionCtx: { waitUntil(p: Promise<unknown>): void } } }) {
                    return new Response(options.context.env.SITE)
                },
            })
            startWorker.fetch(new Request("https://app.example"), { SITE: "store" }, { waitUntil: () => {} })
            // @ts-expect-error preserve the Start worker binding types
            startWorker.fetch(new Request("https://app.example"), { SITE: 1 }, { waitUntil: () => {} })
			revalidator({
                eventIntrospection,
                post_types: { guide: { resourceTag: (id) => "guide:" + id, collectionTags: (data) => (data.affected_terms.topic ?? []).map((id) => "topic:" + id) } },
                taxonomies: { topic: { resourceTag: (id) => "topic:" + id, collectionTags: (id, data) => ["topic:" + id + ":" + data.taxonomy] } },
                settings: {
                    "settings.taxonomy.updated": (event) => [event.data.key],
                    "settings.brand.updated": (event) => {
                        const value: null = event.data
                        return ["brand"]
                    },
                },
            })
            // @ts-expect-error callback tag results must be strings
            revalidator({ eventIntrospection, post_types: { product: { resourceTag: () => 4 } } })
            // @ts-expect-error revalidation is synchronous selection before provider effects
            revalidator({ eventIntrospection, post_types: { product: { resourceTag: async () => "tag" } } })
            // @ts-expect-error removed provider import has no deprecated alias
            import type * as oldProvider from "kizlo/tanstack-start/react/cloudflare"
            const publicHeaders: Record<string, string> = createCdnHeaders({ maxAge: 60, tags: ["catalog"] })
			const middleware = createMiddleware().server(({ next }) => next({ context: { userId: "alice" } }))
			const selected = matchMiddleware(middleware, ["/account(.*)", "/_serverFn/(.*)"])
			const start = createStart(() => ({ requestMiddleware: [selected] }))
			// @ts-expect-error middleware matching uses path patterns rather than include/exclude objects
			matchMiddleware(middleware, { exclude: ["/"] })
			const policy: Record<string, string> = createCdnHeaders({ maxAge: "1 hour", tags: ["catalog"], vary: ["Accept-Language"] as const })
			const urlRevalidation: Promise<void> = revalidateUrl("/collections")
			revalidateUrl(new URL("https://app.example/collections?page=2"))
			const tagRevalidation: Promise<void> = revalidateTag("catalog")
			// @ts-expect-error tags are revalidated by name, not a selector object
			revalidateTag({ tags: ["catalog"] })
			// @ts-expect-error Vary accepts header names as an array
			createCdnHeaders({ maxAge: 60, vary: "Accept" })
			// @ts-expect-error the CDN namespace has been removed
			cloudflareApi.cdn
			// @ts-expect-error use createCdnHeaders
			cloudflareApi.cdnHeaders
			// @ts-expect-error use withCloudflare
			cloudflareApi.withTanstackStart
			// @ts-expect-error the old selector type has been removed
			type LegacyTargets = cloudflareApi.CdnTargets
			// @ts-expect-error duration strings use explicit units
			createCdnHeaders({ maxAge: "forever" })
			geoCloudflare().getConnInfo(null)

			new WordPressTransport({ credentials: { url: "https://wp.example", username: "admin", password: "secret" }, getClientIp: () => "2001:db8::1" })
			// @ts-expect-error geo adapters return connection info rather than just an IP
			createGeoAdapter({ getConnInfo: () => "203.0.113.1" })
		`,
		)
		expect(compile(dir, ["usage.ts"])).toEqual([])
	} finally {
		fs.rmSync(dir, { force: true, recursive: true })
	}
})

test("published browser entry imports without Node or framework dependencies", () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kizlo-browser-import-"))
	try {
		const loader = path.join(dir, "loader.mjs")
		fs.writeFileSync(
			loader,
			`export async function resolve(name, context, next) {
   if (name.startsWith("node:") || ["react", "next", "@tanstack/"].some(prefix => name.startsWith(prefix))) throw Error("Server dependency: " + name)
   return next(name, context)
  }`,
		)
		const entry = new URL("../../dist/index.js", import.meta.url).href
		const browser = new URL("../../dist/browser.js", import.meta.url).href
		const program = `import { createBrowserClient } from ${JSON.stringify(entry)};
   import { createBrowserClient as direct } from ${JSON.stringify(browser)};
   if (typeof createBrowserClient !== "function" || typeof direct !== "function") throw Error("Missing browser client");
   console.log("browser import passed");`
		expect(
			execFileSync(process.execPath, ["--no-warnings", "--experimental-loader", loader, "--input-type=module", "-e", program], {
				encoding: "utf8",
			}),
		).toContain("browser import passed")
	} finally {
		fs.rmSync(dir, { recursive: true, force: true })
	}
})

test("published shared Start entry points do not require React in a Solid-only consumer", () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kizlo-start-without-react-"))
	try {
		const loader = path.join(dir, "loader.mjs")
		fs.writeFileSync(
			loader,
			`export async function resolve(name, context, next) {
			if (name === "react" || name.startsWith("react/") || name.startsWith("react-dom") || name.startsWith("@tanstack/react-")) throw Error("React unavailable: " + name);
			return next(name, context);
		}`,
		)
		const shared = new URL("../../dist/tanstack-start.js", import.meta.url).href
		const server = new URL("../../dist/tanstack-start/server.js", import.meta.url).href
		const solid = new URL("../../dist/tanstack-start/solid/server.js", import.meta.url).href
		const provider = new URL("../../dist/tanstack-start/cloudflare.js", import.meta.url).href
		const program = `import { createKizloClient, resolvePageHead } from ${JSON.stringify(shared)};
			import { createApiHandlers, resolveRootHead, tanstackStart } from ${JSON.stringify(server)};
            import { tanstackStart as solidStart } from ${JSON.stringify(solid)};
            if (tanstackStart().id !== "tanstack-start" || solidStart().id !== "tanstack-start") throw Error("Missing Start integrations");
            import { createCdnHeaders, revalidator } from ${JSON.stringify(provider)};
            if (createCdnHeaders({ maxAge: 60 })["Cache-Control"] !== "no-cache" || typeof revalidator !== "function") throw Error("Neutral provider failed");
			if ([createKizloClient, resolvePageHead, resolveRootHead, createApiHandlers].some(value => typeof value !== "function")) throw Error("Missing shared helpers");
			console.log("framework-neutral Start passed");`
		expect(
			execFileSync(process.execPath, ["--no-warnings", "--experimental-loader", loader, "--input-type=module", "-e", program], {
				encoding: "utf8",
			}),
		).toContain("framework-neutral Start passed")
	} finally {
		fs.rmSync(dir, { recursive: true, force: true })
	}
})

test("published React Start entries load with the supported native runtime", () => {
	const server = new URL("../../dist/tanstack-start/react/server.js", import.meta.url).href
	const cloudflare = new URL("../../dist/tanstack-start/cloudflare.js", import.meta.url).href
	const program = `import { matchMiddleware } from ${JSON.stringify(server)};
		import { createCdnHeaders, revalidateUrl, revalidateTag, withCloudflare } from ${JSON.stringify(cloudflare)};
		if ([matchMiddleware, createCdnHeaders, revalidateUrl, revalidateTag, withCloudflare].some(value => typeof value !== "function")) throw Error("Missing React helpers");
		console.log("native React Start passed");`
	expect(execFileSync(process.execPath, ["--input-type=module", "-e", program], { encoding: "utf8" })).toContain(
		"native React Start passed",
	)
})

test("published browser declarations expose only the explicit browser projection", () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kizlo-direct-browser-consumer-"))
	try {
		const document = introspection("browser")
		const operation = document.apis["kizlo.post-types.post"]?.paths["/post-types/post/{identifier}"]?.retrieve
		if (!operation) throw Error("Missing test operation")
		operation.access = "public"
		document.apis["admin.secrets"] = {
			namespace: "kizlo/v1",
			paths: { "/private-secrets": { retrieve: { ...operation, access: "admin" } } },
		}
		fs.writeFileSync(path.join(dir, "introspection.ts"), generateWordPressModule(document).source)
		fs.writeFileSync(
			path.join(dir, "usage.ts"),
			`
   import { createBrowserClient, createBrowserIntegration } from "kizlo/browser"
   import { createEventHandler, createServerClient, createServerIntegration } from "kizlo/server"
   import type { ActiveKizloClient } from "kizlo"
   import { browserIntrospection as introspection, serverIntrospection } from "./introspection"
   const eventOnly = createServerIntegration({ id: "content-events", events: [createEventHandler(event => {
    if (event?.type !== "post.updated") return
    const id: number = event.data.post_id
    // @ts-expect-error built-in event data keeps its concrete type
    const wrongId: string = event.data.post_id
   })] })
   const credentials = { url: "https://wp.example", username: "a", password: "b" }
   const service = createServerClient({ serverIntrospection, credentials, siteSecret: "test-secret", integrations: [eventOnly] })
   // @ts-expect-error the browser client requires the browser option
   createBrowserClient({ serverIntrospection, url: "https://wp.example" })
   // @ts-expect-error aliasing a server map cannot bypass its role
   createBrowserClient({ browserIntrospection: serverIntrospection, url: "https://wp.example" })
   // @ts-expect-error the server client requires the server option
   createServerClient({ browserIntrospection: introspection, credentials })
   // @ts-expect-error aliasing a browser map cannot bypass its role
   createServerClient({ serverIntrospection: introspection, credentials })
   const handler: (request: Request) => Promise<Response> = service.handler
   const client = createBrowserClient({ browserIntrospection: introspection, url: "https://wp.example" })
   const feature = createBrowserIntegration({ id: "feature", setup(context) {
    context.wordpress.kizlo.post_types.post.retrieve.call({ params: { identifier: "hello" } })
    // @ts-expect-error browser context excludes administrator endpoints
    context.wordpress.admin.secrets.retrieve
    // @ts-expect-error browser setup has no server request capability
    context.getRequest()
    return { client: { count: () => 3 } }
   } })
   const serverContext = createServerIntegration({ id: "context", setup(context) {
    context.wordpress.admin.secrets.retrieve
    const headers: Promise<Headers> = context.headers.getAll()
    context.getConnInfo()
    // @ts-expect-error invocation modes are not exposed
    context.invokedBy
    // @ts-expect-error raw requests are not exposed
    context.getRequest()
    return { client: { echo(input: { value: string }) { return input.value } } }
   } })
   const withContext = createServerClient({ serverIntrospection, credentials, integrations: [serverContext] })
   const echoed: string = withContext.context.echo({ value: "hello" })
   // @ts-expect-error helper inputs remain typed in published declarations
   withContext.context.echo({ value: 123 })
   const composed = createBrowserClient({ browserIntrospection: introspection, url: "https://wp.example", integrations: [feature] })
   const count: number = composed.feature.count()
   const operation = composed.kizlo.post_types.post.retrieve.call({ params: { identifier: "hello" } })
   // @ts-expect-error the helper return never widens to any
   const wrong: string = composed.feature.count()
   // @ts-expect-error the core client has no commerce storage option
   createBrowserClient({ browserIntrospection: introspection, url: "https://wp.example", cartSession: { get: () => null, set() { } } })
   // @ts-expect-error webhook handlers are only exposed by the server client
   client.handler
   const registered: ActiveKizloClient = client
   registered.kizlo.post_types.post.retrieve({ params: { identifier: "hello" } })
   // @ts-expect-error the projection never exposes admin operations
   client.admin
   // @ts-expect-error browser options never accept service credentials
   createBrowserClient({ browserIntrospection: introspection, url: "https://wp.example", credentials: { username: "admin", password: "secret" } })
  `,
		)
		expect(compile(dir)).toEqual([])
	} finally {
		fs.rmSync(dir, { recursive: true, force: true })
	}
})

test("missing generation cannot silently make browser hooks or endpoint data any", () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kizlo-missing-contract-consumer-"))
	try {
		fs.writeFileSync(
			path.join(dir, "usage.ts"),
			`
   import type { ActiveKizloClient, WP_EndpointData } from "kizlo"
   declare const client: ActiveKizloClient
   // @ts-expect-error generation is required before a hook has callable endpoints
   client.future.anything()
   type IsAny<T> = 0 extends 1 & T ? true : false
   const exact: IsAny<WP_EndpointData<"future.anything">> = false
  `,
		)
		expect(compile(dir, ["usage.ts"])).toEqual([])
	} finally {
		fs.rmSync(dir, { recursive: true, force: true })
	}
})

test("a browser-only consumer preserves custom fields and compiles all SDK declarations without skipLibCheck", () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kizlo-shared-introspection-consumer-"))
	try {
		fs.copyFileSync(fileURLToPath(new URL("../../../../introspection.ts", import.meta.url)), path.join(dir, "introspection.ts"))
		fs.writeFileSync(
			path.join(dir, "usage.ts"),
			`
import { createBrowserClient } from "kizlo/browser"

import { woocommerce } from "@kizlo/woocommerce/browser"
import type { WP_EndpointData } from "kizlo"
import { browserIntrospection } from "./introspection"
const client = createBrowserClient({ browserIntrospection, url: "https://wp.example", integrations: [woocommerce()] })
async function use() {
 const cart = await client.woocommerce.kizlo.cart.retrieve.call()
 const count: number = cart.items.length
 const products = await client.woocommerce.kizlo.products.list.call()
 const product = await client.woocommerce.kizlo.products.retrieve.call({ params: { id: products.items[0]!.id } })
 const note: string = product.custom.product_note
 // @ts-expect-error a text custom field cannot become a number or any
 const wrong: number = product.custom.product_note
 // @ts-expect-error the browser map never exposes admin settings
 client.kizlo.settings.retrieve()
 return { count, note }
}
// SDK declarations may reference the complete contract without exposing it on the browser client.
type Settings = WP_EndpointData<"kizlo.settings.retrieve">
`,
		)
		expect(compile(dir, undefined, { skipLibCheck: false, types: [] })).toEqual([])
	} finally {
		fs.rmSync(dir, { recursive: true, force: true })
	}
})

test("published webhook declarations infer registered producer data", () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kizlo-event-contract-consumer-"))
	try {
		const document = introspection("events")
		document.events = { "review.created": { data: { type: "object", properties: { review_id: { type: "integer", required: true } } } } }
		fs.writeFileSync(path.join(dir, "introspection.ts"), generateWordPressModule(document).source)
		fs.writeFileSync(
			path.join(dir, "usage.ts"),
			`
   import { createEventHandler, createServerIntegration } from "kizlo/server"
   import { eventIntrospection } from "./introspection"
   const handler = createEventHandler(eventIntrospection["review.created"], event => {
    const id: number = event.data.review_id
    const type: "review.created" = event.type
    // @ts-expect-error registered IDs are numeric
    const wrong: string = event.data.review_id
    // @ts-expect-error unregistered fields are unavailable
    event.data.unregistered
   })
   const integration = createServerIntegration({ id: "reviews", events: [handler] })
   // @ts-expect-error unregistered events are unavailable
   eventIntrospection["review.deleted"]
  `,
		)
		expect(compile(dir, undefined, { types: [] })).toEqual([])
	} finally {
		fs.rmSync(dir, { recursive: true, force: true })
	}
})
