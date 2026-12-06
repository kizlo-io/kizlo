import { cartCookieName } from "@kizlo/woocommerce/browser"
import type { CookiesAdapter } from "kizlo/browser"
import type { Provider } from "./auth"
import { wordpressUrl } from "./contract"

/** Isolate demo carts; native auth cookies keep their original names. */
export function providerCookies(adapter: CookiesAdapter, provider: Provider | null | (() => Promise<Provider | null>)): CookiesAdapter {
	const resolve = async () => (typeof provider === "function" ? provider() : provider)
	const name = cartCookieName(wordpressUrl)
	return {
		...adapter,
		getAll: async () => {
			const selected = await resolve()
			const cookies = (await adapter.getAll()) ?? []
			if (!selected) return cookies.filter((cookie) => !cookie.name.startsWith(`${name}-`))
			const scoped = `${name}-${selected}`
			return cookies.flatMap((cookie) =>
				cookie.name === scoped ? [{ ...cookie, name }] : cookie.name === name || cookie.name.startsWith(`${name}-`) ? [] : [cookie],
			)
		},
		setAll: async (cookies) => {
			const selected = await resolve()
			await adapter.setAll(
				cookies.map((cookie) => ({ ...cookie, name: selected && cookie.name === name ? `${name}-${selected}` : cookie.name })),
			)
		},
		delete_all: async (cookies) => {
			const selected = await resolve()
			await adapter.delete_all(
				cookies.map((cookie) => ({ ...cookie, name: selected && cookie.name === name ? `${name}-${selected}` : cookie.name })),
			)
		},
	}
}
