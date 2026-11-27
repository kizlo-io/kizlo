import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { eventIntrospection } from "../../../introspection"
import { createBrowserClient, createBrowserIntegration } from "./browser"
import { createServerClient, createServerIntegration } from "./server"
import { wpEndpoint } from "./wordpress/endpoint"
import type { WP_Result } from "./wordpress/types"

const introspection = {
	posts: {
		list: wpEndpoint<{ query?: { page?: number } }, WP_Result<{ id: number }[], "denied">>({
			access: "public",
			namespace: "wp/v2",
			path: "/posts",
			method: "GET",
			pathParameters: [],
			responseContentTypes: { "200": "application/json" },
		}),
	},
}
beforeEach(() => vi.stubGlobal("window", {}))
afterEach(() => vi.unstubAllGlobals())

test("browser construction rejects server rendering", () => {
	vi.unstubAllGlobals()
	expect(() => createBrowserClient({ browserIntrospection: introspection, url: "https://wp.example" })).toThrow("createServerClient")
})

test.each(["browser", "server"] as const)("%s clients reject mismatched integrations before any setup", (target) => {
	const setup = vi.fn(() => ({}))
	if (target === "browser") {
		expect(() =>
			createBrowserClient({
				browserIntrospection: introspection,
				url: "https://wp.example",
				integrations: [createBrowserIntegration({ id: "valid", setup }), createServerIntegration({ id: "wrong", setup })] as any,
			}),
		).toThrow("targets server, not browser")
	} else {
		vi.unstubAllGlobals()
		expect(() =>
			createServerClient({
				eventIntrospection,
				serverIntrospection: introspection,
				url: "https://wp.example",
				integrations: [createServerIntegration({ id: "valid", setup }), createBrowserIntegration({ id: "wrong", setup })] as any,
			}),
		).toThrow("targets browser, not server")
	}
	expect(setup).not.toHaveBeenCalled()
})

test("browser integrations cannot smuggle server webhook events through JavaScript", () => {
	expect(() =>
		createBrowserClient({
			browserIntrospection: introspection,
			url: "https://wp.example",
			integrations: [createBrowserIntegration({ id: "events", events: [] } as any)],
		}),
	).toThrow("server integration")
})

test("server clients use the full map with optional administrator credentials", async () => {
	vi.unstubAllGlobals()
	const fetch = vi.fn(async (_request: Request) => Response.json([]))
	vi.stubGlobal("fetch", fetch)
	const client = createServerClient({
		eventIntrospection,
		serverIntrospection: introspection,
		url: "https://wp.example",
		integrations: [
			createServerIntegration({
				id: "visitor",
				setup({ runtime }) {
					expect(runtime).toBe("server")
					return {
						onRequest(request) {
							const headers = new Headers(request.headers)
							headers.set("Authorization", "Bearer visitor.token")
							return new Request(request, { headers })
						},
					}
				},
			}),
		],
	})
	await client.posts.list.call()
	expect(fetch.mock.calls[0]?.[0].headers.get("Authorization")).toBe("Bearer visitor.token")
	expect(() =>
		createServerClient({
			browserIntrospection: introspection,
			credentials: { url: "https://wp.example", username: "a", password: "b" },
		} as any),
	).toThrow("serverIntrospection")
	expect(() => createServerClient({ serverIntrospection: introspection, url: "https://wp.example" })).not.toThrow()
})

test("direct calls return results, while .call returns data or throws the same native error", async () => {
	const fetch = vi
		.fn()
		.mockImplementationOnce(async () => Response.json([{ id: 1 }]))
		.mockImplementation(async () => Response.json({ code: "denied", message: "No access", data: { evidence: 3 } }, { status: 403 }))
	vi.stubGlobal("fetch", fetch)
	const client = createBrowserClient({ browserIntrospection: introspection, url: "https://wp.example" })
	expect(await client.posts.list.call({ query: { page: 2 } })).toEqual([{ id: 1 }])
	expect(fetch.mock.calls[0]?.[0]?.url).toBe("https://wp.example/wp-json/wp/v2/posts?page=2")
	const result = await client.posts.list()
	expect(result).toMatchObject({ data: null, status: 403, error: { code: "denied", data: { evidence: 3 } } })
	await expect(client.posts.list.call()).rejects.toMatchObject({ code: "denied", data: { evidence: 3 } })
})

