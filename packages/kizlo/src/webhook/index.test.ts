import { signWebhook } from "@kizlo/shared"
import { describe, expect, test, vi } from "vitest"
import { z } from "zod"
import { eventIntrospection } from "../../../../introspection"
import { createBrowserClient, wpEndpoint } from "../browser"
import { createServerClient, createServerIntegration } from "../server"
import type { WP_Result } from "../wordpress/types"
import { createEventHandler, createWebhookHandler } from "./index"

const secret = "test-only-secret"
function request(payload = JSON.stringify({ type: "settings.site.updated", data: null }), timestamp = new Date(), signingSecret = secret) {
	const messageId = "message-1"
	return new Request("https://shop.example/webhook", {
		method: "POST",
		body: payload,
		headers: {
			"webhook-id": messageId,
			"webhook-timestamp": String(Math.floor(timestamp.getTime() / 1000)),
			"webhook-signature": signWebhook({ secret: signingSecret, messageId, timestamp, payload }),
		},
	})
}

describe("standalone webhooks", () => {
	test("verifies the raw signature and passes the event and request", async () => {
		const handler = vi.fn()
		const receive = createWebhookHandler({ eventIntrospection, secret, events: [createEventHandler(handler)] })
		const input = request()
		const response = await receive(input)
		expect(response.status).toBe(204)
		expect(response.headers.get("Cache-Control")).toBe("private, no-store")
		expect(handler).toHaveBeenCalledWith({ type: "settings.site.updated", data: null }, expect.objectContaining({ request: input }))
	})
	test.each(["forged", "expired"])("rejects %s signatures before dispatch", async (kind) => {
		const handler = vi.fn()
		const receive = createWebhookHandler({ eventIntrospection, secret, events: [createEventHandler(handler)] })
		const input = kind === "forged" ? request(undefined, undefined, "wrong") : request(undefined, new Date(Date.now() - 600_000))
		expect((await receive(input)).status).toBe(403)
		expect(handler).not.toHaveBeenCalled()
	})
	test("rejects malformed signed events and oversized bodies", async () => {
		const receive = createWebhookHandler({ eventIntrospection, secret })
		expect((await receive(request("invalid json"))).status).toBe(403)
		expect((await receive(request('{"data":null}'))).status).toBe(400)
		expect((await receive(request("x".repeat(1024 * 1024 + 1)))).status).toBe(413)
		expect((await receive(new Request("https://shop.example/webhook"))).status).toBe(405)
	})
	test.each(["retry", "log"] as const)("uses %s failure policy", async (failureMode) => {
		const logger = { error: vi.fn() }
		const receive = createWebhookHandler({
			eventIntrospection,
			secret,
			logger,
			events: [
				{
					...createEventHandler(() => {
						throw Error("provider unavailable")
					}),
					failureMode,
				},
			],
		})
		expect((await receive(request())).status).toBe(failureMode === "retry" ? 503 : 204)
		expect(logger.error).toHaveBeenCalledOnce()
	})
})

describe("integration webhook handlers", () => {
	test("dispatches built-in events to integration and standalone handlers without running client setup", async () => {
		const setup = vi.fn(() => ({}))
		const integrated = vi.fn()
		const standalone = vi.fn()
		const integrations = [createServerIntegration({ id: "content", setup, events: [createEventHandler(integrated)] })]
		const receive = createWebhookHandler({ eventIntrospection, secret, integrations, events: [createEventHandler(standalone)] })
		expect((await receive(request())).status).toBe(204)
		expect(integrated).toHaveBeenCalledOnce()
		expect(standalone).toHaveBeenCalledOnce()
		expect(setup).not.toHaveBeenCalled()
	})

	test("an event-only integration validates and receives its custom event payload", async () => {
		const handler = vi.fn()
		const receive = createWebhookHandler({
			eventIntrospection,
			secret,
			integrations: [
				createServerIntegration({
					id: "reviews",
					events: [
						createEventHandler(
							[{ types: ["review.created"], data: z.object({ review_id: z.number().int(), rating: z.number() }) }],
							handler,
						),
					],
				}),
			],
		})
		const event = { type: "review.created", data: { review_id: 7, rating: 5 } }
		expect((await receive(request(JSON.stringify(event)))).status).toBe(204)
		expect(handler).toHaveBeenCalledWith(event, expect.objectContaining({ request: expect.any(Request) }))
		handler.mockClear()
		expect((await receive(request(JSON.stringify({ type: "review.created", data: { review_id: "bad" } })))).status).toBe(204)
		expect(handler).not.toHaveBeenCalled()
	})

	test.each(["retry", "log"] as const)("integration failures preserve the %s acknowledgement policy", async (failureMode) => {
		const other = vi.fn()
		const receive = createWebhookHandler({
			eventIntrospection,
			secret,
			logger: { error: vi.fn() },
			integrations: [
				createServerIntegration({
					id: "search",
					events: [
						{
							...createEventHandler(() => {
								throw Error("search unavailable")
							}),
							failureMode,
						},
					],
				}),
			],
			events: [createEventHandler(other)],
		})
		expect((await receive(request())).status).toBe(failureMode === "retry" ? 503 : 204)
		expect(other).toHaveBeenCalledOnce()
	})

	test("required integration schemas reject malformed custom data before dispatch", async () => {
		const handler = vi.fn()
		const receive = createWebhookHandler({
			eventIntrospection,
			secret,
			logger: { error: vi.fn() },
			integrations: [
				createServerIntegration({
					id: "reviews",
					events: [
						{
							...createEventHandler([{ types: ["review.created"], data: z.object({ review_id: z.number() }) }], handler),
							failureMode: "retry",
						},
					],
				}),
			],
		})
		expect((await receive(request(JSON.stringify({ type: "review.created", data: { review_id: "bad" } })))).status).toBe(422)
		expect(handler).not.toHaveBeenCalled()
	})

	test("forged signatures cannot invoke an integration handler", async () => {
		const handler = vi.fn()
		const receive = createWebhookHandler({
			eventIntrospection,
			secret,
			integrations: [createServerIntegration({ id: "content", events: [createEventHandler(handler)] })],
		})
		expect((await receive(request(undefined, undefined, "forged"))).status).toBe(403)
		expect(handler).not.toHaveBeenCalled()
	})

	test("duplicate integration IDs cannot register work twice", () => {
		const integration = createServerIntegration({ id: "content", events: [] })
		expect(() => createWebhookHandler({ eventIntrospection, secret, integrations: [integration, integration] })).toThrow(
			"Duplicate integration",
		)
	})

	test("JavaScript callers cannot mount browser integrations in the standalone receiver", () => {
		expect(() =>
			createWebhookHandler({ eventIntrospection, secret, integrations: [{ id: "browser", target: "browser", events: [] }] as any }),
		).toThrow("server integrations")
	})
})

