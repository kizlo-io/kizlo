import { createBrowserIntegration } from "kizlo/browser"
import { cartHooks, cookieSession, type WooCommerceOptions } from "./integration"

export type { CartSession, WooCommerceOptions } from "./integration"
export { cartCookieName } from "./integration"

export function woocommerce(options: WooCommerceOptions = {}) {
	return createBrowserIntegration({
		id: "woocommerce",
		requires: { endpoints: ["woocommerce.kizlo.cart", "woocommerce.kizlo.checkout"] },
		setup: (context) => cartHooks(context, options.cartSession ?? cookieSession(context)),
	})
}