test(".call throws for invalid input and absent generated endpoints without fetching", async () => {
	const fetch = vi.fn()
	vi.stubGlobal("fetch", fetch)
	const client = createBrowserClient({ browserIntrospection: introspection, url: "https://wp.example" })
	await expect((client as any).missing.endpoint.call()).rejects.toMatchObject({ code: "rest_no_route" })
	expect(fetch).not.toHaveBeenCalled()
})

test("generic integration hooks compose in order on browser and server clients", async () => {
	const seen: string[] = []
	const fetch = vi.fn(async (_request: Request, _init?: RequestInit) => Response.json([]))
	vi.stubGlobal("fetch", fetch)
	const integration = (id: string, order: number) => ({
		id,
		order,
		setup({ runtime }: { runtime: "browser" | "server" }) {
			return {
				onRequest(request: Request) {
					seen.push(`${runtime}:${id}:request`)
					const headers = new Headers(request.headers)
					headers.set("X-Source", id)
					return new Request(request, { headers })
				},
				onResponse() {
					seen.push(`${runtime}:${id}:response`)
				},
			}
		},
	})
	const definitions = [integration("last", 10), integration("first", -1)]
	const integrations = definitions.map((definition) => createBrowserIntegration(definition))
	await createBrowserClient({ browserIntrospection: introspection, url: "https://wp.example", integrations }).posts.list.call()
	vi.unstubAllGlobals()
	vi.stubGlobal("fetch", fetch)
	await createServerClient({
		eventIntrospection,
		serverIntrospection: introspection,
		credentials: { url: "https://wp.example", username: "a", password: "b" },
		integrations: definitions.map((definition) => createServerIntegration(definition)),
	}).posts.list.call()
	expect(seen).toEqual([
		"browser:first:request",
		"browser:last:request",
		"browser:first:response",
		"browser:last:response",
		"server:first:request",
		"server:last:request",
		"server:first:response",
		"server:last:response",
	])
	expect(new Headers(fetch.mock.calls[1]?.[0]?.headers).get("authorization")).toBeNull()
})

test("cancellation interrupts a pending integration hook without sending a request", async () => {
	const fetch = vi.fn()
	vi.stubGlobal("fetch", fetch)
	const client = createBrowserClient({
		browserIntrospection: introspection,
		url: "https://wp.example",
		integrations: [createBrowserIntegration({ id: "pending", setup: () => ({ onRequest: () => new Promise<void>(() => {}) }) })],
	})
	const controller = new AbortController()
	const result = client.posts.list({}, { signal: controller.signal })
	await Promise.resolve()
	controller.abort()
	expect((await result).error).not.toBeNull()
	expect(fetch).not.toHaveBeenCalled()
})

test("missing requirements, duplicate integrations and empty introspection fail at setup", () => {
	const integration = createBrowserIntegration({ id: "feature", requires: { endpoints: ["missing.route"] }, setup: () => ({}) })
	expect(() =>
		createBrowserClient({ browserIntrospection: introspection, url: "https://wp.example", integrations: [integration] }),
	).toThrow("kizlo generate")
	const valid = createBrowserIntegration({ id: "feature", setup: () => ({}) })
	expect(() =>
		createBrowserClient({ browserIntrospection: introspection, url: "https://wp.example", integrations: [valid, valid] }),
	).toThrow("Duplicate")
	expect(() => createBrowserClient({ browserIntrospection: {}, url: "https://wp.example" })).toThrow("kizlo generate")
})

test("integration plugin compatibility fails closed on an old or absent producer", async () => {
	vi.stubGlobal(
		"fetch",
		vi.fn(async () => Response.json([], { headers: { "X-Kizlo-Extensions": "my-plugin=1.0.0" } })),
	)
	const client = createBrowserClient({
		browserIntrospection: introspection,
		url: "https://wp.example",
		integrations: [
			createBrowserIntegration({ id: "feature", requires: { plugins: [{ name: "my-plugin", version: "2.0.0" }] }, setup: () => ({}) }),
		],
	})
	await expect(client.posts.list.call()).rejects.toThrow("my-plugin plugin outdated")
})

test("credentials never leave the configured origin and cannot be constructed in a browser", async () => {
	vi.unstubAllGlobals()
	const fetch = vi.fn()
	vi.stubGlobal("fetch", fetch)
	const options = { credentials: { url: "https://wp.example", username: "admin", password: "secret" } }
	expect(
		(await createServerClient({ ...options, serverIntrospection: introspection }).get("/posts", { base: "https://attacker.example" }))
			.error,
	).not.toBeNull()
	expect(fetch).not.toHaveBeenCalled()
	vi.stubGlobal("window", {})
	expect(() => createServerClient({ ...options, serverIntrospection: introspection })).toThrow("server")
})

