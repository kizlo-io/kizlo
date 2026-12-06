import { createFileRoute } from "@tanstack/react-router"
import { lazy, Suspense } from "react"
import { ProviderSetup } from "../../components/provider-setup"

const ClerkLayout = lazy(() => import("../../components/providers/clerk"))
export const Route = createFileRoute("/auth/clerk")({
	component: () => (
		<ProviderSetup provider="clerk">
			<Suspense fallback={<p>Loading Clerk…</p>}>
				<ClerkLayout />
			</Suspense>
		</ProviderSetup>
	),
})
