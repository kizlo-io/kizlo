import { AsyncLocalStorage } from "node:async_hooks"
import type { WP_Result } from "kizlo"
import { createBrowserClient, wpEndpoint } from "kizlo/browser"
import { createServerClient } from "kizlo/server"
import { afterEach, expect, test, vi } from "vitest"
import { woocommerce as browserWooCommerce } from "./browser"
import { cartCookieName, woocommerce } from "./server"

function currentScope<T>(storage: AsyncLocalStorage<T>): T {
	const scope = storage.getStore()
	if (!scope) throw new Error("Missing visitor request")
	return scope
}

const operation = (path: string, namespace = "kizlo/v1") =>
	wpEndpoint<Record<string, never>, WP_Result<unknown, never>>({
		access: path.includes("/cart") || path.includes("/checkout") || path.includes("/order/") ? "custom" : "public",
		namespace,
		path,
		method: "GET",
		pathParameters: [],
		responseContentTypes: { "200": "application/json" },
	})
const introspection = {
	woocommerce: {
		kizlo: {
			cart: operation("/woocommerce/cart"),
			checkout: operation("/woocommerce/checkout"),
			order: operation("/woocommerce/order/1"),
			products: operation("/woocommerce/products"),
		},
	},
	posts: operation("/posts", "wp/v2"),
}
afterEach(() => vi.unstubAllGlobals())

test("the Woo integration owns cart proof, scoped forwarding, privacy and explicit logout clearing", async () => {
	let token: string | null = null
	const fetch = vi.fn(async (_request: Request, _init?: RequestInit) =>
		Response.json([], { headers: { "Cart-Token": "native.signed.cart" } }),
	)
	vi.stubGlobal("fetch", fetch)
	const client = createServerClient({
		serverIntrospection: introspection,
		url: "https://wp.example",
		integrations: [
			woocommerce({
				cartSession: {
					get: () => token,
					set: (value) => {
						token = value
					},
				},
			}),
		],
	})
	await client.woocommerce.kizlo.cart.call()
	expect(token).toBe("native.signed.cart")
	await client.woocommerce.kizlo.checkout.call()
	expect(new Headers(fetch.mock.calls[1]?.[0]?.headers).get("Cart-Token")).toBe(token)
	expect(fetch.mock.calls[1]?.[0]).toMatchObject({ cache: "no-store", redirect: "error", credentials: "omit" })
	await client.posts.call()
	await client.woocommerce.kizlo.products.call()
	for (const index of [2, 3]) expect(new Headers(fetch.mock.calls[index]?.[0]?.headers).has("Cart-Token")).toBe(false)
	await client.woocommerce.clearCartSession()
	await client.woocommerce.kizlo.cart.call({}, { headers: { "Cart-Token": "stale" } })
	expect(new Headers(fetch.mock.calls[4]?.[0]?.headers).has("Cart-Token")).toBe(false)
})

test("browser cart proof persists in a cookie across clients and stays partitioned by WordPress URL", async () => {
	vi.stubGlobal("window", {})
	const cookies = new Map<string, string>()
	const writes: string[] = []
	vi.stubGlobal("document", {
		location: { protocol: "https:" },
		get cookie() {
			return [...cookies].map(([name, value]) => `${name}=${value}`).join("; ")
		},
		set cookie(value: string) {
			writes.push(value)
			const entry = value.split(";")[0] ?? ""
			const separator = entry.indexOf("=")
			const name = entry.slice(0, separator)
			if (value.includes("Max-Age=0")) cookies.delete(name)
			else cookies.set(name, entry.slice(separator + 1))
		},
	})
	const fetch = vi.fn(async (_request: Request, _init?: RequestInit) => Response.json([], { headers: { "Cart-Token": "cart" } }))
	vi.stubGlobal("fetch", fetch)
	const integration = browserWooCommerce()
	const first = createBrowserClient({ browserIntrospection: introspection, url: "https://first.example", integrations: [integration] })
	const other = createBrowserClient({ browserIntrospection: introspection, url: "https://other.example", integrations: [integration] })
	await first.woocommerce.kizlo.cart.call()
	await other.woocommerce.kizlo.cart.call()
	const reloaded = createBrowserClient({ browserIntrospection: introspection, url: "https://first.example", integrations: [integration] })
	await reloaded.woocommerce.kizlo.cart.call()
	expect(new Headers(fetch.mock.calls[1]?.[0]?.headers).has("Cart-Token")).toBe(false)
	expect(new Headers(fetch.mock.calls[2]?.[0]?.headers).get("Cart-Token")).toBe("cart")
	expect(writes[0]?.split("; ")).toEqual(
		expect.arrayContaining([`${cartCookieName("https://first.example")}=cart`, "Path=/", "SameSite=Lax", "Max-Age=172800", "Secure"]),
	)
	await first.woocommerce.clearCartSession()
	expect(cookies.has(cartCookieName("https://first.example"))).toBe(false)
	expect(cookies.has(cartCookieName("https://other.example"))).toBe(true)
})

