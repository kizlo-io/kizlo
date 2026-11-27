import { AsyncLocalStorage } from "node:async_hooks"
import { signWebhook } from "@kizlo/shared"
import { afterEach, expect, test, vi } from "vitest"
import { createBrowserClient, createBrowserIntegration, wpEndpoint } from "../browser"
import { createEventHandler, createServerClient, createServerIntegration } from "../server"
import type { WP_Result } from "../wordpress/types"
import type { IntegrationRequestContext } from "./integration"

const introspection = {
	kizlo: {
		site: {
			retrieve: wpEndpoint<Record<string, never>, WP_Result<{ ok: boolean }, never>>({
				namespace: "kizlo/v1",
				access: "public",
				path: "/site",
				method: "GET",
				pathParameters: [],
				responseContentTypes: { "200": "application/json" },
			}),
		},
	},
}
afterEach(() => vi.unstubAllGlobals())

test("one setup closure resolves runtime services without retaining a visitor", async () => {
	const storage = new AsyncLocalStorage<{ request: Request; values: object }>()
	const contexts = new Set<IntegrationRequestContext>()
	let setups = 0
	const client = createServerClient({
		serverIntrospection: introspection,
		url: "https://wp.example",
		adapters: {
			requestContext: { get: () => storage.getStore() },
			geo: {
				getConnInfo: (request) => ({
					ip: null,
					country: request?.headers.get("country") ?? null,
					city: null,
					state: null,
					postcode: null,
					timezone: null,
					userAgent: null,
				}),
			},
		},
		integrations: [
			createServerIntegration({
				id: "example",
				setup(context) {
					setups++
					const { headers: incomingHeaders } = context
					expect("invokedBy" in context).toBe(false)
					expect("getRequest" in context).toBe(false)
					expect(typeof context.getConnInfo).toBe("function")
					return {
						client: {
							async inspect(input: { label: string }) {
								await Promise.resolve()
								return {
									label: input.label,
									visitor: await incomingHeaders.get("visitor"),
									country: (await context.getConnInfo())?.country,
								}
							},
							read() {
								return context.wordpress.kizlo.site.retrieve.call()
							},
						},
						async onRequest(request, context) {
							expect(context.introspection).toBe(introspection)
							expect(context.access).toBe("public")
							expect(Object.isFrozen(context)).toBe(true)
							contexts.add(context)
							const headers = new Headers(request.headers)
							headers.set("X-Visitor", (await context.headers.get("visitor")) ?? "")
							return new Request(request, { headers })
						},
						onResponse(_response, _request, context) {
							expect(contexts.delete(context)).toBe(true)
						},
					}
				},
			}),
		],
	})
	vi.stubGlobal(
		"fetch",
		vi.fn(async () => {
			await Promise.resolve()
			return Response.json({ ok: true })
		}),
	)
	expect(await client.example.inspect({ label: "job" })).toEqual({ label: "job", visitor: null, country: null })
	const results = await Promise.all(
		["a", "b"].map((name) =>
			storage.run(
				{ request: new Request(`https://shop.example/${name}`, { headers: { country: name, visitor: name } }), values: {} },
				async () => {
					await client.example.read()
					return client.example.inspect({ label: name })
				},
			),
		),
	)
	expect(results).toEqual(["a", "b"].map((name) => ({ label: name, visitor: name, country: name })))
	expect(await client.example.inspect({ label: "after" })).toEqual({ label: "after", visitor: null, country: null })
	expect(setups).toBe(1)
	expect(contexts.size).toBe(0)
})

test("adapters compose before setup and explicit client adapters override integration defaults", async () => {
	const logs = vi.fn()
	const cookies = new Map<string, string>()
	const fallback = { getAll: () => [{ name: "theme", value: "fallback" }], setAll() {}, delete_all() {} }
	const integration = createServerIntegration({
		id: "preferences",
		setup({ cookies, logger }) {
			return {
				client: {
					async remember(input: { key: string; value: string }) {
						await cookies.set({ name: input.key, value: input.value })
						logger.child({ feature: "preferences" }).info("Saved", { key: input.key })
						return cookies.get(input.key)
					},
				},
			}
		},
	})
	const client = createServerClient({
		serverIntrospection: introspection,
		url: "https://wp.example",
		integrations: [
			integration,
			createServerIntegration({ id: "defaults", order: -100, adapters: { cookies: fallback } }),
			createServerIntegration({ id: "undefined", adapters: { cookies: undefined } }),
		],
		adapters: {
			logger: logs,
			cookies: {
				getAll: () => [...cookies].map(([name, value]) => ({ name, value })),
				setAll: (items) => {
					for (const { name, value } of items) cookies.set(name, value)
				},
				delete_all: (items) => {
					for (const { name } of items) cookies.delete(name)
				},
			},
		},
	})
	expect(await client.preferences.remember({ key: "theme", value: "dark" })).toBe("dark")
	expect(logs).toHaveBeenCalledWith(expect.objectContaining({ level: "info", context: { feature: "preferences", key: "theme" } }))
})

