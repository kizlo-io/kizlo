import { signWebhook } from "@kizlo/shared"
import { afterEach, expect, test, vi } from "vitest"
import { eventIntrospection } from "../../../../../introspection"
import { geoCloudflareNext } from "../../adapters/geo.cloudflare"
import { createServerIntegration } from "../../server"
import { createWebhookHandler, type WebhookContext } from "../../webhook"
import { WordPressTransport } from "../../wordpress/transport"
import { nextRevalidation } from "./revalidate"

const { currentHeaders } = vi.hoisted(() => ({ currentHeaders: { value: new Headers() } }))
vi.mock("next/headers", () => ({ headers: () => currentHeaders.value }))
afterEach(() => {
	vi.unstubAllGlobals()
	currentHeaders.value = new Headers()
})

test("a WooCommerce settings change revalidates the whole layout", async () => {
	const revalidatePath = vi.fn()
	const revalidateTag = vi.fn()
	const handler = nextRevalidation({ revalidatePath, revalidateTag, sitemap: false })

	await handler?.handler({ type: "settings.woocommerce.updated", data: null }, {} as WebhookContext)

	expect(revalidatePath).toHaveBeenCalledWith("/", "layout")
})

test("the revalidation handler reads the current Next.js request headers", async () => {
	const geo = geoCloudflareNext()
	const getClientIp = async () => (await geo.getConnInfo(null)).ip
	const transport = new WordPressTransport({
		credentials: { url: "https://wp.example", username: "admin", password: "secret" },
		getClientIp,
	})
	const forwarded: (string | null)[] = []
	vi.stubGlobal(
		"fetch",
		vi.fn(async (request: Request) => {
			forwarded.push(request.headers.get("x-real-ip"))
			return Response.json({})
		}),
	)
	const regenerate = async () => {
		await transport.get("wp-json/kizlo/v1/settings", {})
		return []
	}
	const revalidatePath = vi.fn()
	const revalidateTag = vi.fn()
	const event = nextRevalidation({ paths: regenerate, revalidatePath, revalidateTag })
	if (!event) throw new Error("Expected Next.js revalidation to be enabled")
	for (const ip of ["203.0.113.1", "2001:db8::2"]) {
		currentHeaders.value = new Headers({ "cf-connecting-ip": ip })
		await event.handler({ type: "settings.site.updated", data: null }, {} as WebhookContext)
	}
	currentHeaders.value = new Headers()
	await event.handler({ type: "settings.site.updated", data: null }, {} as WebhookContext)
	expect(forwarded).toEqual(["203.0.113.1", "2001:db8::2", null])
	expect(revalidatePath).toHaveBeenCalledWith("/", "layout")
	expect(revalidateTag).toHaveBeenCalledWith("kizlo:robots", { expire: 0 })
})

test("a signed content event reaches the revalidator supplied by an integration", async () => {
	const revalidatePath = vi.fn()
	const revalidateTag = vi.fn()
	const integrations = [
		createServerIntegration({
			id: "next-cache",
			events: [{ ...nextRevalidation({ revalidatePath, revalidateTag }), failureMode: "retry" }],
		}),
	]
	const payload = JSON.stringify({
		type: "post.updated",
		data: { post_id: 7, post_type: "post", url: "https://shop.example/blog/changed" },
	})
	const timestamp = new Date()
	const receive = createWebhookHandler({ eventIntrospection, secret: "test-secret", integrations })
	const response = await receive(
		new Request("https://shop.example/api/kizlo/webhooks", {
			method: "POST",
			body: payload,
			headers: {
				"webhook-id": "content-7",
				"webhook-timestamp": String(Math.floor(timestamp.getTime() / 1000)),
				"webhook-signature": signWebhook({ secret: "test-secret", messageId: "content-7", timestamp, payload }),
			},
		}),
	)
	expect(response.status).toBe(204)
	expect(revalidatePath).toHaveBeenCalledWith("/blog/changed")
	expect(revalidateTag).toHaveBeenCalledWith("kizlo:sitemap", { expire: 0 })
})
