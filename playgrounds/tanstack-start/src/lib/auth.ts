export type Provider = "clerk" | "kinde" | "auth0" | "supabase" | "jwt"
export type AuthUser = { id: string; email?: string }
export type GetToken = () => Promise<string | null>
export interface PlaygroundAuth {
	provider: Provider
	identityKey?: string
	user: AuthUser | null
	loading: boolean
	error?: string
	getToken: GetToken
}
export const providerNames: Record<Provider, string> = { clerk: "Clerk", kinde: "Kinde", auth0: "Auth0", supabase: "Supabase", jwt: "JWT" }
export function isProvider(value: string | null): value is Provider {
	return value !== null && Object.hasOwn(providerNames, value)
}
export function providerPath(provider: Provider): `/auth/${Provider}` {
	return `/auth/${provider}`
}
export function callbackUrl(provider: Provider, origin: string): string {
	return new URL(provider === "supabase" ? "/auth/supabase/callback" : providerPath(provider), origin).href
}
export async function sessionHeaders(getToken: GetToken, provider?: Provider): Promise<Headers> {
	const headers = new Headers()
	if (provider) headers.set("X-Playground-Provider", provider)
	const token = await getToken()
	if (token !== null) {
		if (typeof token !== "string" || !/^[A-Za-z0-9_.-]+$/.test(token)) throw new TypeError("The session token is invalid")
		headers.set("Authorization", `Bearer ${token}`)
	}
	return headers
}