describe("server client handler", () => {
	const credentials = { url: "https://wp.example", username: "admin", password: "test-password" }
	const introspection = {
		posts: wpEndpoint<Record<string, never>, WP_Result<{ id: number }, never>>({
			access: "public",
			namespace: "wp/v2",
			path: "/posts",
			method: "GET",
			pathParameters: [],
			responseContentTypes: { "200": "application/json" },
		}),
	}

	test("exports a detached handler using the same integrations and signing secret", async () => {
		const setup = vi.fn(() => ({}))
		const handle = vi.fn()
		const server = createServerClient({
			eventIntrospection,
			serverIntrospection: introspection,
			credentials,
			siteSecret: secret,
			integrations: [createServerIntegration({ id: "content", setup, events: [createEventHandler(handle)] })],
		})
		const { handler: POST } = server
		expect(await POST(request())).toMatchObject({ status: 204 })
		expect(handle).toHaveBeenCalledOnce()
		expect(setup).toHaveBeenCalledOnce()
		expect((await POST(request(undefined, undefined, "forged"))).status).toBe(403)
		expect(handle).toHaveBeenCalledOnce()
		expect(Object.hasOwn(server, "handler")).toBe(true)
		expect(server.handler).toBe(POST)
	})

	test("handler export does not mutate shared introspection or affect direct calls", async () => {
		const fetch = vi.fn(async () => Response.json({ id: 3 }))
		vi.stubGlobal("fetch", fetch)
		try {
			const server = createServerClient({ eventIntrospection, serverIntrospection: introspection, credentials, siteSecret: secret })
			vi.stubGlobal("window", {})
			const browser = createBrowserClient({ browserIntrospection: introspection, url: credentials.url })
			vi.unstubAllGlobals()
			vi.stubGlobal("fetch", fetch)
			expect(Object.hasOwn(introspection, "handler")).toBe(false)
			expect("handler" in browser).toBe(false)
			expect(await server.posts.call()).toEqual({ id: 3 })
			expect((await server.handler(request())).status).toBe(204)
			expect(fetch).toHaveBeenCalledOnce()
		} finally {
			vi.unstubAllGlobals()
		}
	})

	test("missing signing configuration fails closed while service-only clients remain usable", async () => {
		const handler = vi.fn()
		expect(() =>
			createServerClient({
				eventIntrospection,
				serverIntrospection: introspection,
				credentials,
				integrations: [createServerIntegration({ id: "content", events: [createEventHandler(handler)] })],
			}),
		).toThrow("siteSecret")
		const server = createServerClient({ eventIntrospection, serverIntrospection: introspection, credentials })
		await expect(server.handler(request())).rejects.toThrow("siteSecret")
		expect(handler).not.toHaveBeenCalled()
	})

	test("handler cannot shadow generated APIs or integration helper namespaces", () => {
		expect(() =>
			createServerClient({ eventIntrospection, serverIntrospection: { handler: introspection.posts }, credentials, siteSecret: secret }),
		).toThrow('"handler" is reserved')
		expect(() =>
			createServerClient({
				eventIntrospection,
				serverIntrospection: introspection,
				credentials,
				integrations: [createServerIntegration({ id: "handler", setup: () => ({ client: { run: () => {} } }) })],
			}),
		).toThrow('"handler" is reserved')
	})
})
