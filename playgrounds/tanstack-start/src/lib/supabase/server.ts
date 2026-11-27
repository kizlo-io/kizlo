import { createServerClient } from "@supabase/ssr"
import { getCookies, setCookie, setResponseHeader } from "@tanstack/react-start/server"
export function supabaseServer() {
	return createServerClient(process.env.VITE_SUPABASE_URL || "", process.env.VITE_SUPABASE_PUBLISHABLE_KEY || "", {
		cookies: {
			getAll: () => Object.entries(getCookies()).flatMap(([name, value]) => (value === undefined ? [] : [{ name, value }])),
			setAll: (cookies, headers) => {
				for (const { name, value, options } of cookies) setCookie(name, value, options)
				for (const [name, value] of Object.entries(headers)) setResponseHeader(name, value)
			},
		},
	})
}
