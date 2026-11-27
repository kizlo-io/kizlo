import type { ServerRoute, ServerRouteContext } from "./utils"

/** The server client's native Request/Response handler. */
export type KizloHandler = (request: Request) => Promise<Response> | Response

/** Every HTTP method TanStack Start registers per server route, each mapped to the same handler. */
export type ApiHandlers = Record<"GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "OPTIONS" | "HEAD", ServerRoute>

/** Adapt server.handler to native React or Solid Start route methods. */
export function createApiHandlers(handler: KizloHandler): ApiHandlers {
	const route: ServerRoute = (context: ServerRouteContext) => handler(context.request)
	return { GET: route, POST: route, PUT: route, PATCH: route, DELETE: route, OPTIONS: route, HEAD: route }
}
