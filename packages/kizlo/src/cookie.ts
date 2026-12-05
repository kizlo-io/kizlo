import type { Cookie, CookieOptions, CookieWithOptions } from "@kizlo/shared"
import { parseCookie, stringifySetCookie } from "cookie"
import { readResponseCookies } from "./adapters/cookies"
import type { CookiesAdapter } from "./shared/types"

export class CookiesStorage {
	private readonly cookies?: CookiesAdapter

	constructor(cookies?: CookiesAdapter) {
		this.cookies = cookies
	}

	/** Keep pending operations isolated when an adapter resolves its jar asynchronously. */
	public async getScope(): Promise<object> {
		return this.cookies?.getScope ? this.cookies.getScope() : this
	}

	private adapter(): CookiesAdapter {
		if (!this.cookies) throw new TypeError("Configure a cookies adapter or mount your framework integration before using cookies")
		return this.cookies
	}

	public async get(): Promise<Cookie[]>
	public async get(name: string): Promise<string | null>
	public async get(name?: string): Promise<Cookie[] | (string | null)> {
		const cookies = (await Promise.resolve(this.adapter().getAll())) ?? []
		if (name) return cookies.find((item) => item.name === name)?.value ?? null
		return cookies
	}

	public async set(cookie: CookieWithOptions): Promise<void>
	public async set(cookies: CookieWithOptions[]): Promise<void>
	public async set(cookieOrCookies: CookieWithOptions | CookieWithOptions[]): Promise<void> {
		const cookies: CookieWithOptions[] = Array.isArray(cookieOrCookies) ? cookieOrCookies : [cookieOrCookies]
		const adapter = this.adapter()
		return await adapter.setAll(
			await Promise.all(
				cookies.map(async (cookie) => ({
					...cookie,
					options: { ...cookie.options, secure: cookie.options?.secure ?? (await adapter.isSecure?.()) ?? false },
				})),
			),
		)
	}

	public async delete(name: string, options?: CookieOptions): Promise<void>
	public async delete(cookies: { name: string; options?: CookieOptions }[]): Promise<void>
	public async delete(nameOrCookies: string | { name: string; options?: CookieOptions }[], options?: CookieOptions): Promise<void> {
		const adapter = this.adapter()
		const cookies = Array.isArray(nameOrCookies) ? nameOrCookies : [{ name: nameOrCookies, options }]
		return await adapter.delete_all(
			await Promise.all(
				cookies.map(async (cookie) => ({
					...cookie,
					options: { ...cookie.options, secure: cookie.options?.secure ?? (await adapter.isSecure?.()) ?? false },
				})),
			),
		)
	}
}

/** A webhook's incoming cookies and outgoing Set-Cookie headers, confined to that delivery. */
export function requestCookies(request: Request, headers: Headers): CookiesStorage {
	return new CookiesStorage({
		isSecure: () => new URL(request.url).protocol === "https:",
		getAll: () =>
			readResponseCookies(
				Object.entries(parseCookie(request.headers.get("cookie") ?? "")).flatMap(([name, value]) =>
					value === undefined ? [] : [{ name, value }],
				),
				headers,
			),
		setAll: (cookies) => {
			for (const { name, value, options } of cookies) headers.append("Set-Cookie", stringifySetCookie({ ...options, name, value }))
		},
		delete_all: (cookies) => {
			for (const { name, options } of cookies) headers.append("Set-Cookie", stringifySetCookie({ ...options, name, value: "", maxAge: 0 }))
		},
	})
}
