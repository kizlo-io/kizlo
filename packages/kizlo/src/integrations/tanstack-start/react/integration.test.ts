import { AsyncLocalStorage } from "node:async_hooks"
import { parseCookie, stringifySetCookie } from "cookie"
import { expect, test, vi } from "vitest"
import { createServerClient, createServerIntegration } from "../../../server"
import { wpEndpoint } from "../../../wordpress/endpoint"
import { tanstackStart as solidStart } from "../solid/server"
import { tanstackStart } from "./integration"

const { current } = vi.hoisted(() => ({ current: { get: (): { request: Request; headers: Headers } | undefined => undefined } }))
function scope() {
	const value = current.get()
	if (!value) throw new Error("Missing Start request")
	return value
}

vi.mock("@tanstack/start-server-core/request-response", () => ({
	getRequest: () => scope().request,
	getCookies: () => parseCookie(scope().request.headers.get("cookie") ?? ""),
	getResponseHeaders: () => scope().headers,
	setCookie: (name: string, value: string, options: object) =>
		scope().headers.append("Set-Cookie", stringifySetCookie({ ...options, name, value })),
	deleteCookie: (name: string, options: object) =>
		scope().headers.append("Set-Cookie", stringifySetCookie({ ...options, name, value: "", maxAge: 0 })),
}))
vi.mock("@tanstack/start-client-core", () => ({ getGlobalStartContext: () => ({}) }))

test.each([tanstackStart, solidStart])(
	"Start supplies lazy request services and reads queued cookie writes without shared session storage (%#)",
	async (framework) => {
		const storage = new AsyncLocalStorage<{ request: Request; headers: Headers }>()
		current.get = () => storage.getStore()
		const client = createServerClient({
			serverIntrospection: {
				example: wpEndpoint({
					namespace: "kizlo/v1",
					access: "public",
					path: "/example",
					method: "GET",
					pathParameters: [],
					responseContentTypes: {},
				}),
			},
			url: "https://wp.example",
			integrations: [
				createServerIntegration({
					id: "example",
					setup(context) {
						expect("invokedBy" in context).toBe(false)
						return {
							client: {
								async run() {
									const initial = await context.cookies.get("visitor")
									await context.cookies.set({ name: "visitor", value: `${initial}.updated`, options: { path: "/", maxAge: 60 } })
									await Promise.resolve()
									const updated = await context.cookies.get("visitor")
									await context.cookies.delete("visitor", { path: "/" })
									return { initial, updated, cleared: await context.cookies.get("visitor"), visitor: await context.headers.get("visitor") }
								},
							},
						}
					},
				}),
				framework(),
			],
		})
		const results = await Promise.all(
			["a", "b"].map((visitor) =>
				storage.run(
					{
						request: new Request(`https://shop.example/${visitor}`, { headers: { cookie: `visitor=${visitor}`, visitor } }),
						headers: new Headers(),
					},
					() => client.example.run(),
				),
			),
		)
		expect(results).toEqual(
			["a", "b"].map((visitor) => ({
				initial: visitor,
				updated: `${visitor}.updated`,
				cleared: null,
				visitor,
			})),
		)
	},
)
