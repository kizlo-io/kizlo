import { createBrowserClient } from "kizlo/browser"
import { createServerClient } from "kizlo/server"
import { woocommerce as browserWooCommerce } from "./browser"
import { woocommerce as serverWooCommerce } from "./server"

const url = "https://wp.example"
const introspection = { woocommerce: { kizlo: { cart: {}, checkout: {} } } }
const browser = browserWooCommerce()
const server = serverWooCommerce({ cartSession: { get: () => null, set() {} } })
createBrowserClient({ browserIntrospection: introspection, url, integrations: [browser] }).woocommerce.clearCartSession()
createServerClient({ serverIntrospection: introspection, url, integrations: [server] }).woocommerce.clearCartSession()
serverWooCommerce()
browserWooCommerce({ cartSession: { get: () => null, set() {} } })
// @ts-expect-error server integration code cannot mount in a browser client
createBrowserClient({ browserIntrospection: introspection, url, integrations: [server] })
// @ts-expect-error browser integration code cannot mount in a server client
createServerClient({ serverIntrospection: introspection, url, integrations: [browser] })

const cleared: Promise<void> = createServerClient({
	serverIntrospection: introspection,
	url,
	integrations: [serverWooCommerce()],
}).woocommerce.clearCartSession()

void cleared
