import { AsyncLocalStorage } from "node:async_hooks"
import type { WP_Result } from "kizlo"
import { createBrowserClient, wpEndpoint } from "kizlo/browser"
import { createServerClient } from "kizlo/server"
import { afterEach, expect, test, vi } from "vitest"
import { clerk as browserClerk } from "./browser"
import { clerk } from "./server"

const introspection = {
	posts: wpEndpoint<Record<string, never>, WP_Result<unknown, never>>({
		access: "public",
		namespace: "wp/v2",
		path: "/posts",
		method: "GET",
		pathParameters: [],
		responseContentTypes: { "200": "application/json" },
	}),
}

test("the browser entry supplies visitor auth without mounting server code", async () => {
	vi.stubGlobal("window", {})
	const fetch = vi.fn(async (_request: Request) => Response.json([]))
	vi.stubGlobal("fetch", fetch)
	const client = createBrowserClient({
		browserIntrospection: introspection,
		url: "https://wp.example",
		integrations: [browserClerk({ getToken: () => "browser.jwt.token" })],
	})
	await client.posts.call()
	expect(fetch.mock.calls[0]?.[0].headers.get("Authorization")).toBe("Bearer browser.jwt.token")
})
afterEach(() => vi.unstubAllGlobals())

test("reads refreshed and signed-out sessions for each request and clears stale caller auth", async () => {
	const getToken = vi.fn().mockResolvedValueOnce("first.jwt.token").mockResolvedValueOnce("second.jwt.token").mockResolvedValueOnce(null)
	const fetch = vi.fn(async (_request: Request, _init?: RequestInit) => Response.json([]))
	vi.stubGlobal("fetch", fetch)
	const client = createServerClient({
		serverIntrospection: introspection,
		url: "https://wp.example",
		integrations: [clerk({ getToken })],
	})
	for (let i = 0; i < 3; i++) await client.posts.call({}, { headers: { Authorization: "Bearer stale" } })
	expect(fetch.mock.calls.map(([request]) => new Headers(request.headers).get("authorization"))).toEqual([
		"Bearer first.jwt.token",
		"Bearer second.jwt.token",
		null,
	])
	expect(fetch.mock.calls[0]?.[0]).toMatchObject({ credentials: "omit", cache: "no-store", redirect: "error" })
})

test.each([
	() => {
		throw new Error("Session unavailable")
	},
	() => "invalid token with spaces",
])("token lookup failures never fall back to anonymous requests", async (getToken) => {
	const fetch = vi.fn()
	vi.stubGlobal("fetch", fetch)
	const client = createServerClient({
		serverIntrospection: introspection,
		credentials: { url: "https://wp.example", username: "a", password: "b" },
		integrations: [clerk({ getToken })],
	})
	expect((await client.posts()).error).not.toBeNull()
	expect(fetch).not.toHaveBeenCalled()
})

test("one server client selects administrator or shopper authentication per route", async () => {
	const endpoint = (access: "public" | "authenticated" | "custom" | "admin") =>
		wpEndpoint<Record<string, never>, WP_Result<unknown, never>>({
			access,
			namespace: "kizlo/v1",
			path: `/${access}`,
			method: "GET",
			pathParameters: [],
			responseContentTypes: { "200": "application/json" },
		})
	const getToken = vi.fn(() => "shopper.jwt.token")
	const fetch = vi.fn(async (_request: Request) => Response.json({}))
	vi.stubGlobal("fetch", fetch)
	const client = createServerClient({
		serverIntrospection: {
			public: endpoint("public"),
			authenticated: endpoint("authenticated"),
			custom: endpoint("custom"),
			admin: endpoint("admin"),
		},
		credentials: { url: "https://wp.example", username: "a", password: "b" },
		integrations: [clerk({ getToken })],
	})
	for (const access of ["public", "authenticated", "custom", "admin"] as const) await client[access].call()
	expect(fetch.mock.calls.map(([request]) => request.headers.get("Authorization"))).toEqual([
		"Bearer shopper.jwt.token",
		"Bearer shopper.jwt.token",
		"Bearer shopper.jwt.token",
		"Basic YTpi",
	])
	expect(getToken).toHaveBeenCalledTimes(3)
})

