import { AsyncLocalStorage } from "node:async_hooks"
import type { CookieOptions } from "@kizlo/shared"
import { parseCookie } from "cookie"
import { readResponseCookies } from "../../adapters/cookies"
import { createServerIntegration } from "../../server"

/** Public Astro middleware services, typed structurally to keep Astro an optional peer. */
export interface AstroServiceContext {
	request: Request
	locals: object
	cookies: {
		set(name: string, value: string, options?: CookieOptions): void
		delete(name: string, options?: CookieOptions): void
		headers(): Iterable<string>
	}
}

const requests = new AsyncLocalStorage<AstroServiceContext>()

function current() {
	const context = requests.getStore()
	if (!context) throw new TypeError("Mount kizloMiddleware in Astro before using request services")
	return context
}

/** Mount as Astro's onRequest middleware; the client remains an exported constant. */
export function kizloMiddleware(context: AstroServiceContext, next: () => Promise<Response>): Promise<Response> {
	return requests.run(context, next)
}

export function astro() {
	return createServerIntegration({
		id: "astro",
		order: -100,
		adapters: {
			requestContext: {
				get: () => {
					const context = requests.getStore()
					return context ? { request: context.request, values: context.locals } : undefined
				},
			},
			headers: { getAll: () => current().request.headers },
			cookies: {
				getScope: () => current().cookies,
				isSecure: () => new URL(current().request.url).protocol === "https:",
				getAll() {
					const context = current()
					return readResponseCookies(
						Object.entries(parseCookie(context.request.headers.get("cookie") ?? "")).flatMap(([name, value]) =>
							value === undefined ? [] : [{ name, value }],
						),
						{ getSetCookie: () => [...context.cookies.headers()] },
					)
				},
				setAll(cookies) {
					for (const { name, value, options } of cookies) current().cookies.set(name, value, options)
				},
				delete_all(cookies) {
					for (const { name, options } of cookies) current().cookies.delete(name, options)
				},
			},
		},
	})
}
