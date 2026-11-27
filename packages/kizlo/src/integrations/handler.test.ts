import { signWebhook } from "@kizlo/shared"
import { expect, test, vi } from "vitest"
import { eventIntrospection } from "../../../../introspection"
import { createEventHandler, createServerClient, createServerIntegration } from "../server"
import { wpEndpoint } from "../wordpress/endpoint"
import type { WP_Result } from "../wordpress/types"
import { toAstroHandler } from "./astro/api"
import { toNextJsHandler } from "./nextjs/api"
import { createApiHandlers } from "./tanstack-start/api"

const methods = ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"] as const

test.each(["next", "start"] as const)("%s wrapper delegates every method and returns the same response", async (framework) => {
	const response = new Response(null, { status: 204, headers: { "X-Kizlo": "yes" } })
	const handler = vi.fn((_request: Request) => response)
	const routes = framework === "next" ? toNextJsHandler(handler) : createApiHandlers(handler)
	for (const method of methods) {
		const request = new Request("https://app.example/api/kizlo/webhooks", { method })
		const result = framework === "next" ? toNextJsHandler(handler)[method](request) : createApiHandlers(handler)[method]({ request })
		expect(await result).toBe(response)
		expect(handler).toHaveBeenLastCalledWith(request)
	}
	expect(Object.keys(routes)).toEqual(methods)
})

test.each(["next", "astro", "start"] as const)("%s wrapper preserves async responses and rejected handlers", async (framework) => {
	const request = new Request("https://app.example/api/kizlo/webhooks", { method: "POST" })
	const response = Response.json({ ok: true })
	const adapt = (handler: (request: Request) => Promise<Response>) =>
		framework === "next"
			? toNextJsHandler(handler).POST(request)
			: framework === "astro"
				? toAstroHandler(handler)({ request })
				: createApiHandlers(handler).POST({ request })
	expect(await adapt(async () => response)).toBe(response)
	await expect(
		adapt(async () => {
			throw Error("failed")
		}),
	).rejects.toThrow("failed")
})

test("Astro unwraps the request without passing the framework context", async () => {
	const request = new Request("https://app.example/api/kizlo/webhooks", { method: "POST" })
	const response = new Response(null, { status: 204 })
	const handler = vi.fn((_request: Request) => response)
	const route = toAstroHandler(handler)
	expect(await route({ request })).toBe(response)
	expect(handler).toHaveBeenCalledExactlyOnceWith(request)
})

test.each(["next", "astro", "start"] as const)("%s wrapper delivers signed events through server.handler", async (framework) => {
	const event = vi.fn()
	const server = createServerClient({
		eventIntrospection,
		serverIntrospection: {
			posts: wpEndpoint<Record<string, never>, WP_Result<unknown, never>>({
				access: "public",
				namespace: "wp/v2",
				path: "/posts",
				method: "GET",
				pathParameters: [],
				responseContentTypes: {},
			}),
		},
		credentials: { url: "https://wp.example", username: "a", password: "b" },
		siteSecret: "test-secret",
		integrations: [createServerIntegration({ id: "content", events: [createEventHandler(event)] })],
	})
	const payload = JSON.stringify({ type: "settings.site.updated", data: null })
	const timestamp = new Date()
	const request = new Request("https://app.example/api/kizlo/webhooks", {
		method: "POST",
		body: payload,
		headers: {
			"webhook-id": "framework-event",
			"webhook-timestamp": String(Math.floor(timestamp.getTime() / 1000)),
			"webhook-signature": signWebhook({ secret: "test-secret", messageId: "framework-event", timestamp, payload }),
		},
	})
	const response =
		framework === "next"
			? await toNextJsHandler(server.handler).POST(request)
			: framework === "astro"
				? await toAstroHandler(server.handler)({ request })
				: await createApiHandlers(server.handler).POST({ request })
	expect(response.status).toBe(204)
	expect(event).toHaveBeenCalledWith({ type: "settings.site.updated", data: null }, expect.objectContaining({ request }))
})