test("SSR cart calls require context cookies or an override while public calls do not", async () => {
	const missingCookies = createServerClient({
		serverIntrospection: introspection,
		url: "https://wp.example",
		integrations: [woocommerce()],
	})
	await expect(missingCookies.woocommerce.kizlo.cart.call()).rejects.toThrow("Configure a cookies adapter")
	const fetch = vi.fn(async () => Response.json([]))
	vi.stubGlobal("fetch", fetch)
	const client = createServerClient({ serverIntrospection: introspection, url: "https://wp.example" })
	await client.woocommerce.kizlo.products.call()
	expect(fetch).toHaveBeenCalledOnce()
})

test.each(["http:", "https:"])("browser cookies recover from malformed values and respect %s", async (protocol) => {
	vi.stubGlobal("window", {})
	const document = { location: { protocol }, cookie: `${cartCookieName("https://wp.example")}=%invalid` }
	vi.stubGlobal("document", document)
	const fetch = vi.fn(async (_request: Request) => Response.json([], { headers: { "Cart-Token": "signed.cart" } }))
	vi.stubGlobal("fetch", fetch)
	const client = createBrowserClient({
		browserIntrospection: introspection,
		url: "https://wp.example",
		integrations: [browserWooCommerce()],
	})
	await client.woocommerce.kizlo.cart.call()
	expect(fetch.mock.calls[0]?.[0].headers.has("Cart-Token")).toBe(false)
	expect(document.cookie.split("; ").includes("Secure")).toBe(protocol === "https:")
})

test("SSR reads and writes each visitor's request cookie jar", async () => {
	const name = cartCookieName("https://wp.example")
	const fetch = vi.fn(async (_request: Request) => Response.json([], { headers: { "Cart-Token": "updated" } }))
	vi.stubGlobal("fetch", fetch)
	const visitor = (value: string) => {
		const cookies = new Map([[name, value]])
		const client = createServerClient({
			serverIntrospection: introspection,
			url: "https://wp.example",
			integrations: [
				woocommerce({
					cartSession: {
						get: () => cookies.get(name) ?? null,
						set(value) {
							if (value) cookies.set(name, value)
							else cookies.delete(name)
						},
					},
				}),
			],
		})
		return { client, cookies }
	}
	const a = visitor("visitor-a")
	const b = visitor("visitor-b")
	await a.client.woocommerce.kizlo.cart.call()
	await b.client.woocommerce.kizlo.cart.call()
	expect(fetch.mock.calls.map(([request]) => request.headers.get("Cart-Token"))).toEqual(["visitor-a", "visitor-b"])
	expect(a.cookies.get(name)).toBe("updated")
	await a.client.woocommerce.clearCartSession()
	expect(a.cookies.has(name)).toBe(false)
	expect(b.cookies.get(name)).toBe("updated")
})

test("a failed Store API response cannot replace the saved cart proof", async () => {
	let token: string | null = "existing"
	vi.stubGlobal(
		"fetch",
		vi.fn(async () => Response.json({ code: "denied", message: "Denied" }, { status: 401, headers: { "Cart-Token": "wrong" } })),
	)
	const client = createServerClient({
		serverIntrospection: introspection,
		url: "https://wp.example",
		integrations: [
			woocommerce({
				cartSession: {
					get: () => token,
					set: (value) => {
						token = value
					},
				},
			}),
		],
	})
	expect((await client.woocommerce.kizlo.cart()).error).not.toBeNull()
	expect(token).toBe("existing")
})

