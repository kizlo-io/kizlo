import { createFileRoute } from "@tanstack/react-router"
import { useState } from "react"
import { Playground } from "../../components/playground"
export const Route = createFileRoute("/auth/jwt")({ ssr: false, component: JwtPage })
function JwtPage() {
	const [token, setToken] = useState(() => sessionStorage.getItem("kizlo-playground-jwt") || "")
	const [identityKey, setIdentityKey] = useState(() => sessionStorage.getItem("kizlo-playground-jwt-id") || "manual")
	const [draft, setDraft] = useState("")
	const [error, setError] = useState("")
	async function apply(value: string) {
		try {
			const key = crypto.randomUUID()
			sessionStorage.setItem("kizlo-playground-jwt-id", key)
			setIdentityKey(key)
			if (value) sessionStorage.setItem("kizlo-playground-jwt", value)
			else sessionStorage.removeItem("kizlo-playground-jwt")
			setToken(value)
			setDraft("")
			setError("")
		} catch {
			setError("Could not update this tab's JWT session.")
		}
	}
	return (
		<Playground
			auth={{
				provider: "jwt",
				identityKey,
				error,
				loading: false,
				user: token ? { id: "Manual token ready; WordPress verifies it on each call" } : null,
				getToken: async () => token || null,
			}}
			controls={
				<form
					className="auth-form"
					onSubmit={async (event) => {
						event.preventDefault()
						await apply(draft.trim())
					}}
				>
					<label>
						Session JWT
						<input type="password" autoComplete="off" value={draft} onChange={(event) => setDraft(event.target.value)} />
					</label>
					<div className="buttons">
						<button type="submit">Apply token</button>
						<button type="button" className="secondary" onClick={() => apply("")}>
							Clear JWT session
						</button>
					</div>
					<p className="hint">
						Stored in this tab's session storage until cleared or the tab closes. It is independent of the other provider SDK sessions.
					</p>
				</form>
			}
		/>
	)
}
