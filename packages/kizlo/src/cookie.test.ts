import { expect, test, vi } from "vitest"
import { CookiesStorage } from "./cookie"

test("cookie adapters resolve Secure lazily for writes and deletes and honor explicit options", async () => {
	let secure = false
	const isSecure = vi.fn(async () => secure)
	const setAll = vi.fn()
	const delete_all = vi.fn()
	const storage = new CookiesStorage({ getAll: () => [], isSecure, setAll, delete_all })
	expect(isSecure).not.toHaveBeenCalled()
	await storage.set({ name: "cart", value: "local" })
	expect(setAll.mock.calls[0]?.[0][0].options.secure).toBe(false)
	secure = true
	await storage.set({ name: "cart", value: "production", options: { path: "/" } })
	expect(setAll.mock.calls[1]?.[0][0].options).toEqual({ path: "/", secure: true })
	await storage.delete("cart", { path: "/" })
	expect(delete_all.mock.calls[0]?.[0][0].options).toEqual({ path: "/", secure: true })
	await storage.set({ name: "cart", value: "override", options: { secure: false } })
	expect(setAll.mock.calls[2]?.[0][0].options.secure).toBe(false)
	expect(isSecure).toHaveBeenCalledTimes(3)
})
