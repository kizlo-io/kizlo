import { expect, test, vi } from "vitest"
import { createHeadersAdapter, HeadersStorage } from "./headers"

test("headers are lazy, asynchronous, case insensitive, and never shared with callers", async () => {
	let incoming = new Headers({ Authorization: "Bearer first" })
	const getAll = vi.fn(async () => incoming)
	const store = new HeadersStorage(createHeadersAdapter({ getAll }))
	expect(getAll).not.toHaveBeenCalled()
	expect(await store.get("AUTHORIZATION")).toBe("Bearer first")
	expect(await store.has("authorization")).toBe(true)
	expect(await store.get("missing")).toBeNull()
	expect(await store.has("missing")).toBe(false)
	const copy = await store.getAll()
	copy.set("Authorization", "Bearer changed")
	expect(incoming.get("Authorization")).toBe("Bearer first")
	incoming = new Headers({ Authorization: "Bearer second" })
	expect(await store.get("Authorization")).toBe("Bearer second")
})

test("header adapter failures propagate instead of becoming guest requests", async () => {
	const store = new HeadersStorage({
		getAll: async () => {
			throw new Error("Request scope unavailable")
		},
	})
	await expect(store.get("authorization")).rejects.toThrow("Request scope unavailable")
})
