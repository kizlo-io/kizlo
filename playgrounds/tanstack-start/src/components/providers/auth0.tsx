import { Auth0Provider, useAuth0 } from "@auth0/auth0-react"
import { useState } from "react"
import { callbackUrl } from "../../lib/auth"
import { authConfig } from "../../lib/auth-config"
import { Playground } from "../playground"

export default function Auth0Layout() {
	const redirect = callbackUrl("auth0", window.location.origin)
	return (
		<Auth0Provider
			domain={authConfig.auth0.domain}
			clientId={authConfig.auth0.clientId}
			authorizationParams={{ redirect_uri: redirect, audience: authConfig.auth0.audience, scope: "openid profile email" }}
			cacheLocation="localstorage"
			useRefreshTokens
			onRedirectCallback={() => window.history.replaceState({}, "", redirect)}
		>
			<Auth0Page />
		</Auth0Provider>
	)
}
function Auth0Page() {
	const auth = useAuth0()
	const [actionError, setActionError] = useState("")
	return (
		<Playground
			auth={{
				provider: "auth0",
				loading: auth.isLoading,
				user: auth.user?.sub ? { id: auth.user.sub, email: auth.user.email } : null,
				error: actionError || auth.error?.message,
				getToken: async () => {
					if (!auth.isAuthenticated) return null
					const token = await auth.getAccessTokenSilently()
					if (!token) throw new Error("Auth0 has no access token. Sign in again.")
					return token
				},
			}}
			controls={
				<div className="buttons">
					<button
						type="button"
						disabled={auth.isLoading}
						onClick={async () => {
							setActionError("")
							try {
								if (auth.isAuthenticated) await auth.logout({ logoutParams: { returnTo: callbackUrl("auth0", window.location.origin) } })
								else await auth.loginWithRedirect()
							} catch (error) {
								setActionError(error instanceof Error ? error.message : "Auth0 authentication failed")
							}
						}}
					>
						{auth.isAuthenticated ? "Sign out of Auth0" : "Sign in with Auth0"}
					</button>
				</div>
			}
		/>
	)
}
