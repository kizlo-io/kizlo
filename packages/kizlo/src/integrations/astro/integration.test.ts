import type { CookieOptions } from "@kizlo/shared"
import { stringifySetCookie } from "cookie"
import { expect, test } from "vitest"
import { createServerClient, createServerIntegration } from "../../server"
import { wpEndpoint } from "../../wordpress/endpoint"
import { type AstroServiceContext, astro, kizloMiddleware } from "./integration"

const introspection = {
	example: wpEndpoint({
		namespace: "kizlo/v1",
		access: "public",
		path: "/example",
		method: "GET",
		pathParameters: [],
		responseContentTypes: {},
	}),
}
function visitor(id: string): AstroServiceContext {
	const queued = new Map<string, string>()
	return {
		request: new Request("https://shop.example", { headers: { cookie: `visitor=${id}`, "x-visitor": id } }),
		locals: {},
		cookies: {
			set(name, value, options) {
				queued.set(name, stringifySetCookie({ name, value, ...options }))
			},
			delete(name, options) {
				queued.set(name, stringifySetCookie({ name, value: "", ...options, maxAge: 0 }))
			},
			headers: () => queued.values(),
		},
	}
}

test("Astro middleware resolves per-visitor headers and cookies for an exported client", async () => {
	const server = createServerClient({
		serverIntrospection: introspection,
		url: "https://wp.example",
		integrations: [
			astro(),
			createServerIntegration({
				id: "preferences",
				setup({ cookies, headers }) {
					return {
						client: {
							async run() {
								const initial = await cookies.get("visitor")
								const scope = await cookies.getScope()
								await cookies.set({ name: "visitor", value: `${initial}.updated`, options: { path: "/", maxAge: 60 } })
								await Promise.resolve()
								const updated = await cookies.get("visitor")
								expect(await cookies.getScope()).toBe(scope)
								await cookies.delete("visitor", { path: "/" })
								return { initial, updated, removed: await cookies.get("visitor"), visitor: await headers.get("x-visitor") }
							},
						},
					}
				},
			}),
		],
	})
	const results: unknown[] = await Promise.all(
		["a", "b"].map(async (id) => {
			let result: unknown
			await kizloMiddleware(visitor(id), async () => {
				result = await server.preferences.run()
				return new Response()
			})
			return result
		}),
	)
	expect(results).toEqual(["a", "b"].map((id) => ({ initial: id, updated: `${id}.updated`, removed: null, visitor: id })))
	await expect(server.preferences.run()).rejects.toThrow("Mount kizloMiddleware")
})

test("Astro Secure defaults follow the actual request and explicit cookie options win", async () => {
	const adapter = astro().adapters?.cookies
	if (!adapter) throw Error("Missing cookie adapter")
	const options: CookieOptions[] = []
	const context = visitor("a")
	context.cookies.set = (_name, _value, value) => {
		options.push(value ?? {})
	}
	const { CookiesStorage } = await import("../../cookie")
	const cookies = new CookiesStorage(adapter)
	await kizloMiddleware(context, async () => {
		await cookies.set({ name: "a", value: "a" })
		await cookies.set({ name: "b", value: "b", options: { secure: false } })
		return new Response()
	})
	expect(options.map((value) => value.secure)).toEqual([true, false])
})
