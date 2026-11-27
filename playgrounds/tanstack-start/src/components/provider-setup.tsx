import { getRouteApi } from "@tanstack/react-router"
import type { ReactNode } from "react"
import { type Provider, providerNames } from "../lib/auth"
import { ProviderLinks } from "./provider-links"

export function ProviderSetup({ provider, children }: { provider: Provider; children: ReactNode }) {
	const environment = getRouteApi("/auth").useLoaderData()
	const missing = environment[provider]
	if (!missing.length) return children
	return (
		<main className="shell">
			<ProviderLinks />
			<section className="card">
				<h1>Set up {providerNames[provider]}</h1>
				<p>
					Add these values to <code>playgrounds/tanstack-start/.env</code>, then restart <code>pnpm playground</code>.
				</p>
				<ul>
					{missing.map((name) => (
						<li key={name}>
							<code>{name}</code>
						</li>
					))}
				</ul>
				<p>Only this provider is unconfigured. Your other provider pages remain available.</p>
			</section>
		</main>
	)
}
