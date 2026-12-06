import { createFileRoute, Outlet, useLocation } from "@tanstack/react-router"
import { lazy, Suspense } from "react"
import { ProviderSetup } from "../../components/provider-setup"

const SupabaseLayout = lazy(() => import("../../components/providers/supabase"))
export const Route = createFileRoute("/auth/supabase")({ ssr: false, component: SupabaseRoute })
function SupabaseRoute() {
	const path = useLocation({ select: (location) => location.pathname })
	return path.endsWith("/callback") ? (
		<Outlet />
	) : (
		<ProviderSetup provider="supabase">
			<Suspense fallback={<p>Loading Supabase…</p>}>
				<SupabaseLayout />
			</Suspense>
		</ProviderSetup>
	)
}
