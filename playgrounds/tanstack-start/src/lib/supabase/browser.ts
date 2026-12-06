import { createBrowserClient } from "@supabase/ssr"
import { authConfig } from "../auth-config"
export function supabaseBrowser() {
	return createBrowserClient(authConfig.supabase.url, authConfig.supabase.key)
}
