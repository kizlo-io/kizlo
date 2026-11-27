import type { ReactNode } from "react"
import { type PlaygroundAuth, providerNames } from "../lib/auth"

export function AuthPanel({ auth, children }: { auth: PlaygroundAuth; children: ReactNode }) {
	return (
		<section className="card" id="authentication">
			<div className="card-title">
				<span className="step">01</span>
				<h2>{providerNames[auth.provider]} session</h2>
			</div>
			<p>
				This page mounts only {providerNames[auth.provider]}. Other providers keep their sessions. WordPress API calls require the matching
				issuer configured in WordPress.
			</p>
			{children}
			<p className="hint" role="status">
				{auth.loading
					? "Loading session…"
					: auth.provider === "jwt"
						? auth.user
							? "Manual token ready; WordPress verifies it on each call"
							: "No manual token"
						: auth.user
							? `Signed in: ${auth.user.email || auth.user.id}`
							: "Signed out"}
			</p>
			{auth.error ? (
				<p role="alert" className="auth-notice">
					{auth.error}
				</p>
			) : null}
		</section>
	)
}
