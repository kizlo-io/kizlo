import { createBrowserClient } from "kizlo/browser"
import { browserIntrospection } from "./generated/introspection"

export function getBrowserClient() {
	return createBrowserClient({ browserIntrospection, url: import.meta.env.PUBLIC_KIZLO_WP_URL ?? "" })
}
