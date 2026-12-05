import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import ts from "typescript"
import { describe, expect, test } from "vitest"
import { generateWordPressClient } from "./generate"
import { INTROSPECTION_FIXTURE } from "./introspection.fixture"
import { WordPressTransport } from "./transport"

/** Enough of `kizlo` to compile generated output against, without building the package. */
const KIZLO_MODULE = `declare module "kizlo/browser" { export * from "kizlo" }
declare module "kizlo/server" {
 export function createServerClient<T extends object>(options: { serverIntrospection: T; credentials: { url: string; username: string; password: string } }): import("kizlo").WP_Client<T>
}
declare module "kizlo" {
	export interface WordPressTransportOptions { credentials: { url: string; username: string; password: string } }
	export class WordPressTransport {
		constructor(options: WordPressTransportOptions)
	}
	type WP_DeclaredHeaderName<H extends Record<string, unknown>> = string extends keyof H ? never : Extract<keyof H, string>
	type WP_RequiredHeaderName<H extends Record<string, unknown>> = { [N in WP_DeclaredHeaderName<H>]-?: undefined extends H[N] ? never : N }[WP_DeclaredHeaderName<H>]
	type WP_ReadableHeaders<K extends string> = { get<N extends K | (string & Record<never, never>)>(name: N): string | null }
	type WP_RequiredHeaders<H extends Record<string, unknown>> = [WP_RequiredHeaderName<H>] extends [never] ? object : { get<N extends string>(name: Lowercase<N> extends Lowercase<WP_RequiredHeaderName<H>> ? N : never): string }
	export type WP_TypedHeaders<H extends Record<string, unknown>, K extends string = WP_DeclaredHeaderName<H>> = Omit<Headers, "get"> & WP_RequiredHeaders<H> & WP_ReadableHeaders<K>
	export type WP_Success<T, S extends number, H extends Record<string, unknown>, K extends string = string> = { data: T; status: S; headers: WP_TypedHeaders<H, K>; error: null }
	export type WP_Failure<E extends string, S extends number, H extends Record<string, unknown>, K extends string = string> = { data: null; status: S; headers: WP_TypedHeaders<H, K>; error: Error & { code: E } }
	export type WP_TransportFailure<E extends string, K extends string = string> = WP_Failure<E, 0, Record<string, never>, K>
	export interface WP_Endpoint<TInput, TResult> { namespace: string; path: string; method: string; pathParameters: string[]; responseContentTypes: Record<string, string | undefined>; dataResponseStatuses?: string[]; readonly input?: TInput; readonly result?: TResult }
	export type WP_CallOptions = { signal?: AbortSignal }
	export type WP_CallArguments<I> = Record<string, never> extends I ? [input?: I, options?: WP_CallOptions] : [input: I, options?: WP_CallOptions]
	export type WP_Introspection<T extends object, A extends "browser" | "server"> = T
	export type WP_Client<T> = { [K in keyof T]: T[K] extends WP_Endpoint<infer I, infer R> ? (...args: WP_CallArguments<I>) => Promise<R> : WP_Client<T[K]> }
	export function wpEndpoint<TInput, TResult>(definition: unknown): WP_Endpoint<TInput, TResult>
	export interface WP_Event<T extends string, D> { type: T; data: Record<string, unknown>; readonly payload?: D }
	export interface WordPressEventRegistry {}
	export interface WordPressClientRegistry {}
	export interface WordPressEndpointRegistry {}
	export interface WordPressCustomFieldsRegistry {}
	export interface WordPressSchemaRegistry {}
	export type ActiveWordPressClient = WordPressClientRegistry extends { object: infer O } ? (O extends object ? WP_Client<O> & WordPressTransport : WordPressTransport) : WordPressTransport
	export type WP_EndpointPath = Extract<keyof WordPressEndpointRegistry, string>
	type RegisteredEndpoint<P extends WP_EndpointPath> = WordPressEndpointRegistry[P]
	export type WP_EndpointInput<P extends WP_EndpointPath> = RegisteredEndpoint<P> extends WP_Endpoint<infer I, any> ? I : never
	export type WP_EndpointResult<P extends WP_EndpointPath> = RegisteredEndpoint<P> extends WP_Endpoint<any, infer R> ? R : never
	export type WP_EndpointData<P extends WP_EndpointPath> = Extract<WP_EndpointResult<P>, { error: null }>["data"]
	export type WP_EndpointError<P extends WP_EndpointPath> = Exclude<WP_EndpointResult<P>["error"], null>
	export type WP_CustomFieldsPath = Extract<keyof WordPressCustomFieldsRegistry, string>
	export type WP_CustomFields<P extends WP_CustomFieldsPath> = WordPressCustomFieldsRegistry[P]
}
`

