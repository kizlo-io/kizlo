import { createBrowserIntegration } from "kizlo/browser"
import { type ClerkOptions, sessionHooks } from "./session"

export type { ClerkOptions } from "./session"

export function clerk(options: ClerkOptions = {}) {
	return createBrowserIntegration({
		id: "clerk",
		order: -100,
		setup: () => sessionHooks(options.getToken ?? browserToken),
	})
}

function browserToken(): string | null | Promise<string | null> {
	const clerk = (
		window as Window & {
			Clerk?: {
				loaded?: boolean
				status?: string
				session?: { getToken(): Promise<string | null> } | null
			}
		}
	).Clerk
	const ready = clerk?.status === undefined ? clerk?.loaded === true : clerk.status === "ready" || clerk.status === "degraded"
	if (!ready || clerk?.session === undefined) {
		throw new TypeError("Initialize Clerk before making browser requests, or provide a getToken override")
	}
	return clerk.session === null ? null : clerk.session.getToken()
}
