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