/** Calls every flavour of generated output has to accept, and the mistakes all of them must reject. */
const CLIENT_CALLS = `wordpress.post_types.book.list({ query: { page: 1, status: "draft" } })
	wordpress.post_types.book.list()
	wordpress.post_types.book.retrieve({ params: { identifier: "dune" } })
	wordpress.post_types.book.create({ body: { title: "Dune" } })
	wordpress.shipping.zone_locations.update({ params: { zone_id: 1 }, body: [{ code: "US", type: "country" }] })
	wordpress.post_types.book.restore_revision({ params: { identifier: "dune" }, query: { context: "edit" }, body: { revision: 3 } })
	// @ts-expect-error unknown API ID
	wordpress.post_types.album.list({})
	// @ts-expect-error unknown endpoint
	wordpress.post_types.book.archive({})
	// @ts-expect-error unknown input field
	wordpress.post_types.book.list({ query: { unknown: true } })
	// @ts-expect-error invalid enum value
	wordpress.post_types.book.list({ query: { status: "private" } })
	// @ts-expect-error invalid path value type
	wordpress.post_types.book.retrieve({ params: { identifier: 42 } })
	// @ts-expect-error a query field passed where the part it belongs to is named
	wordpress.post_types.book.list({ page: 1 })
	// @ts-expect-error an object body where the route declares an array
	wordpress.shipping.zone_locations.update({ params: { zone_id: 1 }, body: { code: "US" } })
`

function compile(files: Record<string, string>): string[] {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kizlo-wordpress-types-"))
	for (const [name, contents] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), contents)

	const program = ts.createProgram(
		Object.keys(files).map((name) => path.join(dir, name)),
		{
			lib: ["lib.es2022.d.ts", "lib.dom.d.ts"],
			module: ts.ModuleKind.ESNext,
			moduleResolution: ts.ModuleResolutionKind.Bundler,
			noEmit: true,
			skipLibCheck: true,
			strict: true,
			target: ts.ScriptTarget.ES2022,
		},
	)
	return ts.getPreEmitDiagnostics(program).map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"))
}

