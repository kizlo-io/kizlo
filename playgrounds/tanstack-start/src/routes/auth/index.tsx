import { createFileRoute } from "@tanstack/react-router"
import { ProviderLinks } from "../../components/provider-links"
export const Route = createFileRoute("/auth/")({
	component: () => (
		<main className="shell">
			<h1>Auth playgrounds</h1>
			<p>Each page has its own provider layout. Open several tabs to test sessions in parallel.</p>
			<ProviderLinks />
		</main>
	),
})