test.each([
	[null, false],
	[null, true],
	["previous-account", false],
	["previous-account", true],
] as const)(
	"clearing cart proof ignores pending responses (initial token: %s, new response first: %s)",
	async (initialToken, newResponseFirst) => {
		let token: string | null = initialToken
		let finishOldRequest!: (response: Response) => void
		let requestStarted!: () => void
		const started = new Promise<void>((resolve) => {
			requestStarted = resolve
		})
		vi.stubGlobal(
			"fetch",
			vi
				.fn()
				.mockImplementationOnce(() => {
					requestStarted()
					return new Promise<Response>((resolve) => {
						finishOldRequest = resolve
					})
				})
				.mockImplementation(async () => Response.json([], { headers: { "Cart-Token": "current-account" } })),
		)
		const client = createServerClient({
			serverIntrospection: introspection,
			url: "https://wp.example",
			integrations: [
				woocommerce({
					cartSession: {
						get: () => token,
						set: (value) => {
							token = value
						},
					},
				}),
			],
		})
		const pending = client.woocommerce.kizlo.cart.call()
		await started
		await client.woocommerce.clearCartSession()
		expect(token).toBeNull()
		if (newResponseFirst) await client.woocommerce.kizlo.cart.call()
		finishOldRequest(Response.json([], { headers: { "Cart-Token": "previous-account" } }))
		await pending
		expect(token).toBe(newResponseFirst ? "current-account" : null)
		if (!newResponseFirst) await client.woocommerce.kizlo.cart.call()
		expect(token).toBe("current-account")
	},
)

test("admin cart operations do not read or write visitor cookies", async () => {
	const get = vi.fn(() => {
		throw new Error("No visitor request")
	})
	const set = vi.fn()
	const fetch = vi.fn(async (_request: Request) => Response.json({}, { headers: { "Cart-Token": "service.cart" } }))
	vi.stubGlobal("fetch", fetch)
	const client = createServerClient({
		serverIntrospection: { ...introspection, cart: wpEndpoint({ ...operation("/cart", "wc/store/v1"), access: "admin" }) },
		credentials: { url: "https://wp.example", username: "admin", password: "secret" },
		integrations: [woocommerce({ cartSession: { get, set } })],
	})
	await client.cart.call({})
	expect(fetch.mock.calls[0]?.[0].headers.get("Authorization")).toBe(`Basic ${btoa("admin:secret")}`)
	expect(fetch.mock.calls[0]?.[0].headers.has("Cart-Token")).toBe(false)
	expect(get).not.toHaveBeenCalled()
	expect(set).not.toHaveBeenCalled()
})

test("one server client keeps concurrent visitors' cart cookies separate", async () => {
	const requests = new AsyncLocalStorage<{ token: string | null }>()
	const fetch = vi.fn(async (request: Request) => {
		expect(request.headers.has("Authorization")).toBe(false)
		await Promise.resolve()
		return Response.json({}, { headers: { "Cart-Token": `${request.headers.get("Cart-Token")}.updated` } })
	})
	vi.stubGlobal("fetch", fetch)
	const client = createServerClient({
		serverIntrospection: introspection,
		credentials: { url: "https://wp.example", username: "admin", password: "secret" },
		integrations: [
			woocommerce({
				cartSession: {
					get: () => requests.getStore()?.token ?? null,
					set(value) {
						const jar = requests.getStore()
						if (!jar) throw Error("Missing request")
						jar.token = value
					},
				},
			}),
		],
	})
	const results = await Promise.all(
		["first.cart", "second.cart"].map((token) =>
			requests.run({ token }, async () => {
				await client.woocommerce.kizlo.cart.call()
				return requests.getStore()?.token
			}),
		),
	)
	expect(results).toEqual(["first.cart.updated", "second.cart.updated"])
})

test("server WooCommerce uses context cookies for each visitor and awaits cookie writes", async () => {
	const storage = new AsyncLocalStorage<{ request: Request; values: object; cookies: Map<string, string> }>()
	const name = cartCookieName("https://wp.example")
	const fetch = vi.fn(async (request: Request) => {
		await Promise.resolve()
		return Response.json({}, { headers: { "Cart-Token": `${request.headers.get("Cart-Token")}.updated` } })
	})
	vi.stubGlobal("fetch", fetch)
	const writes: { secure?: boolean; sameSite?: string; httpOnly?: boolean; maxAge?: number }[] = []
	const client = createServerClient({
		serverIntrospection: introspection,
		credentials: { url: "https://wp.example", username: "admin", password: "secret" },
		adapters: {
			requestContext: { get: () => storage.getStore() },
			cookies: {
				getAll: async () => [...currentScope(storage).cookies].map(([name, value]) => ({ name, value })),
				async setAll(cookies) {
					await Promise.resolve()
					for (const { name, value, options } of cookies) {
						currentScope(storage).cookies.set(name, value)
						writes.push(options ?? {})
					}
				},
				async delete_all(cookies) {
					for (const { name } of cookies) currentScope(storage).cookies.delete(name)
				},
			},
		},
		integrations: [woocommerce()],
	})
	const results = await Promise.all(
		["a", "b"].map((visitor) =>
			storage.run(
				{ request: new Request(`https://shop.example/${visitor}`), values: {}, cookies: new Map([[name, visitor]]) },
				async () => {
					await client.woocommerce.kizlo.cart.call()
					const updated = currentScope(storage).cookies.get(name)
					await client.woocommerce.clearCartSession()
					return { updated, cleared: !currentScope(storage).cookies.has(name) }
				},
			),
		),
	)
	expect(results).toEqual([
		{ updated: "a.updated", cleared: true },
		{ updated: "b.updated", cleared: true },
	])
	expect(writes).toEqual([
		expect.objectContaining({ secure: true, sameSite: "lax", httpOnly: false, maxAge: 172800 }),
		expect.objectContaining({ secure: true }),
	])
	for (const [request] of fetch.mock.calls) expect(request.headers.has("Authorization")).toBe(false)
})

