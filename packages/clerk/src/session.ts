import type { IntegrationHooks, IntegrationRequestContext } from "kizlo/browser"

export interface ClerkOptions {
	/** Override the runtime's default token source. Returning null explicitly selects a guest. */
	getToken?(): string | null | Promise<string | null>
}

export function sessionHooks(getToken: (context: IntegrationRequestContext) => string | null | Promise<string | null>): IntegrationHooks {
	return {
		async onRequest(request, context) {
			if (context.access === "admin") return
			const headers = new Headers(request.headers)
			headers.delete("Authorization")
			const token = await getToken(context)
			if (token !== null) {
				if (typeof token !== "string" || !/^[A-Za-z0-9_.-]+$/.test(token)) throw new TypeError("The session token is invalid")
				headers.set("Authorization", `Bearer ${token}`)
			}
			return new Request(request, { headers })
		},
	}
}
