import assert from "node:assert/strict"
import { signWebhook } from "@kizlo/shared"

const url = process.env.PLAYGROUND_URL || "http://localhost:3001"
const secret = process.env.PLAYGROUND_WEBHOOK_SECRET || "kizlo-local-playground"
const page = await fetch(url)
assert.equal(page.status, 200)
assert.match(await page.text(), /Kizlo playground/)

for (const provider of ["clerk", "kinde", "auth0", "supabase", "jwt"]) {
	const response = await fetch(new URL(`/auth/${provider}`, url))
	assert.equal(response.status, 200, `Expected the ${provider} test page to load independently`)
}

for (const [postId, signed, expected] of [
	[42, true, 204],
	["invalid", true, 422],
	[42, false, 403],
]) {
	const payload = JSON.stringify({ type: "post.updated", data: { post_id: postId, post_type: "post" } })
	const messageId = crypto.randomUUID()
	const timestamp = new Date()
	const headers = {
		"Content-Type": "application/json",
		"webhook-id": messageId,
		"webhook-timestamp": String(Math.floor(timestamp.getTime() / 1000)),
		"webhook-signature": signed ? signWebhook({ secret, payload, messageId, timestamp }) : "v1,invalid",
	}
	const response = await fetch(new URL("/api/kizlo/webhooks", url), { method: "POST", headers, body: payload })
	assert.equal(response.status, expected, `Expected ${expected} for ${JSON.stringify({ postId, signed })}`)
}

console.log("Playground smoke passed: home and five auth pages 200, valid event 204, invalid payload 422, invalid signature 403.")