describe("generateWordPressClient", () => {
	test("generates deterministic named schemas and a nested endpoint tree", () => {
		const first = generateWordPressClient(INTROSPECTION_FIXTURE)
		const second = generateWordPressClient(structuredClone(INTROSPECTION_FIXTURE))

		expect(second).toEqual(first)
		expect(first).toContain("export interface WP_AcmeBook extends WP_AcmeEntity")
		expect(first).toContain("author?: WP_AcmeEntity & {")
		expect(first).toContain('status: "draft" | "publish"')
		expect(first).toContain("label?: string | null")
		expect(first).toContain("export type WP_AcmeMaybeBook = (WP_AcmeBook & WP_AcmeAudit & {")
		expect(first).toContain("attachment?: Blob")
		expect(first).toContain("}) | null")
		expect(first).toContain("export type WP_AcmeChoice = WP_AcmeBook | string | null")
		expect(first).toContain("[key: string]: number | boolean | undefined")
		expect(first).toContain("publication?: {\n\t\timprint?: {\n\t\t\tname: string\n\t\t}\n\t}")
		expect(first).toContain("@deprecated")
		expect(first).toContain("export interface WP_PostTypesBookCreateInput")
		expect(first).toContain("export type WP_PostTypesBookCreateEndpointInput = {\n\tbody: WP_PostTypesBookCreateInput\n}")
		expect(first).not.toContain("A shared entity.\nexport type WP_AcmeEntity")
		expect(first).toContain("const serverEndpoints = {")
		expect(first).toContain("\tpost_types: {")
		expect(first).toContain("book: {")
		expect(first).toContain('"post_types.book.retrieve": WP_Endpoint<WP_PostTypesBookRetrieveEndpointInput,')
		expect(first).toContain('"post_types.book": WP_PostTypesBookItem["kizlo"]["custom"]')
		expect(first).toContain('"taxonomies.genre": WP_TaxonomiesGenreItem["kizlo"]["custom"]')
	})

	test("generates a prefixed nested API with an opaque response", () => {
		const document = structuredClone(INTROSPECTION_FIXTURE)
		document.apis["woocommerce.store.cart.extensions"] = {
			namespace: "wc/store/v1",
			paths: {
				"/cart/extensions": {
					create: {
						method: "POST",
						errors: [],
						input: {},
						responses: {
							"200": {
								content_type: "application/json",
								body: { type: "object", additionalProperties: true },
							},
						},
					},
				},
			},
		}

		const client = generateWordPressClient(document)

		expect(client).toContain("woocommerce: {")
		expect(client).toContain("store: {")
		expect(client).toContain("cart: {")
		expect(client).toContain("extensions: {")
		expect(client).toContain(
			"export type WP_WoocommerceStoreCartExtensionsCreateEndpointResult =\n\t| WP_Success<{\n\t[key: string]: unknown\n}, 200, Record<string, never>>",
		)
		expect(
			compile({
				"kizlo.d.ts": KIZLO_MODULE,
				"wordpress.ts": client,
				"usage.ts": `import type { WordPressClient } from "./wordpress"
				declare const wordpress: WordPressClient
				wordpress.woocommerce.store.cart.extensions.create().then((response) => {
					if (response.error === null) {
						const data: Record<string, unknown> = response.data
					}
				})`,
			}),
		).toEqual([])
	})

	test("skips a managed-content name that carries no kizlo envelope", () => {
		// `post-types.` and `taxonomies.` are not reserved, so a third-party schema can
		// take the shape of a name without the `kizlo.custom` block the entry indexes.
		const document = structuredClone(INTROSPECTION_FIXTURE)
		document.schemas["post-types.gadget.item"] = { type: "object", properties: { sku: { type: "string", required: true } } }

		const client = generateWordPressClient(document)

		expect(client).toContain('"post_types.book": WP_PostTypesBookItem["kizlo"]["custom"]')
		expect(client).not.toContain('"post_types.gadget"')
	})

	test("emits one shape for every target: the endpoint tree, registered and bindable", () => {
		const client = generateWordPressClient(INTROSPECTION_FIXTURE)

		expect(client).toContain("const serverEndpoints = {")
		expect(client).toContain("export type WordPressClient = WP_Client<typeof serverIntrospection>")
		expect(client).not.toContain("export class WordPressClient")
		expect(client).toContain(`declare module "kizlo"`)
		expect(client).toContain("object: typeof serverIntrospection")
		expect(client).toContain("export interface WP_AcmeBook extends WP_AcmeEntity")
		expect(client).toContain(`import type { WP_Client, WP_Endpoint, WP_Failure, WP_Introspection, WP_Success } from "kizlo"`)
	})

	test("registers exact raw endpoint and canonical custom-field mappings", () => {
		const client = generateWordPressClient(INTROSPECTION_FIXTURE)

		expect(
			compile({
				"kizlo.d.ts": KIZLO_MODULE,
				"wordpress.ts": client,
				"usage.ts": `import type {
					WP_CustomFields,
					WP_EndpointData,
					WP_EndpointError,
					WP_EndpointInput,
					WP_EndpointPath,
					WP_EndpointResult,
				} from "kizlo"
				const path: WP_EndpointPath = "post_types.book.retrieve"
				const input: WP_EndpointInput<typeof path> = { params: { identifier: "dune" } }
				const data: WP_EndpointData<typeof path> = { id: 1, status: "publish" }
				declare const error: WP_EndpointError<typeof path>
				declare const result: WP_EndpointResult<typeof path>
				const isbn: string = (null as unknown as WP_CustomFields<"post_types.book">).isbn
				const shelf: number = (null as unknown as WP_CustomFields<"taxonomies.genre">).shelf
				// @ts-expect-error public procedure names are not raw WordPress operations
				type Fake = WP_EndpointData<"woocommerce.products.get">
				// @ts-expect-error invalid raw endpoint path
				type Missing = WP_EndpointInput<"post_types.book.missing">
				export { data, error, input, isbn, path, result, shelf }
				export type { Fake, Missing }`,
			}),
		).toEqual([])
	})

	test("formats empty records without padding", () => {
		const document = structuredClone(INTROSPECTION_FIXTURE)
		const list = document.apis["post-types.book"]?.paths["/post-types/book"]?.list
		if (!list) throw new Error("The fixture list endpoint is missing")
		list.responses = { "204": {} }

		const client = generateWordPressClient(document)

		expect(client).toContain("responseContentTypes: {}")
		expect(client).not.toContain("{  }")
	})

	test("does not import the endpoint helper for a schema-only document", () => {
		const client = generateWordPressClient({
			...INTROSPECTION_FIXTURE,
			schemas: {
				...INTROSPECTION_FIXTURE.schemas,
				"acme.endpoint-note": { type: "string", description: "A schema may mention wpEndpoint in its documentation." },
			},
			apis: {},
		})

		expect(client).toContain(`import type { WP_Client, WP_Introspection } from "kizlo"`)
		expect(client).not.toMatch(/^import .*wpEndpoint/m)
	})

	test("captures each endpoint's definition once, under its own documentation", () => {
		const client = generateWordPressClient(INTROSPECTION_FIXTURE)

		expect(client).toContain(
			`retrieve: /* @__PURE__ */ wpEndpoint<WP_PostTypesBookRetrieveEndpointInput, WP_PostTypesBookRetrieveEndpointResult>({ namespace: "kizlo/v1", access: "admin", path: "/post-types/book/{identifier}", method: "GET", pathParameters: ["identifier"], responseContentTypes: { "200": "application/json", "404": "application/json" } }),`,
		)
		// Endpoint docs reach the shape every target compiles against, not just the types around it.
		expect(client).toMatch(
			/\/\*\*\n(?:\s+\* .*\n)+\s+\*\/\n\s+retrieve: \/\* @__PURE__ \*\/ wpEndpoint<WP_PostTypesBookRetrieveEndpointInput,/,
		)
	})

	test("collapses failing statuses into one member and keeps a member per success status", () => {
		const client = generateWordPressClient(INTROSPECTION_FIXTURE)
		const result = /export type WP_PostTypesBookRetrieveEndpointResult =\n(?:\t\| .+\n)+/.exec(client)?.[0] ?? ""

		expect(result).toContain("WP_Success<")
		expect(result.match(/WP_Failure</g)).toHaveLength(1)
		expect(result).toContain("number, Record<string, never>>")
		expect(result).not.toContain("WP_TransportFailure")
	})

	test("types and marks declared data bodies returned with non-2xx statuses", () => {
		const document = structuredClone(INTROSPECTION_FIXTURE)
		const retrieve = document.apis["post-types.book"]?.paths["/post-types/book/{identifier}"]?.retrieve
		if (!retrieve) throw new Error("Fixture is missing post-types.book.retrieve")

		retrieve.responses["409"] = {
			content_type: "application/json",
			body: { $ref: "acme.book" },
		}

		const client = generateWordPressClient(document)
		const result = /export type WP_PostTypesBookRetrieveEndpointResult =\n[\s\S]+?(?=\n\n)/.exec(client)?.[0] ?? ""

		expect(result).toContain("WP_Success<WP_AcmeBook, 409")
		expect(result).toContain("WP_Failure<")
		expect(client).toContain('dataResponseStatuses: ["409"]')
	})

	test("shares declared header names across every result member", () => {
		const client = generateWordPressClient(INTROSPECTION_FIXTURE)
		const result = /export type WP_PostTypesBookListEndpointResult =\n[\s\S]+?(?=\n\n)/.exec(client)?.[0] ?? ""

		// Once as the success header itself, then once on each result member as its shared completion name.
		expect(result.match(/"X-WP-Total"/g)).toHaveLength(3)
		expect(
			compile({
				"kizlo.d.ts": KIZLO_MODULE,
				"wordpress.ts": client,
				"usage.ts": `import type { WordPressClient } from "./wordpress"
				declare const wordpress: WordPressClient
				wordpress.post_types.book.list().then((response) => {
					const total: string | null = response.headers.get("x-wp-total")
					if (response.error === null) {
						const requiredTotal: string = response.headers.get("x-wp-total")
					}
				})`,
			}),
		).toEqual([])
	})

	test("keeps readable failure headers attached to the status that declares them", () => {
		const document = structuredClone(INTROSPECTION_FIXTURE)
		const retrieve = document.apis["post-types.book"]?.paths["/post-types/book/{identifier}"]?.retrieve
		if (!retrieve) throw new Error("Fixture is missing post-types.book.retrieve")

		retrieve.responses["401"] = {
			content_type: "application/json",
			headers: { type: "object", properties: { "Retry-After": { type: "integer", required: true } } },
			body: { $ref: "kizlo.error" },
		}
		retrieve.responses["404"] = {
			content_type: "application/json",
			headers: { type: "object", properties: { "X-WP-Reason": { type: "string", required: true } } },
			body: { $ref: "kizlo.error" },
		}

		const client = generateWordPressClient(document)
		const result = /export type WP_PostTypesBookRetrieveEndpointResult =\n[\s\S]+?(?=\n\n)/.exec(client)?.[0] ?? ""

		expect(result.match(/WP_Failure</g)).toHaveLength(2)
		expect(result).toContain("WP_TransportFailure")
		expect(
			compile({
				"kizlo.d.ts": KIZLO_MODULE,
				"wordpress.ts": client,
				"usage.ts": `import type { WordPressClient } from "./wordpress"
				declare const wordpress: WordPressClient
				wordpress.post_types.book.retrieve({ params: { identifier: "dune" } }).then((response) => {
					const retryAfterBeforeNarrowing: string | null = response.headers.get("retry-after")
					if (response.status === 401) {
						const retryAfter: string = response.headers.get("retry-after")
						const reason: string | null = response.headers.get("x-wp-reason")
					}
					if (response.status === 404) {
						const reason: string = response.headers.get("x-wp-reason")
						const retryAfter: string | null = response.headers.get("retry-after")
					}
				})`,
			}),
		).toEqual([])
	})

	test("emits a client whose calls reject unknown APIs, endpoints, fields, and values", () => {
		const client = generateWordPressClient(INTROSPECTION_FIXTURE)

		expect(
			compile({
				"kizlo.d.ts": KIZLO_MODULE,
				"wordpress.ts": client,
				// The tree an app runs on is the whole description, so calls are checked against it once bound.
				"usage.ts": `import { createServerClient } from "kizlo/server"
				import { serverIntrospection as introspection } from "./wordpress"
				const wordpress = createServerClient({ serverIntrospection: introspection, credentials: { url: "https://wp.example", username: "a", password: "b" } })
				${CLIENT_CALLS}`,
			}),
		).toEqual([])
	})

	test("emits a client a package with no server of its own can compile against as a type", () => {
		const client = generateWordPressClient(INTROSPECTION_FIXTURE)

		expect(
			compile({
				"kizlo.d.ts": KIZLO_MODULE,
				"wordpress.ts": client,
				"usage.ts": `import type { WP_Client, WP_Introspection } from "kizlo"
				import type { WordPressClient } from "./wordpress"
				declare const wordpress: WordPressClient
				${CLIENT_CALLS}`,
			}),
		).toEqual([])
	})

	test("preserves snake_case operation names throughout the generated API", () => {
		const client = generateWordPressClient(INTROSPECTION_FIXTURE)

		expect(client).toContain("restore_revision: /* @__PURE__ */ wpEndpoint<WP_PostTypesBookRestoreRevisionEndpointInput,")
		expect(client).not.toContain("restoreRevision:")
		expect(
			compile({
				"kizlo.d.ts": KIZLO_MODULE,
				"wordpress.ts": client,
				"usage.ts": `import type { WordPressClient } from "./wordpress"
				declare const wordpress: WordPressClient
				wordpress.post_types.book.restore_revision({ params: { identifier: "dune" }, body: { revision: 3 } })
				// @ts-expect-error camelCase aliases are not generated
				wordpress.post_types.book.restoreRevision({ params: { identifier: "dune" }, body: { revision: 3 } })`,
			}),
		).toEqual([])
	})

	test("fails clearly when different schema IDs normalize to the same TypeScript name", () => {
		expect(() =>
			generateWordPressClient({
				...INTROSPECTION_FIXTURE,
				schemas: {
					...INTROSPECTION_FIXTURE.schemas,
					"acme.foo-bar": { type: "string" },
					"acme.foo_bar": { type: "string" },
				},
			}),
		).toThrow(/TypeScript name WP_AcmeFooBar/)
	})

	test.each(
		Object.getOwnPropertyNames(WordPressTransport.prototype).filter((name) => name !== "constructor" && name === name.toLowerCase()),
	)("fails clearly when a namespace would shadow the transport method %s", (method) => {
		expect(() =>
			generateWordPressClient({
				...INTROSPECTION_FIXTURE,
				apis: { ...INTROSPECTION_FIXTURE.apis, [method]: INTROSPECTION_FIXTURE.apis["post-types.book"] as never },
			}),
		).toThrow(`namespace ${method} would shadow the transport method`)
	})

	test("derives the guard when the transport gains a public method", () => {
		Object.defineProperty(WordPressTransport.prototype, "future_method", { configurable: true, value() {} })

		try {
			expect(() =>
				generateWordPressClient({
					...INTROSPECTION_FIXTURE,
					apis: { ...INTROSPECTION_FIXTURE.apis, future_method: INTROSPECTION_FIXTURE.apis["post-types.book"] as never },
				}),
			).toThrow(/namespace future_method would shadow the transport method/)
		} finally {
			Reflect.deleteProperty(WordPressTransport.prototype, "future_method")
		}
	})

	test("fails clearly when two operation names differ only in their separators", () => {
		const document = structuredClone(INTROSPECTION_FIXTURE)
		const operations = document.apis["post-types.book"]?.paths["/post-types/book/{identifier}"]
		if (!operations?.restore_revision) throw new Error("Fixture is missing post-types.book.restore_revision")

		operations.restoreRevision = operations.restore_revision

		expect(() => generateWordPressClient(document)).toThrow(
			/client member post_types\.book\.restore_revision is already claimed by operation/,
		)
	})

	test("fails clearly when a namespace claims the member an operation needs", () => {
		const document = structuredClone(INTROSPECTION_FIXTURE)
		const retrieve = document.apis["post-types.book"]?.paths["/post-types/book/{identifier}"]?.retrieve
		if (!retrieve) throw new Error("Fixture is missing post-types.book.retrieve")

		document.apis["post-types.book.restore-revision"] = {
			namespace: "kizlo/v1",
			paths: { "/post-types/book/{identifier}/revisions": { list: retrieve } },
		}

		expect(() => generateWordPressClient(document)).toThrow(
			/Cannot generate post-types\.book\.restore_revision: client member post_types\.book\.restore_revision is already claimed by a namespace/,
		)
	})

	/**
	 * A parent that generated as an alias cannot be named in an `extends` clause, and is inherited
	 * from as an intersection instead. `(T | null) & { own }` collapses the null branch away, so the
	 * child ends up with the parent's members beside its own and none of its nullability.
	 */
	test.each([
		["a nullable parent", { type: "object", nullable: true, properties: { city: { type: "string", required: true } } }],
		["a reference to one", { $ref: "acme.source" }],
	])("inherits from %s as an intersection rather than an extends clause", (_label, parent) => {
		const document = structuredClone(INTROSPECTION_FIXTURE)
		document.schemas["acme.source"] = { type: "object", nullable: true, properties: { city: { type: "string", required: true } } }
		document.schemas["acme.address"] = parent as (typeof document.schemas)[string]
		document.schemas["acme.billing"] = {
			type: "object",
			$extends: "acme.address",
			properties: { vat_number: { type: "string" } },
		}

		const client = generateWordPressClient(document)

		expect(client).toContain("export type WP_AcmeBilling = WP_AcmeAddress & {")
		expect(client).not.toContain("interface WP_AcmeBilling")
		expect(
			compile({
				"kizlo.d.ts": KIZLO_MODULE,
				"wordpress.ts": client,
				"usage.ts": `import type { WP_AcmeBilling } from "./wordpress"
				declare const billing: WP_AcmeBilling
				const city: string = billing.city
				const vat: string | undefined = billing.vat_number
				// @ts-expect-error the child never declared itself nullable
				const nothing: WP_AcmeBilling = null
				export { city, vat, nothing }`,
			}),
		).toEqual([])
	})

	test.each(["object", "nullable", "reference", "multiple"])("closed schemas retain %s inherited fields without adding members", (kind) => {
		const document = structuredClone(INTROSPECTION_FIXTURE)
		document.schemas["acme.source"] = { type: "object", properties: { city: { type: "string", required: true } } }
		document.schemas["acme.address"] =
			kind === "reference" ? { $ref: "acme.source" } : { ...document.schemas["acme.source"], nullable: kind === "nullable" }
		document.schemas["acme.audit"] = { type: "object", properties: { verified: { type: "boolean", required: true } } }
		const inherited = {
			type: "object" as const,
			$extends: kind === "multiple" ? ["acme.address", "acme.audit"] : "acme.address",
			properties: {},
			additionalProperties: false,
		}
		document.schemas["acme.billing"] = inherited
		document.schemas["acme.holder"] = { type: "object", properties: { address: { ...inherited, required: true } } }
		expect(
			compile({
				"kizlo.d.ts": KIZLO_MODULE,
				"wordpress.ts": generateWordPressClient(document),
				"usage.ts": `import type { WP_AcmeBilling, WP_AcmeHolder } from "./wordpress"
			const billing: WP_AcmeBilling = { city: "London"${kind === "multiple" ? ", verified: false" : ""} }
			const holder: WP_AcmeHolder = { address: billing }
			// @ts-expect-error required inherited fields remain required
			const missing: WP_AcmeBilling = {}
			// @ts-expect-error a non-null child does not inherit its parent's nullability
			const nothing: WP_AcmeBilling = null
			export { billing, holder, missing, nothing }`,
			}),
		).toEqual([])
	})

	test.each(["direct", "reference", "inherited"])("extends a %s empty closed parent without inheriting a never index", (kind) => {
		const document = structuredClone(INTROSPECTION_FIXTURE)
		document.schemas["acme.empty"] = { type: "object", properties: {}, additionalProperties: false }
		document.schemas["acme.parent"] =
			kind === "reference"
				? { $ref: "acme.empty" }
				: kind === "inherited"
					? { type: "object", $extends: "acme.empty", additionalProperties: false }
					: { type: "object", properties: {}, additionalProperties: false }
		const child = {
			type: "object" as const,
			$extends: "acme.parent",
			properties: { city: { type: "string" as const, required: true } },
			additionalProperties: false,
		}
		document.schemas["acme.billing"] = child
		document.schemas["acme.holder"] = { type: "object", properties: { address: { ...child, required: true } } }
		expect(
			compile({
				"kizlo.d.ts": KIZLO_MODULE,
				"wordpress.ts": generateWordPressClient(document),
				"usage.ts": `import type { WP_AcmeEmpty, WP_AcmeParent, WP_AcmeBilling, WP_AcmeHolder } from "./wordpress"
			const empty: WP_AcmeEmpty = {}
			const parent: WP_AcmeParent = {}
			const billing: WP_AcmeBilling = { city: "London" }
			const holder: WP_AcmeHolder = { address: billing }
			// @ts-expect-error standalone empty closed schemas still reject extra keys
			const invented: WP_AcmeParent = { city: "London" }
			// @ts-expect-error required child fields remain required
			const missing: WP_AcmeBilling = {}
			export { empty, parent, billing, holder, invented, missing }`,
			}),
		).toEqual([])
	})
})

