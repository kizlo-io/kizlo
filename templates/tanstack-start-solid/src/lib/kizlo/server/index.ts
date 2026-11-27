import { createServerClient } from "kizlo/server"
import { tanstackStart } from "kizlo/tanstack-start/solid/server"
import { serverIntrospection } from "../generated/introspection"

export const client = createServerClient({
	serverIntrospection,
	integrations: [tanstackStart()],
	url: import.meta.env.VITE_KIZLO_WP_URL ?? "",
})
