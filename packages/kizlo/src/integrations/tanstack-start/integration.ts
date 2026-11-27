import { createServerIntegration } from "../../server"
import { startCookies } from "./cookies"
import { getStartRequestContext } from "./request-context"

/** Supply Start's request-scoped cookies and incoming request to every server integration. */
export function tanstackStart() {
	return createServerIntegration({
		id: "tanstack-start",
		order: -100,
		adapters: { cookies: startCookies(), requestContext: { get: getStartRequestContext } },
	})
}