test("event introspection generates shared payload types and runtime descriptors", () => {
	const source = generateWordPressClient({
		...INTROSPECTION_FIXTURE,
		events: {
			"inventory.changed": {
				data: {
					type: "object",
					$extends: "acme.entity",
					properties: {
						quantity: { type: "integer", required: true },
						ids: { type: "array", items: { type: "integer" }, uniqueItems: true },
					},
				},
			},
			"settings.changed": { data: { type: "null" } },
		},
	})
	expect(source).toContain("export const eventIntrospection")
	expect(source).toContain('"inventory.changed": { type: "inventory.changed"')
	expect(source).toContain('"uniqueItems":true')
	expect(source).toContain("interface WordPressEventRegistry")
	expect(
		compile({
			"kizlo.d.ts": KIZLO_MODULE,
			"wordpress.ts": source,
			"usage.ts": `import { eventIntrospection } from "./wordpress"
        type Inventory = NonNullable<typeof eventIntrospection["inventory.changed"]["payload"]>
        const value: Inventory = { id: 1, quantity: 8 }
        // @ts-expect-error quantity is required
        const missing: Inventory = { id: 1 }
        // @ts-expect-error integer data is not a string
        const wrong: Inventory = { id: "1", quantity: 8 }
        type Setting = typeof eventIntrospection["settings.changed"]["payload"]
        const empty: Setting = null
        export { value, missing, wrong, empty }`,
		}),
	).toEqual([])
})
