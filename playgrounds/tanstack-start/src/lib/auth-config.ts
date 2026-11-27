// Public fields only. Secrets are read by server functions from this app's .env.
export const authConfig = {
	clerk: { publishableKey: import.meta.env.VITE_CLERK_PUBLISHABLE_KEY || "" },
	kinde: {
		clientId: import.meta.env.VITE_KINDE_CLIENT_ID || "",
		issuer: import.meta.env.VITE_KINDE_ISSUER_URL || "",
		audience: import.meta.env.VITE_KINDE_AUDIENCE || "",
	},
	auth0: {
		domain: import.meta.env.VITE_AUTH0_DOMAIN || "",
		clientId: import.meta.env.VITE_AUTH0_CLIENT_ID || "",
		audience: import.meta.env.VITE_AUTH0_AUDIENCE || "",
	},
	supabase: { url: import.meta.env.VITE_SUPABASE_URL || "", key: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "" },
}
