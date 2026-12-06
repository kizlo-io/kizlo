import { cartCookieName } from "@kizlo/woocommerce/browser"
import type { CookiesAdapter } from "kizlo/browser"
import { describe, expect, it } from "vitest"
import { wordpressUrl } from "./contract"
import { providerCookies } from "./provider-cookies"

describe("parallel provider cookie jars", () => {
	it("keeps carts separate while leaving native auth cookies untouched", async () => {
		const name = cartCookieName(wordpressUrl)
		const jar = new Map([
			["__session", "clerk-session"],
			["kinde-access-token", "kinde-session"],
			["sb-project-auth-token", "supabase-session"],
		])
		const adapter: CookiesAdapter = {
			getAll: () => [...jar].map(([name, value]) => ({ name, value })),
			setAll: (cookies) => {
				for (const cookie of cookies) jar.set(cookie.name, cookie.value)
			},
			delete_all: (cookies) => {
				for (const cookie of cookies) jar.delete(cookie.name)
			},
		}
		const clerk = providerCookies(adapter, "clerk")
		const auth0 = providerCookies(adapter, "auth0")
		await clerk.setAll([{ name, value: "clerk-cart" }])
		await auth0.setAll([{ name, value: "auth0-cart" }])
		expect((await clerk.getAll())?.find((cookie) => cookie.name === name)?.value).toBe("clerk-cart")
		expect((await auth0.getAll())?.find((cookie) => cookie.name === name)?.value).toBe("auth0-cart")
		await clerk.delete_all([{ name }])
		expect(jar.get(`${name}-auth0`)).toBe("auth0-cart")
		expect(jar.get("__session")).toBe("clerk-session")
		expect(jar.get("kinde-access-token")).toBe("kinde-session")
		expect(jar.get("sb-project-auth-token")).toBe("supabase-session")
	})
	it("resolves the provider lazily for each server request", async () => {
		let provider = "clerk" as "clerk" | "auth0"
		const name = cartCookieName(wordpressUrl)
		const cookies = providerCookies(
			{
				getAll: () => [
					{ name: `${name}-clerk`, value: "c" },
					{ name: `${name}-auth0`, value: "a" },
				],
				setAll: () => {},
				delete_all: () => {},
			},
			async () => provider,
		)
		expect((await cookies.getAll())?.[0]?.value).toBe("c")
		provider = "auth0"
		expect((await cookies.getAll())?.[0]?.value).toBe("a")
	})
})
