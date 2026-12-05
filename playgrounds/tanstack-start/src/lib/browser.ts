import { clerk } from "@kizlo/clerk/browser"
import { woocommerce } from "@kizlo/woocommerce/browser"
import { createBrowserClient } from "kizlo/browser"
import { browserIntrospection, wordpressUrl } from "./contract"

export function getBrowserClient(token: string | null = null) {
	return createBrowserClient({
		browserIntrospection,
		url: wordpressUrl,
		// This playground accepts manually pasted JWTs without bootstrapping Clerk.
		integrations: [...(token ? [clerk({ getToken: () => token })] : []), woocommerce()],
	})
}