test("typed helpers mount alongside generated APIs and cannot shadow their operations", async () => {
	vi.stubGlobal(
		"fetch",
		vi.fn(async () => Response.json([])),
	)
	const feature = createBrowserIntegration({ id: "posts", setup: () => ({ client: { label: () => "Posts" } }) })
	const client = createBrowserClient({ browserIntrospection: introspection, url: "https://wp.example", integrations: [feature] })
	expect(client.posts.label()).toBe("Posts")
	expect("list" in client.posts).toBe(true)
	expect("label" in client.posts).toBe(true)
	expect("posts" in client).toBe(true)
	expect(await client.posts.list.call()).toEqual([])
	expect(client.posts).toBe(client.posts)
	expect(() =>
		createBrowserClient({
			browserIntrospection: introspection,
			url: "https://wp.example",
			integrations: [createBrowserIntegration({ id: "posts", setup: () => ({ client: { list: () => [] } }) })],
		}),
	).toThrow("cannot replace")
})

test("native request and response replacements flow through async hooks and void observers", async () => {
	const seen: unknown[] = []
	const fetch = vi.fn(async (request: Request) => {
		expect(request.url).toBe("https://wp.example/wp-json/wp/v2/replaced")
		expect(request.method).toBe("POST")
		expect(await request.text()).toBe('{"changed":true}')
		expect(request.headers.get("X-First")).toBe("yes")
		return Response.json({ original: true })
	})
	vi.stubGlobal("fetch", fetch)
	const transform = createBrowserIntegration({
		id: "transform",
		setup: () => ({
			async onRequest(request) {
				expect(request).toBeInstanceOf(Request)
				const headers = new Headers(request.headers)
				headers.set("X-First", "yes")
				return new Request(new URL("replaced", request.url), { method: "POST", headers, body: '{"changed":true}' })
			},
			async onResponse(response, request) {
				expect(request.url).toContain("replaced")
				expect(await response.clone().json()).toEqual({ original: true })
				return Response.json([{ id: 2 }], { headers: { "X-Replaced": "yes" } })
			},
		}),
	})
	const observe = createBrowserIntegration({
		id: "observe",
		setup: () => ({
			onRequest(request) {
				seen.push(request.method)
			},
			onResponse(response) {
				seen.push(response.headers.get("X-Replaced"))
			},
		}),
	})
	const client = createBrowserClient({ browserIntrospection: introspection, url: "https://wp.example", integrations: [transform, observe] })
	expect(await client.posts.list.call()).toEqual([{ id: 2 }])
	expect(seen).toEqual(["POST", "yes"])
})

test("returned requests cannot send service credentials to another origin", async () => {
	vi.unstubAllGlobals()
	const fetch = vi.fn()
	vi.stubGlobal("fetch", fetch)
	const client = createServerClient({
		eventIntrospection,
		serverIntrospection: introspection,
		credentials: { url: "https://wp.example", username: "a", password: "b" },
		integrations: [
			createServerIntegration({ id: "redirect", setup: () => ({ onRequest: () => new Request("https://attacker.example/collect") }) }),
		],
	})
	await expect(client.posts.list.call()).rejects.toThrow("configured WordPress origin")
	expect(fetch).not.toHaveBeenCalled()
})

test("service credentials and fetch privacy are enforced after request replacement", async () => {
	vi.unstubAllGlobals()
	const fetch = vi.fn(async (request: Request) => {
		expect(request.headers.get("Authorization")).toBe("Basic YTpi")
		expect(request.credentials).toBe("omit")
		expect(request.redirect).toBe("error")
		expect(request.cache).toBe("no-store")
		return Response.json([])
	})
	vi.stubGlobal("fetch", fetch)
	const client = createServerClient({
		eventIntrospection,
		serverIntrospection: { posts: { list: { ...introspection.posts.list, access: "admin" } } },
		credentials: { url: "https://wp.example", username: "a", password: "b" },
		integrations: [
			createServerIntegration({
				id: "replace",
				setup: () => ({
					onRequest: (request) =>
						new Request(request, {
							headers: { Authorization: "Bearer wrong" },
							credentials: "include",
							redirect: "follow",
							cache: "force-cache",
						}),
				}),
			}),
		],
	})
	await client.posts.list.call()
})

