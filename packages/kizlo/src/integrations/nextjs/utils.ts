import { cookies, headers } from "next/headers"
import type { HeadersAdapter } from "../../adapters/headers"
import type { CookiesAdapter } from "../../shared/types"

export function createNextHeadersInterface(): HeadersAdapter {
	return {
		getAll: () => headers(),
	}
}

export function createNextCookiesInterface(): CookiesAdapter {
	return {
		getScope: () => cookies(),
		isSecure: () => process.env.NODE_ENV === "production",
		getAll: async () => {
			const cookie = await cookies()
			return cookie.getAll()
		},
		setAll: async (cookieList) => {
			const cookieJar = await cookies()

			for (const cookie of cookieList) cookieJar.set(cookie.name, cookie.value, cookie.options)
		},
		delete_all: async (cookieList) => {
			const cookieJar = await cookies()

			for (const cookie of cookieList) cookieJar.delete({ name: cookie.name, ...cookie.options })
		},
	}
}

/**
 * Wrap a core route handler in a lazily-initialised `unstable_cache` keyed by
 * `cacheTag`, serving the handler's text body with a fixed `Content-Type`. The
 * cache import is deferred so the module stays loadable outside a Next request.
 */
export function createCachedTextRoute(handler: (request: Request) => Promise<Response>, cacheTag: string, contentType: string) {
	let getBody: (() => Promise<string>) | undefined

	return async function GET(request: Request): Promise<Response> {
		if (!getBody) {
			const { unstable_cache } = await import("next/cache")
			getBody = unstable_cache(async () => (await handler(request)).text(), [cacheTag], { tags: [cacheTag] })
		}

		return new Response(await getBody(), { headers: { "Content-Type": contentType } })
	}
}
