import { clerk } from "@kizlo/clerk/browser"
import { woocommerce } from "@kizlo/woocommerce/browser"
import { parseCookie, stringifySetCookie } from "cookie"
import { type CookiesAdapter, createBrowserClient, createBrowserIntegration } from "kizlo/browser"
import type { GetToken, Provider } from "./auth"
import { browserIntrospection, wordpressUrl } from "./contract"
import { providerCookies } from "./provider-cookies"
import { sessionHooks } from "./session"

const cookies: CookiesAdapter = {
	isSecure: () => location.protocol === "https:",
	getAll: () => Object.entries(parseCookie(document.cookie)).flatMap(([name, value]) => (value === undefined ? [] : [{ name, value }])),
	setAll: (cookies) => {
		for (const cookie of cookies) {
			// biome-ignore lint/suspicious/noDocumentCookie: Match the SDK's cookie fallback in this local playground.
			document.cookie = stringifySetCookie({ ...cookie.options, name: cookie.name, value: cookie.value })
		}
	},
	delete_all: (cookies) => {
		for (const cookie of cookies) {
			// biome-ignore lint/suspicious/noDocumentCookie: Delete only the scoped cookie requested by the integration.
			document.cookie = stringifySetCookie({ ...cookie.options, name: cookie.name, value: "", maxAge: 0 })
		}
	},
}

export function getBrowserClient(getToken: GetToken = async () => null, provider: Provider | null = null) {
	return createBrowserClient({
		browserIntrospection,
		url: wordpressUrl,
		adapters: { cookies: providerCookies(cookies, provider) },
		integrations: [
			...(provider === "clerk"
				? [clerk()]
				: [createBrowserIntegration({ id: "playground-auth", order: -100, setup: () => sessionHooks(getToken) })]),
			woocommerce(),
		],
	})
}