test("a missing shopper token never borrows administrator credentials or retries", async () => {
	const fetch = vi.fn(async (_request: Request) => Response.json({ code: "login_required", message: "Login required" }, { status: 401 }))
	vi.stubGlobal("fetch", fetch)
	const client = createServerClient({
		serverIntrospection: { profile: { ...introspection.posts, access: "authenticated" as const } },
		credentials: { url: "https://wp.example", username: "a", password: "b" },
		integrations: [clerk({ getToken: () => null })],
	})
	expect((await client.profile()).status).toBe(401)
	expect(fetch).toHaveBeenCalledTimes(1)
	expect(fetch.mock.calls[0]?.[0].headers.has("Authorization")).toBe(false)
})

test("administrator calls do not depend on the shopper provider", async () => {
	const getToken = vi.fn(() => {
		throw Error("Identity provider unavailable")
	})
	const fetch = vi.fn(async (_request: Request) => Response.json({}))
	vi.stubGlobal("fetch", fetch)
	const client = createServerClient({
		serverIntrospection: { settings: { ...introspection.posts, access: "admin" as const } },
		credentials: { url: "https://wp.example", username: "a", password: "b" },
		integrations: [clerk({ getToken })],
	})
	await client.settings.call()
	expect(getToken).not.toHaveBeenCalled()
	expect(fetch.mock.calls[0]?.[0].headers.get("Authorization")).toBe("Basic YTpi")
})

test("a shared server client resolves the current request's shopper without retaining another request's token", async () => {
	const requests = new AsyncLocalStorage<string>()
	const fetch = vi.fn(async (request: Request) => Response.json({ authorization: request.headers.get("Authorization") }))
	vi.stubGlobal("fetch", fetch)
	const client = createServerClient({
		serverIntrospection: { profile: { ...introspection.posts, access: "authenticated" as const } },
		credentials: { url: "https://wp.example", username: "a", password: "b" },
		integrations: [
			clerk({
				async getToken() {
					await Promise.resolve()
					return requests.getStore() ?? null
				},
			}),
		],
	})
	const results = await Promise.all(
		["first.jwt.token", "second.jwt.token"].map((token) => requests.run(token, () => client.profile.call())),
	)
	expect(results).toEqual([{ authorization: "Bearer first.jwt.token" }, { authorization: "Bearer second.jwt.token" }])
})

test("server defaults use the current Bearer header before the Clerk session cookie", async () => {
	const requests = new AsyncLocalStorage<{ request: Request; values: object; cookies: { name: string; value: string }[] }>()
	const getAll = vi.fn(() => requests.getStore()?.cookies ?? [])
	const fetch = vi.fn(async (_request: Request) => Response.json({}))
	vi.stubGlobal("fetch", fetch)
	const client = createServerClient({
		serverIntrospection: introspection,
		credentials: { url: "https://wp.example", username: "admin", password: "secret" },
		adapters: { requestContext: { get: () => requests.getStore() }, cookies: { getAll, setAll() {}, delete_all() {} } },
		integrations: [clerk()],
	})
	await requests.run(
		{
			request: new Request("https://shop.example", { headers: { Authorization: "bEaReR header.jwt.token" } }),
			values: {},
			cookies: [{ name: "__session", value: "cookie.jwt.token" }],
		},
		() => client.posts.call(),
	)
	expect(getAll).not.toHaveBeenCalled()
	await requests.run(
		{ request: new Request("https://shop.example"), values: {}, cookies: [{ name: "__session", value: "cookie.jwt.token" }] },
		() => client.posts.call(),
	)
	await requests.run({ request: new Request("https://shop.example"), values: {}, cookies: [] }, () =>
		client.posts.call({}, { headers: { Authorization: "Bearer stale" } }),
	)
	await client.posts.call()
	expect(fetch.mock.calls.map(([request]) => request.headers.get("Authorization"))).toEqual([
		"Bearer header.jwt.token",
		"Bearer cookie.jwt.token",
		null,
		null,
	])
	expect(getAll).toHaveBeenCalledTimes(3)
})

