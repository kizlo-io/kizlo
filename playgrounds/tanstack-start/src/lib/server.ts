import { clerk } from "@kizlo/clerk/server"
import { signWebhook } from "@kizlo/shared"
import { woocommerce } from "@kizlo/woocommerce/server"
import { getRequestHeader } from "@tanstack/react-start/server"
import type { WP_RegisteredEvent } from "kizlo"
import { createEventHandler, createServerClient, createServerIntegration } from "kizlo/server"
import { startCookies, tanstackStart } from "kizlo/tanstack-start/react/server"
import { getTestCredentials } from "kizlo/test"
import { isProvider } from "./auth"
import { eventIntrospection, serverIntrospection, wordpressUrl } from "./contract"
import { providerCookies } from "./provider-cookies"
import { sessionHooks } from "./session"

type PostUpdated = Extract<WP_RegisteredEvent, { type: "post.updated" }>
const events: { id: string | null; received_at: string; event: PostUpdated }[] = []
// Local development only. Set the same secret in WordPress to receive real deliveries.
const secret = process.env.PLAYGROUND_WEBHOOK_SECRET || "kizlo-local-playground"

const playgroundEvents = createServerIntegration({
	id: "playground",
	events: [
		createEventHandler(eventIntrospection["post.updated"], (event, context) => {
			events.unshift({ id: context.request.headers.get("webhook-id"), received_at: new Date().toISOString(), event })
			events.splice(20)
		}),
	],
})

const fixture = getTestCredentials()
if (new URL(fixture.url).href !== new URL(wordpressUrl).href) {
	throw new Error("The service client requires the seeded test WordPress URL; local credentials cannot be sent to another CMS.")
}

export const server = createServerClient({
	serverIntrospection,
	eventIntrospection,
	siteSecret: secret,
	adapters: {
		cookies: providerCookies(startCookies(), async () => {
			const value = getRequestHeader("X-Playground-Provider") ?? null
			return isProvider(value) ? value : null
		}),
	},
	credentials: {
		url: fixture.url,
		username: fixture.users.admin.username,
		password: fixture.users.admin.applicationPassword,
	},
	integrations: [
		tanstackStart(),
		createServerIntegration({
			id: "playground-auth",
			order: -100,
			setup: (context) => {
				const clerkHooks = clerk().setup?.(context)
				const forwarded = sessionHooks(async () => {
					const authorization = await context.headers.get("Authorization")
					if (authorization === null) return null
					const token = /^Bearer[\t ]+(\S+)[\t ]*$/i.exec(authorization)?.[1]
					if (!token) throw new TypeError("Expected a Bearer session token")
					return token
				})
				return {
					onRequest: async (request, scope) =>
						(await context.headers.get("X-Playground-Provider")) === "clerk"
							? clerkHooks?.onRequest?.(request, scope)
							: forwarded.onRequest(request, scope),
				}
			},
		}),
		woocommerce(),
		playgroundEvents,
	],
})

export function getEvents() {
	return events.slice()
}

export function signedSample(valid: boolean) {
	const payload = JSON.stringify({ type: "post.updated", data: { post_id: valid ? 42 : "invalid", post_type: "post", affected_terms: {} } })
	const messageId = crypto.randomUUID()
	const timestamp = new Date()
	return {
		payload,
		headers: {
			"Content-Type": "application/json",
			"webhook-id": messageId,
			"webhook-timestamp": String(Math.floor(timestamp.getTime() / 1000)),
			"webhook-signature": signWebhook({ secret, payload, messageId, timestamp }),
		},
	}
}
