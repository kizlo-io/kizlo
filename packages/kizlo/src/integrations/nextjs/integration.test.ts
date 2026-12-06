import { AsyncLocalStorage } from "node:async_hooks"
import { clerk } from "@kizlo/clerk/server"
import { cartCookieName, woocommerce } from "@kizlo/woocommerce/server"
import { afterEach, expect, test, vi } from "vitest"
import { createServerClient } from "../../server"
import { wpEndpoint } from "../../wordpress/endpoint"
import { nextjs } from "./integration"

const { native } = vi.hoisted(() => ({ native: { get: (): { request: Request; jar: Jar } | undefined => undefined } }))
interface Jar {
	getAll(): { name: string; value: string }[]
	set(name: string, value: string): void
	delete(cookie: { name: string }): void
}
function current() {
	const value = native.get()
	if (!value) throw Error("No Next request")
	return value
}
vi.mock("next/headers", () => ({
	headers: async () => current().request.headers,
	cookies: async () => current().jar,
}))
const endpoint = (access: "public" | "custom" | "admin", path: string) =>
	wpEndpoint({
		access,
		namespace: "kizlo/v1",
		path,
		method: "GET",
		pathParameters: [],
		responseContentTypes: { "200": "application/json" },
	})
const introspection = {
	woocommerce: { kizlo: { cart: endpoint("custom", "/woocommerce/cart"), checkout: endpoint("custom", "/woocommerce/checkout") } },
	admin: endpoint("admin", "/admin"),
}
const cookieName = cartCookieName("https://wp.example")
function visitor(id: string, readonly = false) {
	const values = new Map([
		[cookieName, id],
		["__session", `${id}.jwt`],
	])
	const jar: Jar = {
		getAll: () => [...values].map(([name, value]) => ({ name, value })),
		set(name, value) {
			if (readonly) throw Error("Cookies cannot be modified during rendering")
			values.set(name, value)
		},
		delete({ name }) {
			if (readonly) throw Error("Cookies cannot be modified during rendering")
			values.delete(name)
		},
	}
	return { request: new Request("https://shop.example"), jar, values }
}
function client() {
	return createServerClient({
		serverIntrospection: introspection,
		credentials: { url: "https://wp.example", username: "admin", password: "secret" },
		integrations: [nextjs(), clerk(), woocommerce()],
	})
}
afterEach(() => vi.unstubAllGlobals())

test("an exported Next client is lazy and resolves cookies and auth separately for concurrent visitors", async () => {
	const storage = new AsyncLocalStorage<ReturnType<typeof visitor>>()
	native.get = () => storage.getStore()
	const server = client()
	vi.stubGlobal(
		"fetch",
		vi.fn(async (request: Request) => {
			await Promise.resolve()
			expect(request.headers.get("Authorization")).toBe(`Bearer ${request.headers.get("Cart-Token")}.jwt`)
			return Response.json({}, { headers: { "Cart-Token": `${request.headers.get("Cart-Token")}.updated` } })
		}),
	)
	const results = await Promise.all(
		["a", "b"].map((id) =>
			storage.run(visitor(id), async () => {
				await server.woocommerce.kizlo.cart.call()
				return storage.getStore()?.values.get(cookieName)
			}),
		),
	)
	expect(results).toEqual(["a.updated", "b.updated"])
})

test.each([true, false])("clearing cookies only invalidates that Next visitor's pending response (same visitor: %s)", async (same) => {
	const storage = new AsyncLocalStorage<ReturnType<typeof visitor>>()
	native.get = () => storage.getStore()
	const server = client()
	const a = visitor("a"),
		b = visitor("b")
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
	const call = storage.run(a, () => server.woocommerce.kizlo.cart.call())
	await pending
	await storage.run(same ? a : b, () => server.woocommerce.clearCartSession())
	finish(Response.json({}, { headers: { "Cart-Token": "a.updated" } }))
	await call
	expect(a.values.get(cookieName)).toBe(same ? undefined : "a.updated")
	expect(b.values.get(cookieName)).toBe(same ? "b" : undefined)
})

test("Next rendering can read an unchanged cart token, but new cookie writes fail visibly", async () => {
	const storage = new AsyncLocalStorage<ReturnType<typeof visitor>>()
	native.get = () => storage.getStore()
	const server = client()
	const fetch = vi
		.fn()
		.mockResolvedValueOnce(Response.json({}, { headers: { "Cart-Token": "a" } }))
		.mockResolvedValueOnce(Response.json({}, { headers: { "Cart-Token": "new.cart" } }))
	vi.stubGlobal("fetch", fetch)
	await storage.run(visitor("a", true), async () => {
		await expect(server.woocommerce.kizlo.cart.call()).resolves.toEqual({})
		await expect(server.woocommerce.kizlo.cart.call()).rejects.toThrow("Cookies cannot be modified")
		await expect(server.woocommerce.clearCartSession()).rejects.toThrow("Cookies cannot be modified")
	})
})

test("Next administrator calls do not need an active visitor scope", async () => {
	native.get = () => undefined
	const server = client()
	const fetch = vi.fn(async (request: Request) => {
		expect(request.headers.get("Authorization")).toBe(`Basic ${btoa("admin:secret")}`)
		return Response.json({})
	})
	vi.stubGlobal("fetch", fetch)
	await server.admin.call()
	expect(fetch).toHaveBeenCalledOnce()
})