test.each(["Bearer", "Bearer invalid token", "Basic abc", ""])(
	"invalid incoming Authorization %j does not fall back to cookies or admin",
	async (authorization) => {
		const getAll = vi.fn(() => [{ name: "__session", value: "cookie.jwt.token" }])
		const fetch = vi.fn()
		vi.stubGlobal("fetch", fetch)
		const client = createServerClient({
			serverIntrospection: introspection,
			credentials: { url: "https://wp.example", username: "admin", password: "secret" },
			adapters: {
				requestContext: {
					get: () => ({ request: new Request("https://shop.example", { headers: { Authorization: authorization } }), values: {} }),
				},
				cookies: { getAll, setAll() {}, delete_all() {} },
			},
			integrations: [clerk()],
		})
		expect((await client.posts()).error).not.toBeNull()
		expect(getAll).not.toHaveBeenCalled()
		expect(fetch).not.toHaveBeenCalled()
	},
)

test("server defaults isolate concurrent cookie sessions without incoming Request objects", async () => {
	const requests = new AsyncLocalStorage<{ token: string }>()
	const client = createServerClient({
		serverIntrospection: introspection,
		url: "https://wp.example",
		adapters: {
			cookies: {
				async getAll() {
					await Promise.resolve()
					const token = requests.getStore()?.token
					return token ? [{ name: "__session", value: token }] : []
				},
				setAll() {},
				delete_all() {},
			},
		},
		integrations: [clerk()],
	})
	vi.stubGlobal(
		"fetch",
		vi.fn(async (request: Request) => Response.json({ token: request.headers.get("Authorization") })),
	)
	const results = await Promise.all(
		["first.jwt.token", "second.jwt.token"].map((token) => requests.run({ token }, () => client.posts.call())),
	)
	expect(results).toEqual([{ token: "Bearer first.jwt.token" }, { token: "Bearer second.jwt.token" }])
})

test("server headers can be supplied asynchronously without exposing an incoming Request", async () => {
	const sessions = new AsyncLocalStorage<string>()
	const getAll = vi.fn(async () => {
		await Promise.resolve()
		return new Headers({ Authorization: `Bearer ${sessions.getStore()}` })
	})
	const client = createServerClient({
		serverIntrospection: introspection,
		url: "https://wp.example",
		adapters: { headers: { getAll } },
		integrations: [clerk()],
	})
	expect(getAll).not.toHaveBeenCalled()
	vi.stubGlobal(
		"fetch",
		vi.fn(async (request: Request) => Response.json({ token: request.headers.get("Authorization") })),
	)
	const results = await Promise.all(["first.jwt", "second.jwt"].map((token) => sessions.run(token, () => client.posts.call())))
	expect(results).toEqual([{ token: "Bearer first.jwt" }, { token: "Bearer second.jwt" }])
})

test("a failed incoming header lookup cannot fall back to service credentials", async () => {
	const fetch = vi.fn()
	vi.stubGlobal("fetch", fetch)
	const client = createServerClient({
		serverIntrospection: introspection,
		credentials: { url: "https://wp.example", username: "admin", password: "secret" },
		adapters: {
			headers: {
				getAll: async () => {
					throw new Error("Headers unavailable")
				},
			},
		},
		integrations: [clerk()],
	})
	expect((await client.posts()).error).not.toBeNull()
	expect(fetch).not.toHaveBeenCalled()
})

