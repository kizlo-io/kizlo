import { stringifySetCookie } from "cookie"
import type { CookiesAdapter } from "../shared/types"

/** Generic browser cookie access; feature integrations own names and cookie options. */
export function browserCookies(): CookiesAdapter {
	return {
		isSecure: () => document.location.protocol === "https:",
		getAll() {
			return document.cookie.split(";").flatMap((entry) => {
				const separator = entry.indexOf("=")
				if (separator < 0) return []
				try {
					return [{ name: entry.slice(0, separator).trim(), value: decodeURIComponent(entry.slice(separator + 1)) }]
				} catch {
					return []
				}
			})
		},
		setAll(cookies) {
			for (const { name, value, options } of cookies) {
				// biome-ignore lint/suspicious/noDocumentCookie: Support browsers without the Cookie Store API.
				document.cookie = stringifySetCookie({ ...options, name, value })
			}
		},
		delete_all(cookies) {
			for (const { name, options } of cookies) {
				// biome-ignore lint/suspicious/noDocumentCookie: Support browsers without the Cookie Store API.
				document.cookie = stringifySetCookie({ ...options, name, value: "", maxAge: 0 })
			}
		},
	}
}
