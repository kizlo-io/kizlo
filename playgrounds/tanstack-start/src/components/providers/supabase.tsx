import type { User } from "@supabase/supabase-js"
import { useEffect, useState } from "react"
import { callbackUrl } from "../../lib/auth"
import { supabaseBrowser } from "../../lib/supabase/browser"
import { Playground } from "../playground"

export default function SupabaseLayout() {
	const [sdk] = useState(supabaseBrowser)
	const [user, setUser] = useState<User | null>(null)
	const [loading, setLoading] = useState(true)
	const [email, setEmail] = useState("")
	const [message, setMessage] = useState("")
	const [error, setError] = useState("")
	useEffect(() => {
		let active = true
		sdk.auth.getSession().then(({ data, error }) => {
			if (active) {
				setUser(data.session?.user ?? null)
				setError(error?.message ?? "")
				setLoading(false)
			}
		})
		const { data } = sdk.auth.onAuthStateChange((_event, session) => {
			if (active) {
				setUser(session?.user ?? null)
				setLoading(false)
			}
		})
		return () => {
			active = false
			data.subscription.unsubscribe()
		}
	}, [sdk])
	async function run(action: () => Promise<void>) {
		setLoading(true)
		setError("")
		setMessage("")
		try {
			await action()
		} catch (error) {
			setError(error instanceof Error ? error.message : "Supabase authentication failed")
		} finally {
			setLoading(false)
		}
	}
	return (
		<Playground
			auth={{
				provider: "supabase",
				user: user ? { id: user.id, email: user.email } : null,
				loading,
				error,
				getToken: async () => {
					const { data, error } = await sdk.auth.getSession()
					if (error) throw error
					return data.session?.access_token ?? null
				},
			}}
			controls={
				<form
					className="auth-form"
					onSubmit={(event) => {
						event.preventDefault()
						void run(async () => {
							const { error } = await sdk.auth.signInWithOtp({
								email,
								options: { emailRedirectTo: callbackUrl("supabase", window.location.origin) },
							})
							if (error) throw error
							setMessage("Open the magic link in this browser.")
						})
					}}
				>
					<label>
						Email
						<input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" />
					</label>
					<div className="buttons">
						<button type="submit" disabled={loading}>
							Send magic link
						</button>
						<button
							type="button"
							className="secondary"
							disabled={loading}
							onClick={() =>
								run(async () => {
									const { error } = await sdk.auth.signOut({ scope: "local" })
									if (error) throw error
								})
							}
						>
							Sign out of Supabase
						</button>
					</div>
					{message ? <p role="status">{message}</p> : null}
				</form>
			}
		/>
	)
}
