import { ClerkProvider, SignInButton, SignUpButton, UserButton, useAuth, useUser } from "@clerk/tanstack-react-start"
import { authConfig } from "../../lib/auth-config"
import { Playground } from "../playground"

export default function ClerkLayout() {
	return (
		<ClerkProvider
			publishableKey={authConfig.clerk.publishableKey}
			signInForceRedirectUrl="/auth/clerk"
			signUpForceRedirectUrl="/auth/clerk"
			afterSignOutUrl="/auth/clerk"
		>
			<ClerkPage />
		</ClerkProvider>
	)
}
function ClerkPage() {
	const { isLoaded, getToken } = useAuth()
	const { user } = useUser()
	return (
		<Playground
			auth={{
				provider: "clerk",
				loading: !isLoaded,
				user: user ? { id: user.id, email: user.primaryEmailAddress?.emailAddress } : null,
				getToken,
			}}
			controls={
				<div className="buttons">
					{user ? (
						<UserButton />
					) : (
						<>
							<SignInButton mode="modal">
								<button type="button">Sign in with Clerk</button>
							</SignInButton>
							<SignUpButton mode="modal">
								<button type="button" className="secondary">
									Create account
								</button>
							</SignUpButton>
						</>
					)}
				</div>
			}
		/>
	)
}