test("browser setup and helpers share default cookies without server-only request capabilities", async () => {
	vi.stubGlobal("window", {})
	const document = { cookie: "theme=dark", location: { protocol: "https:" } }
	vi.stubGlobal("document", document)
	const client = createBrowserClient({
		browserIntrospection: introspection,
		url: "https://wp.example",
		integrations: [
			createBrowserIntegration({
				id: "preferences",
				setup(context) {
					expect(context.runtime).toBe("browser")
					expect("getRequest" in context).toBe(false)
					expect("invokedBy" in context).toBe(false)
					return { client: { theme: () => context.cookies.get("theme") } }
				},
			}),
		],
	})
	expect(await client.preferences.theme()).toBe("dark")
})

test("missing server cookies fail clearly instead of silently discarding writes", async () => {
	const client = createServerClient({
		serverIntrospection: introspection,
		url: "https://wp.example",
		integrations: [
			createServerIntegration({
				id: "example",
				setup: ({ cookies }) => ({ client: { save: () => cookies.set({ name: "a", value: "b" }) } }),
			}),
		],
	})
	await expect(client.example.save()).rejects.toThrow("Configure a cookies adapter")
})

test("server.handler passes the same WordPress and logging services plus delivery-specific request cookies", async () => {
	const logs = vi.fn()
	const storage = new AsyncLocalStorage<{ request: Request; values: object }>()
	let readHeader: (name: string) => Promise<string | null> = async () => null
	vi.stubGlobal(
		"fetch",
		vi.fn(async () => Response.json({ ok: true })),
	)
	const client = createServerClient({
		serverIntrospection: introspection,
		url: "https://wp.example",
		siteSecret: "secret",
		adapters: {
			logger: logs,
			requestContext: {
				get: () => storage.getStore(),
				run: (request, values, handle) => storage.run({ request, values: values ?? {} }, handle),
			},
		},
		integrations: [
			createServerIntegration({
				id: "events",
				setup(context) {
					readHeader = (name) => context.headers.get(name)
					return {}
				},
				events: [
					createEventHandler({ type: "example.changed", data: { type: "null" } }, async (_event, context) => {
						expect("invokedBy" in context).toBe(false)
						expect(await readHeader("cookie")).toBe("visitor=current")
						expect(await context.headers.get("cookie")).toBe("visitor=current")
						expect("getRequest" in context).toBe(false)
						context.responseHeaders.set("X-Webhook-Result", "accepted")
						expect(context.url).toBe("https://wp.example")
						expect(await context.cookies.get("visitor")).toBe("current")
						expect(await context.wordpress.kizlo.site.retrieve.call()).toEqual({ ok: true })
						await context.cookies.set({ name: "result", value: "saved", options: { path: "/", maxAge: 60 } })
						expect(await context.cookies.get("result")).toBe("saved")
						context.logger.info("Received")
					}),
				],
			}),
		],
	})
	const payload = JSON.stringify({ type: "example.changed", data: null })
	const timestamp = new Date()
	const response = await client.handler(
		new Request("https://app.example/webhooks", {
			method: "POST",
			body: payload,
			headers: {
				cookie: "visitor=current",
				"webhook-id": "message",
				"webhook-timestamp": String(Math.floor(timestamp.getTime() / 1000)),
				"webhook-signature": signWebhook({ secret: "secret", payload, messageId: "message", timestamp }),
			},
		}),
	)
	expect(response.status).toBe(204)
	expect(response.headers.get("Set-Cookie")).toContain("result=saved")
	expect(response.headers.get("X-Webhook-Result")).toBe("accepted")
	expect(logs).toHaveBeenCalledWith(expect.objectContaining({ message: "Received" }))
})
