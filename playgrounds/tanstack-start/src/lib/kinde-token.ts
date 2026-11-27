/** Token claims schedule refresh only; WordPress verifies identity and signature. */
export async function currentKindeToken(
	session: {
		isAuthenticated: boolean
		getAccessToken(): Promise<string | undefined>
		refreshToken(options: { clientId: string; domain: string }): Promise<{ success: boolean; accessToken?: string; error?: string }>
	},
	options: { clientId: string; domain: string },
): Promise<string | null> {
	const token = await session.getAccessToken()
	if (!token) {
		if (!session.isAuthenticated) return null
		throw new Error("Kinde has no access token. Sign in again.")
	}
	let expires = 0
	try {
		expires = JSON.parse(atob(token.split(".")[1]?.replace(/-/g, "+").replace(/_/g, "/") ?? "")).exp
	} catch {
		throw new Error("Kinde returned an invalid access token")
	}
	if (session.isAuthenticated && typeof expires === "number" && expires > Date.now() / 1000 + 30) return token
	const refreshed = await session.refreshToken(options)
	if (!refreshed.success || !refreshed.accessToken) throw new Error(refreshed.error || "Kinde session refresh failed")
	return refreshed.accessToken
}