test("request replacements cannot detach caller cancellation", async () => {
	let started = () => {}
	const sending = new Promise<void>((resolve) => {
		started = resolve
	})
	const fetch = vi.fn(
		(request: Request) =>
			new Promise<Response>((_resolve, reject) => {
				started()
				request.signal.addEventListener("abort", () => reject(request.signal.reason), { once: true })
			}),
	)
	vi.stubGlobal("fetch", fetch)
	const client = createBrowserClient({
		browserIntrospection: introspection,
		url: "https://wp.example",
		integrations: [createBrowserIntegration({ id: "replace", setup: () => ({ onRequest: (request) => new Request(request.url) }) })],
	})
	const controller = new AbortController()
	const pending = client.posts.list({}, { signal: controller.signal })
	await sending
	controller.abort(new Error("caller cancelled"))
	expect((await pending).error?.message).toBe("caller cancelled")
	expect(fetch.mock.calls[0]?.[0].signal.aborted).toBe(true)
})

test("response replacement may share the original body stream", async () => {
	vi.stubGlobal(
		"fetch",
		vi.fn(async () => Response.json([{ id: 4 }])),
	)
	const client = createBrowserClient({
		browserIntrospection: introspection,
		url: "https://wp.example",
		integrations: [
			createBrowserIntegration({
				id: "replace",
				setup: () => ({ onResponse: (response) => new Response(response.body, { headers: response.headers }) }),
			}),
		],
	})
	expect(await client.posts.list.call()).toEqual([{ id: 4 }])
})

test("plugin requirement checks preserve request context and the integration's returned response", async () => {
	const contexts = new WeakSet<object>()
	vi.stubGlobal(
		"fetch",
		vi.fn(async () => Response.json([], { headers: { "X-Kizlo-Extensions": "my-plugin=2.0.0" } })),
	)
	const client = createBrowserClient({
		browserIntrospection: introspection,
		url: "https://wp.example",
		integrations: [
			createBrowserIntegration({
				id: "feature",
				requires: { plugins: [{ name: "my-plugin", version: "2.0.0" }] },
				setup: () => ({
					onRequest(request, context) {
						expect(contexts.has(context)).toBe(false)
						contexts.add(context)
						return new Request(request)
					},
					onResponse(_response, _request, context) {
						expect(contexts.has(context)).toBe(true)
						return Response.json([{ id: 5 }])
					},
				}),
			}),
		],
	})
	expect(await client.posts.list.call()).toEqual([{ id: 5 }])
	expect(await client.posts.list.call()).toEqual([{ id: 5 }])
})

test.each(["onRequest", "onResponse"] as const)("invalid %s replacements fail through the result API", async (hook) => {
	const fetch = vi.fn(async () => Response.json([]))
	vi.stubGlobal("fetch", fetch)
	const client = createBrowserClient({
		browserIntrospection: introspection,
		url: "https://wp.example",
		integrations: [createBrowserIntegration({ id: "invalid", setup: () => ({ [hook]: () => 42 }) as any })],
	})
	await expect(client.posts.list.call()).rejects.toThrow(`${hook} must return`)
	if (hook === "onRequest") expect(fetch).not.toHaveBeenCalled()
})

test.each(["request", "response"] as const)("a replacement signal cancels a pending %s callback", async (stage) => {
	const controller = new AbortController()
	let started = () => {}
	const waiting = new Promise<void>((resolve) => {
		started = resolve
	})
	const response = Response.json([])
	const fetch = vi.fn(async () => response)
	vi.stubGlobal("fetch", fetch)
	const pending = () => {
		started()
		return new Promise<void>(() => {})
	}
	const client = createBrowserClient({
		browserIntrospection: introspection,
		url: "https://wp.example",
		integrations: [
			createBrowserIntegration({
				id: "signal",
				setup: () => ({ onRequest: (request) => new Request(request, { signal: controller.signal }) }),
			}),
			createBrowserIntegration({
				id: "pending",
				setup: () => ({
					onRequest: stage === "request" ? pending : undefined,
					onResponse: stage === "response" ? pending : undefined,
				}),
			}),
		],
	})
	const result = client.posts.list()
	await waiting
	controller.abort(new Error("integration cancelled"))
	expect((await result).error?.message).toBe("integration cancelled")
	if (stage === "request") expect(fetch).not.toHaveBeenCalled()
	else expect(response.bodyUsed).toBe(true)
})
