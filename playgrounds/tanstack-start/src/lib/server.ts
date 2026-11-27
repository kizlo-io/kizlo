import { clerk } from "@kizlo/clerk/server"
import { signWebhook } from "@kizlo/shared"
import { woocommerce } from "@kizlo/woocommerce/server"
import type { WP_RegisteredEvent } from "kizlo"
import { createEventHandler, createServerClient, createServerIntegration } from "kizlo/server"
import { tanstackStart } from "kizlo/tanstack-start/react/server"
import { getTestCredentials } from "kizlo/test"
import { eventIntrospection, serverIntrospection, wordpressUrl } from "./contract"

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
	credentials: {
		url: fixture.url,
		username: fixture.users.admin.username,
		password: fixture.users.admin.applicationPassword,
	},
	integrations: [tanstackStart(), clerk(), woocommerce(), playgroundEvents],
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
