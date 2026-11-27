import { isProvider, type Provider } from "./auth"

export function requestProvider(request: Pick<Request, "url" | "headers">): Provider | null {
	const path = new URL(request.url).pathname
	const segment = /^\/auth\/(clerk|kinde|auth0|supabase|jwt)(?:\/|$)/.exec(path)?.[1] ?? null
	if (isProvider(segment)) return segment
	const header = request.headers.get("X-Playground-Provider")
	return path.startsWith("/_serverFn/") && isProvider(header) ? header : null
}
