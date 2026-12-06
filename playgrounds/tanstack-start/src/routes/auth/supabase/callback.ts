import { createFileRoute } from "@tanstack/react-router"
export const Route = createFileRoute("/auth/supabase/callback")({
	server: {
		handlers: {
			GET: async ({ request }) => {
				const { supabaseServer } = await import("../../../lib/supabase/server")
				const url = new URL(request.url)
				const code = url.searchParams.get("code")
				if (!code) return new Response("The Supabase callback has no authorization code. Request another magic link.", { status: 400 })
				const { error } = await supabaseServer().auth.exchangeCodeForSession(code)
				if (error)
					return new Response("The Supabase link is invalid or expired. Request another magic link in the same browser.", { status: 400 })
				return new Response(null, { status: 303, headers: { Location: "/auth/supabase" } })
			},
		},
	},
})
