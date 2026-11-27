import { nextjs } from "kizlo/nextjs/server"
import { createServerClient } from "kizlo/server"
import { serverIntrospection } from "../generated/introspection"

export const client = createServerClient({ serverIntrospection, integrations: [nextjs()], url: process.env.NEXT_PUBLIC_KIZLO_WP_URL ?? "" })
