import { createServerFn } from "@tanstack/react-start"
import z from "zod/v4"

// WordPress responses are JSON; extension fields intentionally have unknown generated types.
export const readPostsOnServer = createServerFn({ method: "GET", strict: { output: false } }).handler(async () => {
	const { server } = await import("./server")
	return server.kizlo.content.post.list.call({ query: { per_page: 5 } })
})

export const readCartOnServer = createServerFn({ method: "POST", strict: { output: false } }).handler(async () => {
	const { server } = await import("./server")
	return server.woocommerce.kizlo.cart.retrieve.call()
})

export const readCustomerOnServer = createServerFn({ method: "POST", strict: { output: false } }).handler(async () => {
	const { server } = await import("./server")
	return server.woocommerce.kizlo.customers.retrieve.call()
})

export const readServiceSettings = createServerFn({ method: "GET" }).handler(async () => {
	const { server } = await import("./server")
	const settings = await server.kizlo.settings.retrieve.call()
	// Return only public display values from the administrator-only settings response.
	return {
		site: {
			name: settings.site.name,
			url: settings.site.url,
			tagline: settings.site.tagline,
			title_separator: settings.site.title_separator,
		},
	}
})

export const readAuthSetup = createServerFn({ method: "GET" }).handler(async () => {
	const { server } = await import("./server")
	const { auth } = await server.kizlo.settings.retrieve.call()
	// Project only setup details; never serialize provider or webhook secrets.
	return {
		provider: auth.provider,
		issuer: auth.issuer,
		algorithm: auth.algorithm,
		audience: auth.audience,
		allowed_origins: auth.allowed_origins,
		authorized_parties: auth.authorized_parties,
		email_claim: auth.email_claim,
		email_verified_claim: auth.email_verified_claim,
		webhook_protocol: auth.webhook_protocol,
	}
})

export const readEvents = createServerFn({ method: "GET" }).handler(async () => {
	const { getEvents } = await import("./server")
	return getEvents()
})

export const createSample = createServerFn({ method: "POST" })
	.validator(z.object({ valid: z.boolean() }))
	.handler(async ({ data }) => {
		const { signedSample } = await import("./server")
		return signedSample(data.valid)
	})

export const readAuthEnvironment = createServerFn({ method: "GET" }).handler(async () => {
	const fields = {
		clerk: ["VITE_CLERK_PUBLISHABLE_KEY", "CLERK_SECRET_KEY"],
		kinde: ["VITE_KINDE_CLIENT_ID", "KINDE_CLIENT_SECRET", "VITE_KINDE_ISSUER_URL", "VITE_KINDE_SITE_URL", "VITE_KINDE_AUDIENCE"],
		auth0: ["VITE_AUTH0_DOMAIN", "VITE_AUTH0_CLIENT_ID", "VITE_AUTH0_AUDIENCE"],
		supabase: ["VITE_SUPABASE_URL", "VITE_SUPABASE_PUBLISHABLE_KEY"],
		jwt: [],
	}
	// Names only: never serialize the application's environment values or secrets.
	return Object.fromEntries(
		Object.entries(fields).map(([provider, keys]) => [provider, keys.filter((key) => !process.env[key]?.trim())]),
	) as Record<import("./auth").Provider, string[]>
})
