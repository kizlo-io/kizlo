import { createServerIntegration, type IntegrationRequestContext } from "kizlo/server"
import { type ClerkOptions, sessionHooks } from "./session"

export type { ClerkOptions } from "./session"

export function clerk(options: ClerkOptions = {}) {
	return createServerIntegration({
		id: "clerk",
		order: -100,
		setup: () => sessionHooks(options.getToken ?? requestToken),
	})
}

async function requestToken(context: IntegrationRequestContext): Promise<string | null> {
	if (context.runtime !== "server") return null
	const authorization = await context.headers.get("Authorization")
	if (authorization !== null) {
		const match = /^Bearer[\t ]+(\S+)[\t ]*$/i.exec(authorization)
		if (!match?.[1]) throw new TypeError("Expected a Bearer session token in the incoming Authorization header")
		return match[1]
	}
	return context.cookies.get("__session")
}
