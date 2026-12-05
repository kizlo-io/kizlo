import { createServerIntegration } from "kizlo/server"
import { cartHooks, cookieSession, type WooCommerceOptions } from "./integration"

export type { CartSession, WooCommerceOptions } from "./integration"
export { cartCookieName } from "./integration"

export function woocommerce(options: WooCommerceOptions = {}) {
	return createServerIntegration({
		id: "woocommerce",
		requires: { endpoints: ["woocommerce.kizlo.cart", "woocommerce.kizlo.checkout"] },
		setup: (context) => cartHooks(context, options.cartSession ?? cookieSession(context)),
	})
}
