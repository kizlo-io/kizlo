import { KindeTanstackProvider, LoginLink, LogoutLink, RegisterLink, useKindeAuth } from "@kinde/tsr"
import { authConfig } from "../../lib/auth-config"
import { currentKindeToken } from "../../lib/kinde-token"
import { Playground } from "../playground"

export default function KindeLayout() {
	return (
		<KindeTanstackProvider waitForInitialLoad>
			<KindePage />
		</KindeTanstackProvider>
	)
}
function KindePage() {
	const session = useKindeAuth()
	return (
		<Playground
			auth={{
				provider: "kinde",
				user: session.isAuthenticated && session.user ? { id: session.user.id, email: session.user.email ?? undefined } : null,
				loading: session.isLoading,
				error: session.error || undefined,
				getToken: () => currentKindeToken(session, { clientId: authConfig.kinde.clientId, domain: authConfig.kinde.issuer }),
			}}
			controls={
				<div className="buttons">
					{session.isAuthenticated ? (
						<LogoutLink>Sign out of Kinde</LogoutLink>
					) : (
						<>
							<LoginLink>Sign in with Kinde</LoginLink>
							<RegisterLink>Create account</RegisterLink>
						</>
					)}
				</div>
			}
		/>
	)
}
