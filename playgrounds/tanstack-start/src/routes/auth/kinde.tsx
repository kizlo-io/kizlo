import { createFileRoute } from "@tanstack/react-router"
import { lazy, Suspense } from "react"
import { ProviderSetup } from "../../components/provider-setup"

const KindeLayout = lazy(() => import("../../components/providers/kinde"))
export const Route = createFileRoute("/auth/kinde")({
	ssr: false,
	component: () => (
		<ProviderSetup provider="kinde">
			<Suspense fallback={<p>Loading Kinde…</p>}>
				<KindeLayout />
			</Suspense>
		</ProviderSetup>
	),
})
