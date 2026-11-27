import { signWebhook } from "@kizlo/shared"
import { expect, expectTypeOf, test, vi } from "vitest"
import type { WP_Event } from "../wordpress/types"
import { createEventHandler, createWebhookHandler, eventValidator } from "."

const inventory = {
	type: "inventory.changed",
	data: {
		type: "object",
		required: ["product_id", "quantity"],
		properties: { product_id: { type: "integer", minimum: 1 }, quantity: { type: "integer" } },
		additionalProperties: false,
	},
} as WP_Event<"inventory.changed", { product_id: number; quantity: number }>

function delivery(event: unknown): Request {
	const payload = JSON.stringify(event)
	const timestamp = new Date()
	return new Request("https://app.example/api/kizlo/webhooks", {
		method: "POST",
		body: payload,
		headers: {
			"webhook-id": "message_1",
			"webhook-timestamp": String(Math.floor(timestamp.getTime() / 1000)),
			"webhook-signature": signWebhook({ secret: "secret", payload, messageId: "message_1", timestamp }),
		},
	})
}

test("generated descriptors infer handler data and validate signed deliveries", async () => {
	const received = vi.fn()
	const event = createEventHandler(inventory, (event) => {
		expectTypeOf(event.type).toEqualTypeOf<"inventory.changed">()
		expectTypeOf(event.data.product_id).toEqualTypeOf<number>()
		received(event.data)
	})
	const handler = createWebhookHandler({ secret: "secret", events: [event] })
	expect((await handler(delivery({ type: "inventory.changed", data: { product_id: 42, quantity: 8 } }))).status).toBe(204)
	expect(received).toHaveBeenCalledWith({ product_id: 42, quantity: 8 })
	expect((await handler(delivery({ type: "inventory.changed", data: { product_id: "42", quantity: 8 } }))).status).toBe(422)
	expect(received).toHaveBeenCalledTimes(1)
	expect((await handler(new Request("https://app.example/api/kizlo/webhooks", { method: "POST", body: "{}" }))).status).toBe(403)
})

test("a consumer schema cannot weaken the registered producer contract", async () => {
	const received = vi.fn()
	const handler = createWebhookHandler({
		secret: "secret",
		eventIntrospection: { "inventory.changed": inventory },
		events: [createEventHandler(received)],
	})
	expect((await handler(delivery({ type: "inventory.changed", data: { quantity: 8 } }))).status).toBe(422)
	expect(received).not.toHaveBeenCalled()
})

test("collection constraints participate in exclusive union selection", () => {
	const schema = eventValidator({
		type: "custom.event",
		data: {
			oneOf: [
				{ type: "object", minProperties: 1, properties: { ids: { type: "array", uniqueItems: true, items: { type: "integer" } } } },
				{ type: "object", maxProperties: 0 },
			],
		},
	})
	expect(schema.safeParse({}).success).toBe(true)
	expect(schema.safeParse({ ids: [1, 2] }).success).toBe(true)
	expect(schema.safeParse({ ids: [1, 1] }).success).toBe(false)
	const objects = eventValidator({ type: "custom.event", data: { type: "array", uniqueItems: true, items: { type: "object" } } })
	expect(
		objects.safeParse([
			{ a: 1, b: 2 },
			{ b: 2, a: 1 },
		]).success,
	).toBe(false)
})

test("recursive local references validate payloads without dropping nested constraints", () => {
	const node = eventValidator({
		type: "tree.changed",
		data: {
			$ref: "#/$defs/node",
			$defs: {
				node: {
					type: "object",
					required: ["id"],
					properties: { id: { type: "integer" }, children: { type: "array", items: { $ref: "#/$defs/node" } } },
				},
			},
		},
	})
	expect(node.safeParse({ id: 1, children: [{ id: 2, children: [] }] }).success).toBe(true)
	expect(node.safeParse({ id: 1, children: [{ id: "2" }] }).success).toBe(false)
})
