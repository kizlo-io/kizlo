import { createFileRoute } from "@tanstack/react-router"
import { lazy, Suspense } from "react"
import { ProviderSetup } from "../../components/provider-setup"

const Auth0Layout = lazy(() => import("../../components/providers/auth0"))
export const Route = createFileRoute("/auth/auth0")({
	ssr: false,
	component: () => (
		<ProviderSetup provider="auth0">
			<Suspense fallback={<p>Loading Auth0…</p>}>
				<Auth0Layout />
			</Suspense>
		</ProviderSetup>
	),
})