test("default admin requests skip incoming shopper header and cookie lookup", async () => {
	const getAll = vi.fn(() => {
		throw new Error("Session provider unavailable")
	})
	const fetch = vi.fn(async (_request: Request) => Response.json({}))
	vi.stubGlobal("fetch", fetch)
	const client = createServerClient({
		serverIntrospection: { settings: { ...introspection.posts, access: "admin" as const } },
		credentials: { url: "https://wp.example", username: "admin", password: "secret" },
		adapters: {
			requestContext: {
				get: () => ({ request: new Request("https://shop.example", { headers: { Authorization: "invalid" } }), values: {} }),
			},
			cookies: { getAll, setAll() {}, delete_all() {} },
		},
		integrations: [clerk()],
	})
	await client.settings.call()
	expect(getAll).not.toHaveBeenCalled()
	expect(fetch.mock.calls[0]?.[0].headers.get("Authorization")).toBe(`Basic ${btoa("admin:secret")}`)
})

test.each([{ loaded: true }, { status: "ready" }, { status: "degraded" }])(
	"browser defaults resolve the live Clerk session with readiness %j",
	async (readiness) => {
		const session = {
			token: "first.jwt.token",
			async getToken() {
				return this.token
			},
		}
		const provider: { session: typeof session | null } = { session }
		vi.stubGlobal("window", { Clerk: Object.assign(provider, readiness) })
		const fetch = vi.fn(async (_request: Request) => Response.json({}))
		vi.stubGlobal("fetch", fetch)
		const client = createBrowserClient({ browserIntrospection: introspection, url: "https://wp.example", integrations: [browserClerk()] })
		await client.posts.call()
		session.token = "refreshed.jwt.token"
		await client.posts.call()
		provider.session = null
		await client.posts.call({}, { headers: { Authorization: "Bearer stale" } })
		expect(fetch.mock.calls.map(([request]) => request.headers.get("Authorization"))).toEqual([
			"Bearer first.jwt.token",
			"Bearer refreshed.jwt.token",
			null,
		])
	},
)

test.each([
	undefined,
	{ loaded: false, session: null },
	{ status: "loading", session: null },
	{ status: "error", session: null },
	{ loaded: true },
])("an unavailable browser Clerk instance %j cannot silently send a guest request", async (provider) => {
	vi.stubGlobal("window", { Clerk: provider })
	const fetch = vi.fn()
	vi.stubGlobal("fetch", fetch)
	const client = createBrowserClient({ browserIntrospection: introspection, url: "https://wp.example", integrations: [browserClerk()] })
	await expect(client.posts.call()).rejects.toThrow("Initialize Clerk")
	expect(fetch).not.toHaveBeenCalled()
})

test("a browser default resolves Clerk at call time and propagates SDK errors", async () => {
	const browser: { Clerk?: { loaded: boolean; session: { getToken(): Promise<string> } } } = {}
	vi.stubGlobal("window", browser)
	const fetch = vi.fn(async (_request: Request) => Response.json({}))
	vi.stubGlobal("fetch", fetch)
	const client = createBrowserClient({ browserIntrospection: introspection, url: "https://wp.example", integrations: [browserClerk()] })
	browser.Clerk = {
		loaded: true,
		session: { getToken: vi.fn().mockRejectedValueOnce(new Error("Clerk offline")).mockResolvedValue("restored.jwt.token") },
	}
	await expect(client.posts.call()).rejects.toThrow("Clerk offline")
	expect(fetch).not.toHaveBeenCalled()
	await client.posts.call()
	expect(fetch.mock.calls[0]?.[0].headers.get("Authorization")).toBe("Bearer restored.jwt.token")
})

test("a getToken override, including explicit guest null, takes precedence over browser defaults", async () => {
	const provider = vi.fn(async () => "sdk.jwt.token")
	vi.stubGlobal("window", { Clerk: { loaded: true, session: { getToken: provider } } })
	const fetch = vi.fn(async (_request: Request) => Response.json({}))
	vi.stubGlobal("fetch", fetch)
	for (const token of ["override.jwt.token", null]) {
		const client = createBrowserClient({
			browserIntrospection: introspection,
			url: "https://wp.example",
			integrations: [browserClerk({ getToken: () => token })],
		})
		await client.posts.call()
	}
	expect(provider).not.toHaveBeenCalled()
	expect(fetch.mock.calls.map(([request]) => request.headers.get("Authorization"))).toEqual(["Bearer override.jwt.token", null])
})
