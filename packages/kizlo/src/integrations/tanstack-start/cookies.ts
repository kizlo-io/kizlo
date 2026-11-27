import { deleteCookie, getCookies, getRequest, getResponseHeaders, setCookie } from "@tanstack/start-server-core/request-response"
import { readResponseCookies } from "../../adapters/cookies"
import type { CookiesAdapter } from "../../shared/types"

export function startCookies(): CookiesAdapter {
	return {
		isSecure: () => new URL(getRequest().url).protocol === "https:",
		getAll: () =>
			readResponseCookies(
				Object.entries(getCookies()).flatMap(([name, value]) => (value === undefined ? [] : [{ name, value }])),
				getResponseHeaders(),
			),
		setAll: (cookies) => {
			for (const { name, value, options } of cookies) setCookie(name, value, options)
		},
		delete_all: (cookies) => {
			for (const { name, options } of cookies) deleteCookie(name, options)
		},
	}
}