test("a browser cartSession override can replace default cookie access and use async callbacks", async () => {
	vi.stubGlobal("window", {})
	vi.stubGlobal("document", undefined)
	let token: string | null = "custom.cart"
	const fetch = vi.fn(async (_request: Request) => Response.json({}, { headers: { "Cart-Token": "updated.cart" } }))
	vi.stubGlobal("fetch", fetch)
	const client = createBrowserClient({
		browserIntrospection: introspection,
		url: "https://wp.example",
		integrations: [
			browserWooCommerce({
				cartSession: {
					get: async () => token,
					async set(value) {
						await Promise.resolve()
						token = value
					},
				},
			}),
		],
	})
	await client.woocommerce.kizlo.cart.call()
	expect(fetch.mock.calls[0]?.[0].headers.get("Cart-Token")).toBe("custom.cart")
	expect(token).toBe("updated.cart")
	await client.woocommerce.clearCartSession()
	expect(token).toBeNull()
})

test("clearing one visitor's session does not invalidate another visitor's pending cart response", async () => {
	const storage = new AsyncLocalStorage<{ request: Request; values: object; token: string | null }>()
	let finish!: (response: Response) => void
	let started!: () => void
	const pending = new Promise<void>((resolve) => {
		started = resolve
	})
	vi.stubGlobal(
		"fetch",
		vi.fn(() => {
			started()
			return new Promise<Response>((resolve) => {
				finish = resolve
			})
		}),
	)
	const client = createServerClient({
		serverIntrospection: introspection,
		url: "https://wp.example",
		adapters: { requestContext: { get: () => storage.getStore() } },
		integrations: [
			woocommerce({
				cartSession: {
					get: () => currentScope(storage).token,
					set: (value) => {
						currentScope(storage).token = value
					},
				},
			}),
		],
	})
	const first = storage.run({ request: new Request("https://shop.example/a"), values: {}, token: "a" }, async () => {
		await client.woocommerce.kizlo.cart.call()
		return currentScope(storage).token
	})
	await pending
	await storage.run({ request: new Request("https://shop.example/b"), values: {}, token: "b" }, () => client.woocommerce.clearCartSession())
	finish(Response.json({}, { headers: { "Cart-Token": "a.updated" } }))
	expect(await first).toBe("a.updated")
})

test("clearing a visitor's cookie prevents their pending response from restoring the cart", async () => {
	const storage = new AsyncLocalStorage<{ request: Request; values: object; cookies: Map<string, string> }>()
	const name = cartCookieName("https://wp.example")
	let finish!: (response: Response) => void
	let started!: () => void
	const pending = new Promise<void>((resolve) => {
		started = resolve
	})
	vi.stubGlobal(
		"fetch",
		vi.fn(() => {
			started()
			return new Promise<Response>((resolve) => {
				finish = resolve
			})
		}),
	)
	const client = createServerClient({
		serverIntrospection: introspection,
		url: "https://wp.example",
		adapters: {
			requestContext: { get: () => storage.getStore() },
			cookies: {
				getAll: () => [...currentScope(storage).cookies].map(([name, value]) => ({ name, value })),
				setAll: (cookies) => {
					for (const { name, value } of cookies) currentScope(storage).cookies.set(name, value)
				},
				delete_all: (cookies) => {
					for (const { name } of cookies) currentScope(storage).cookies.delete(name)
				},
			},
		},
		integrations: [woocommerce()],
	})
	await storage.run({ request: new Request("https://shop.example"), values: {}, cookies: new Map([[name, "old"]]) }, async () => {
		const response = client.woocommerce.kizlo.cart.call()
		await pending
		await client.woocommerce.clearCartSession()
		finish(Response.json({}, { headers: { "Cart-Token": "old.updated" } }))
		await response
		expect(currentScope(storage).cookies.has(name)).toBe(false)
	})
})
