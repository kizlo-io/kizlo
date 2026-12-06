import type { IntegrationContext, IntegrationHooks, IntegrationRequestContext } from "kizlo/browser"

/** Override cart persistence; callbacks must resolve the current visitor. */
export interface CartSession {
	get(): string | null | Promise<string | null>
	set(token: string | null): void | Promise<void>
}

export interface WooCommerceOptions {
	cartSession?: CartSession
}

export function cookieSession(context: IntegrationContext): CartSession {
	const name = cartCookieName(context.url)
	return {
		get: () => context.cookies.get(name),
		set: (value) =>
			value === null
				? context.cookies.delete(name, { path: "/", sameSite: "lax" })
				: context.cookies.set({ name, value, options: { path: "/", sameSite: "lax", httpOnly: false, maxAge: 172800 } }),
	}
}

export function cartHooks(
	context: IntegrationContext,
	session: CartSession,
): IntegrationHooks & { client: { clearCartSession(): Promise<void> } } {
	const visitors = new WeakMap<object, { generation: number }>()
	const requests = new WeakMap<object, { state: { generation: number }; generation: number }>()
	const stateFor = async (scope: IntegrationContext) => {
		const key = await scope.cookies.getScope()
		let state = visitors.get(key)
		if (!state) {
			state = { generation: 0 }
			visitors.set(key, state)
		}
		return state
	}
	const isSession = (url: string) =>
		/\/(?:wc\/store\/v\d+|kizlo\/v\d+\/woocommerce)\/(?:cart|checkout|order)(?:\/|$)/.test(new URL(url).pathname)
	return {
		client: {
			async clearCartSession() {
				const state = await stateFor(context)
				state.generation++
				await session.set(null)
			},
		},
		async onRequest(request, context) {
			if (context.access === "admin" || !isSession(request.url)) return
			const state = await stateFor(context)
			const generation = state.generation
			requests.set(context, { state, generation })
			const headers = new Headers(request.headers)
			headers.delete("Cart-Token")
			const token = await session.get()
			if (token && generation === state.generation) headers.set("Cart-Token", token)
			return new Request(request, { headers, cache: "no-store", redirect: "error" })
		},
		async onResponse(response, request, context: IntegrationRequestContext) {
			const pending = requests.get(context)
			if (
				context.access === "admin" ||
				!isSession(request.url) ||
				!response.ok ||
				!pending ||
				pending.state.generation !== pending.generation
			)
				return
			const token = response.headers.get("Cart-Token")
			if (token && token !== (await session.get()) && pending.state.generation === pending.generation) await session.set(token)
		},
	}
}

/** Share the same cookie between browser calls and the frontend server's request cookie jar. */
export function cartCookieName(url: string): string {
	return `kizlo-cart-${encodeURIComponent(new URL(url).href)}`
}
