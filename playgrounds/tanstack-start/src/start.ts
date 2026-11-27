import { createCsrfMiddleware, createMiddleware, createStart } from "@tanstack/react-start"
import { requestProvider } from "./lib/provider-request"

const csrf = createCsrfMiddleware({ filter: (context) => context.handlerType === "serverFn" })
const clerkForItsOwnRoutes = createMiddleware().server(async (context) => {
	if (requestProvider(context.request) !== "clerk" || !process.env.CLERK_SECRET_KEY || !process.env.VITE_CLERK_PUBLISHABLE_KEY)
		return context.next()
	const { clerkMiddleware } = await import("@clerk/tanstack-react-start/server")
	const handler = clerkMiddleware().options.server
	if (!handler) throw new Error("Clerk request middleware is unavailable")
	return handler(context)
})

export const startInstance = createStart(() => ({ requestMiddleware: [csrf, clerkForItsOwnRoutes] }))
