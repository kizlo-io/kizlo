import { astro } from "kizlo/astro/server"
import { createServerClient } from "kizlo/server"
import { serverIntrospection } from "../generated/introspection"

export const client = createServerClient({ serverIntrospection, integrations: [astro()], url: import.meta.env.PUBLIC_KIZLO_WP_URL ?? "" })
