import { Link } from "@tanstack/react-router"
import { type Provider, providerNames, providerPath } from "../lib/auth"

export function ProviderLinks() {
	return (
		<nav className="provider-links" aria-label="Auth providers">
			<Link to="/">API playground</Link>
			{Object.entries(providerNames).map(([provider, name]) => (
				<Link key={provider} to={providerPath(provider as Provider)} activeProps={{ "aria-current": "page" }}>
					{name}
				</Link>
			))}
		</nav>
	)
}
