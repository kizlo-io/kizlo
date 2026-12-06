import { createFileRoute } from "@tanstack/react-router"

async function handle(request: Request) {
	if (!process.env.KINDE_CLIENT_SECRET || !process.env.VITE_KINDE_CLIENT_ID || !process.env.VITE_KINDE_ISSUER_URL)
		return new Response("Configure Kinde in playgrounds/tanstack-start/.env", { status: 503 })
	const { kindeAuthHandler } = await import("@kinde/tsr/server")
	return kindeAuthHandler(request)
}
export const Route = createFileRoute("/api/auth/kinde/$")({
	server: { handlers: { GET: ({ request }) => handle(request), POST: ({ request }) => handle(request) } },
})
