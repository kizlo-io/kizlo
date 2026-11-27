import type { ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { PlaygroundAuth } from "../../lib/auth"
import { AuthPanel } from "../auth-panel"
import Auth0Layout from "./auth0"
import ClerkLayout from "./clerk"
import KindeLayout from "./kinde"
import SupabaseLayout from "./supabase"

const mocks = vi.hoisted(() => ({
	capture: vi.fn(),
	clerkProvider: vi.fn(),
	kindeProvider: vi.fn(),
	auth0Provider: vi.fn(),
	supabaseCreate: vi.fn(),
	clerk: { getToken: vi.fn(), isLoaded: true },
	clerkUser: { user: { id: "clerk-user", primaryEmailAddress: { emailAddress: "shopper@example.com" } } },
	kinde: {
		isAuthenticated: true,
		isLoading: false,
		user: { id: "kinde-user", email: "shopper@example.com" },
		error: null,
		getAccessToken: vi.fn(),
		refreshToken: vi.fn(),
	},
	auth0: {
		isAuthenticated: true,
		isLoading: false,
		user: { sub: "auth0-user", email: "shopper@example.com" },
		getAccessTokenSilently: vi.fn(),
		loginWithRedirect: vi.fn(),
		logout: vi.fn(),
	},
	supabase: { getSession: vi.fn(), onAuthStateChange: vi.fn(), signInWithOtp: vi.fn(), signOut: vi.fn() },
}))
vi.mock("../playground", () => ({
	Playground: (props: { auth: PlaygroundAuth; controls: ReactNode }) => {
		mocks.capture(props)
		return props.controls
	},
}))
vi.mock("../../lib/auth-config", () => ({
	authConfig: {
		clerk: { publishableKey: "pk_test_example" },
		kinde: { clientId: "kinde-client", issuer: "https://test.kinde.com" },
		auth0: { domain: "test.auth0.com", clientId: "auth0-client", audience: "wordpress" },
		supabase: { url: "https://test.supabase.co", key: "public-key" },
	},
}))
vi.mock("@clerk/tanstack-react-start", () => ({
	ClerkProvider: (props: { children: ReactNode }) => {
		mocks.clerkProvider(props)
		return props.children
	},
	useAuth: () => mocks.clerk,
	useUser: () => mocks.clerkUser,
	UserButton: () => <button type="button">Clerk account</button>,
	SignInButton: (props: { children: ReactNode }) => props.children,
	SignUpButton: (props: { children: ReactNode }) => props.children,
}))
vi.mock("@kinde/tsr", () => ({
	KindeTanstackProvider: (props: { children: ReactNode }) => {
		mocks.kindeProvider(props)
		return props.children
	},
	useKindeAuth: () => mocks.kinde,
	LoginLink: () => <a href="/api/auth/kinde/login">Kinde sign in</a>,
	LogoutLink: () => <a href="/api/auth/kinde/logout">Kinde sign out</a>,
	RegisterLink: () => <a href="/api/auth/kinde/register">Kinde register</a>,
}))
vi.mock("@auth0/auth0-react", () => ({
	Auth0Provider: (props: { children: ReactNode }) => {
		mocks.auth0Provider(props)
		return props.children
	},
	useAuth0: () => mocks.auth0,
}))
vi.mock("@supabase/ssr", () => ({
	createBrowserClient: (...args: unknown[]) => {
		mocks.supabaseCreate(...args)
		return { auth: mocks.supabase }
	},
}))
beforeEach(() => {
	vi.clearAllMocks()
	vi.stubGlobal("window", { location: { origin: "http://localhost:3001" }, history: { replaceState: vi.fn() } })
	mocks.clerk.getToken.mockResolvedValue("clerk.current.jwt")
	mocks.kinde.getAccessToken.mockResolvedValue(`header.${btoa(JSON.stringify({ exp: Date.now() / 1000 + 300 }))}.signature`)
	mocks.auth0.getAccessTokenSilently.mockResolvedValue("auth0.current.jwt")
	mocks.supabase.getSession.mockResolvedValue({ data: { session: { access_token: "supabase.current.jwt" } }, error: null })
})
afterEach(() => vi.unstubAllGlobals())
function captured() {
	return mocks.capture.mock.lastCall?.[0].auth as PlaygroundAuth
}

describe("official provider layouts", () => {
	it("mounts Clerk's TanStack provider and uses its session getter", async () => {
		expect(renderToStaticMarkup(<ClerkLayout />)).toContain("Clerk account")
		expect(mocks.clerkProvider).toHaveBeenCalledWith(
			expect.objectContaining({ publishableKey: "pk_test_example", signInForceRedirectUrl: "/auth/clerk", afterSignOutUrl: "/auth/clerk" }),
		)
		expect(captured().provider).toBe("clerk")
		expect(captured().getToken).toBe(mocks.clerk.getToken)
		expect(await captured().getToken()).toBe("clerk.current.jwt")
		expect(mocks.kindeProvider).not.toHaveBeenCalled()
		expect(mocks.auth0Provider).not.toHaveBeenCalled()
	})
	it("uses Kinde's native provider and server auth links", async () => {
		expect(renderToStaticMarkup(<KindeLayout />)).toContain("/api/auth/kinde/logout")
		expect(mocks.kindeProvider).toHaveBeenCalledWith(expect.objectContaining({ waitForInitialLoad: true }))
		expect(captured().provider).toBe("kinde")
		expect(await captured().getToken()).toBe(await mocks.kinde.getAccessToken())
		expect(mocks.clerkProvider).not.toHaveBeenCalled()
		expect(mocks.auth0Provider).not.toHaveBeenCalled()
	})
	it("retains Auth0 through its SDK cache and returns to its own route", async () => {
		expect(renderToStaticMarkup(<Auth0Layout />)).toContain("Sign out of Auth0")
		expect(mocks.auth0Provider).toHaveBeenCalledWith(
			expect.objectContaining({
				cacheLocation: "localstorage",
				useRefreshTokens: true,
				authorizationParams: { redirect_uri: "http://localhost:3001/auth/auth0", audience: "wordpress", scope: "openid profile email" },
			}),
		)
		expect(await captured().getToken()).toBe("auth0.current.jwt")
		mocks.auth0.getAccessTokenSilently.mockRejectedValue(new Error("refresh failed"))
		await expect(captured().getToken()).rejects.toThrow("refresh failed")
		expect(mocks.clerkProvider).not.toHaveBeenCalled()
		expect(mocks.kindeProvider).not.toHaveBeenCalled()
	})
	it("uses Supabase's SSR browser client and reads a current SDK session", async () => {
		renderToStaticMarkup(<SupabaseLayout />)
		expect(mocks.supabaseCreate).toHaveBeenCalledWith("https://test.supabase.co", "public-key")
		expect(await captured().getToken()).toBe("supabase.current.jwt")
		mocks.supabase.getSession.mockResolvedValue({ data: { session: null }, error: new Error("session failed") })
		await expect(captured().getToken()).rejects.toThrow("session failed")
		expect(mocks.clerkProvider).not.toHaveBeenCalled()
		expect(mocks.kindeProvider).not.toHaveBeenCalled()
		expect(mocks.auth0Provider).not.toHaveBeenCalled()
	})
})

it("does not label a pasted JWT as an authenticated identity", () => {
	const html = renderToStaticMarkup(
		<AuthPanel auth={{ provider: "jwt", loading: false, user: { id: "manual" }, getToken: async () => "token" }}>{null}</AuthPanel>,
	)
	expect(html).toContain("Manual token ready")
	expect(html).not.toContain("Signed in:")
})
