import { describe, expect, it, vi } from "vitest"
import { callbackUrl, isProvider, providerPath, sessionHeaders } from "./auth"
import { currentKindeToken } from "./kinde-token"
import { requestProvider } from "./provider-request"
import { sessionHooks } from "./session"

const jwt = (exp: number) => `header.${btoa(JSON.stringify({ exp }))}.signature`
describe("provider paths and request isolation", () => {
	it.each(["clerk", "kinde", "auth0", "supabase", "jwt"] as const)("gives %s a separate test path", (provider) => {
		expect(providerPath(provider)).toBe(`/auth/${provider}`)
		expect(requestProvider(new Request(`http://localhost:3001/auth/${provider}`))).toBe(provider)
		expect(callbackUrl(provider, "http://localhost:3001")).toBe(
			`http://localhost:3001/auth/${provider}${provider === "supabase" ? "/callback" : ""}`,
		)
	})
	it("selects a server function provider without accepting it on unrelated routes", () => {
		expect(
			requestProvider(new Request("http://localhost:3001/_serverFn/customer", { headers: { "X-Playground-Provider": "clerk" } })),
		).toBe("clerk")
		expect(requestProvider(new Request("http://localhost:3001/auth/auth0", { headers: { "X-Playground-Provider": "clerk" } }))).toBe(
			"auth0",
		)
		expect(requestProvider(new Request("http://localhost:3001/", { headers: { "X-Playground-Provider": "clerk" } }))).toBeNull()
		expect(isProvider("constructor")).toBe(false)
		expect(isProvider("custom")).toBe(false)
	})
})
describe("tokens passed to Kizlo", () => {
	it("gets a current token per server call and tags the provider", async () => {
		const getToken = vi.fn().mockResolvedValueOnce("first.jwt.token").mockResolvedValueOnce("second.jwt.token")
		expect(Object.fromEntries(await sessionHeaders(getToken, "clerk"))).toEqual({
			authorization: "Bearer first.jwt.token",
			"x-playground-provider": "clerk",
		})
		expect((await sessionHeaders(getToken, "auth0")).get("Authorization")).toBe("Bearer second.jwt.token")
	})
	it("keeps provider tags out of direct WordPress requests", async () => {
		const request = await sessionHooks(async () => "access.jwt.token").onRequest(new Request("https://wordpress.example.com"), {
			access: "authenticated",
		})
		expect(request?.headers.get("Authorization")).toBe("Bearer access.jwt.token")
		expect(request?.headers.has("X-Playground-Provider")).toBe(false)
	})
	it("removes stale credentials for guests and leaves administrator credentials alone", async () => {
		const getToken = vi.fn().mockResolvedValue(null)
		const request = new Request("https://wordpress.example.com", { headers: { Authorization: "Basic service", "Cart-Token": "cart" } })
		const hooks = sessionHooks(getToken)
		expect(await hooks.onRequest(request, { access: "admin" })).toBeUndefined()
		expect(getToken).not.toHaveBeenCalled()
		const guest = await hooks.onRequest(request, { access: "public" })
		expect(guest?.headers.get("Authorization")).toBeNull()
		expect(guest?.headers.get("Cart-Token")).toBe("cart")
	})
	it.each(["", "bad\r\nHeader: injected", "Bearer duplicated", "abc+/"])("rejects malformed manual tokens", async (token) => {
		await expect(sessionHeaders(async () => token)).rejects.toThrow("invalid")
	})
	it("propagates SDK refresh failures", async () => {
		await expect(
			sessionHeaders(async () => {
				throw new Error("refresh failed")
			}),
		).rejects.toThrow("refresh failed")
	})
})
describe("Kinde native session refresh", () => {
	it("keeps guests anonymous", async () => {
		const session = { isAuthenticated: false, getAccessToken: vi.fn(), refreshToken: vi.fn() }
		expect(await currentKindeToken(session, { clientId: "client", domain: "https://test.kinde.com" })).toBeNull()
		expect(session.getAccessToken).toHaveBeenCalledOnce()
	})
	it("refreshes an expired cached token even when the SDK's auth flag is false", async () => {
		const session = {
			isAuthenticated: false,
			getAccessToken: vi.fn().mockResolvedValue(jwt(1)),
			refreshToken: vi.fn().mockResolvedValue({ success: true, accessToken: "renewed.jwt.token" }),
		}
		expect(await currentKindeToken(session, { clientId: "client", domain: "https://test.kinde.com" })).toBe("renewed.jwt.token")
	})

	it("returns a current token without renewing it", async () => {
		const token = jwt(Date.now() / 1000 + 300)
		const session = { isAuthenticated: true, getAccessToken: vi.fn().mockResolvedValue(token), refreshToken: vi.fn() }
		expect(await currentKindeToken(session, { clientId: "client", domain: "https://test.kinde.com" })).toBe(token)
		expect(session.refreshToken).not.toHaveBeenCalled()
	})
	it("asks the official SDK to renew an expiring token", async () => {
		const session = {
			isAuthenticated: true,
			getAccessToken: vi.fn().mockResolvedValue(jwt(1)),
			refreshToken: vi.fn().mockResolvedValue({ success: true, accessToken: "renewed.jwt.token" }),
		}
		expect(await currentKindeToken(session, { clientId: "client", domain: "https://test.kinde.com" })).toBe("renewed.jwt.token")
		expect(session.refreshToken).toHaveBeenCalledWith({ clientId: "client", domain: "https://test.kinde.com" })
	})
	it("fails rather than silently becoming a guest when refresh fails", async () => {
		const session = {
			isAuthenticated: true,
			getAccessToken: vi.fn().mockResolvedValue(jwt(1)),
			refreshToken: vi.fn().mockResolvedValue({ success: false }),
		}
		await expect(currentKindeToken(session, { clientId: "client", domain: "https://test.kinde.com" })).rejects.toThrow("refresh failed")
	})
})
