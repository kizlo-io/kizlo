import type { Cookie } from "@kizlo/shared"
import { parseSetCookie } from "cookie"
import type { CookiesAdapter } from "../shared/types"

/** Author a custom cookies adapter, typed against the {@link CookiesAdapter} contract. */
export function createCookiesAdapter(adapter: CookiesAdapter): CookiesAdapter {
	return adapter
}

/** Read cookie changes already queued on the current HTTP response. */
export function readResponseCookies(incoming: Cookie[], headers: Pick<Headers, "getSetCookie">): Cookie[] {
	const cookies = new Map(incoming.map(({ name, value }) => [name, value]))
	for (const header of headers.getSetCookie()) {
		const cookie = parseSetCookie(header)
		if (cookie.value === undefined) continue
		const expired = cookie.maxAge !== undefined ? cookie.maxAge <= 0 : cookie.expires && cookie.expires.getTime() <= Date.now()
		if (expired) cookies.delete(cookie.name)
		else cookies.set(cookie.name, cookie.value)
	}
	return [...cookies].map(([name, value]) => ({ name, value }))
}
