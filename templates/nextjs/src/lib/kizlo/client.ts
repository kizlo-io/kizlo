import { createBrowserClient } from "kizlo/browser"
import { browserIntrospection } from "./generated/introspection"

export function getBrowserClient() {
	return createBrowserClient({ browserIntrospection, url: process.env.NEXT_PUBLIC_KIZLO_WP_URL ?? "" })
}
