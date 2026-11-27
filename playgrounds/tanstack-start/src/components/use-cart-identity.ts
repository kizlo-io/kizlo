import { useEffect, useState } from "react"
import type { PlaygroundAuth } from "../lib/auth"
import type { getBrowserClient } from "../lib/browser"

export function useCartIdentity(auth: PlaygroundAuth | undefined, client: ReturnType<typeof getBrowserClient> | null) {
	const [readyFor, setReadyFor] = useState<string | null>(null)
	const [error, setError] = useState("")
	const provider = auth?.provider
	const userId = auth?.identityKey ?? auth?.user?.id ?? "guest"
	const loading = auth?.loading ?? false
	const identity = `${provider ?? "anonymous"}:${userId}`
	useEffect(() => {
		if (!provider || !client || loading) return
		let active = true
		const key = `kizlo-playground-identity-${provider}`
		const update = async () => {
			const previous = localStorage.getItem(key)
			if (previous !== null && previous !== userId) await client.woocommerce.clearCartSession()
			if (active) {
				localStorage.setItem(key, userId)
				setError("")
				setReadyFor(identity)
			}
		}
		update().catch(() => {
			if (active) setError("Could not reset this provider's previous cart session.")
		})
		return () => {
			active = false
		}
	}, [provider, userId, loading, identity, client])
	return { ready: !provider || (!loading && readyFor === identity), error }
}
