import { expectTypeOf } from "vitest"
import type {
	Checkout,
	CheckoutBillingAddressInput,
	CheckoutShippingAddressInput,
	ConfirmCheckoutInput,
	RetryCheckoutInput,
} from "./schema"

expectTypeOf<ConfirmCheckoutInput["expected_total"]>().toEqualTypeOf<string | undefined>()
expectTypeOf<Checkout>().not.toHaveProperty("cart")
declare const checkout: Checkout
// @ts-expect-error Cart is a separate resource.
checkout.cart
const valid: ConfirmCheckoutInput["expected_total"] = "0"
// @ts-expect-error The transport accepts minor-unit strings, never numbers.
const numeric: ConfirmCheckoutInput["expected_total"] = 1250
// @ts-expect-error Order-payment retry has a separate protocol.
const retry: RetryCheckoutInput["expected_total"] = "1250"
void [valid, numeric, retry]

const billing: CheckoutBillingAddressInput = { additional_fields: {} }
const shipping: CheckoutShippingAddressInput = { city: "London", additional_fields: {} }
const partialConfirm: ConfirmCheckoutInput = { billing_address: billing, shipping_address: shipping, payment_method: "bacs" }
const partialRetry: RetryCheckoutInput = { billing_address: billing, payment_method: "bacs", order_id: 42, key: "key" }
const inferredConfirm: ConfirmCheckoutInput = partialConfirm
const inferredRetry: RetryCheckoutInput = partialRetry
expectTypeOf<ConfirmCheckoutInput["billing_address"]["tax_id"]>().toEqualTypeOf<string | undefined>()
expectTypeOf<ConfirmCheckoutInput["billing_address"]["email"]>().toEqualTypeOf<string | undefined>()
// @ts-expect-error billing remains required
const missingBilling: ConfirmCheckoutInput = { payment_method: "bacs" }
// @ts-expect-error supplied billing requires the registered submission container
const missingFields: CheckoutBillingAddressInput = { city: "London" }
// @ts-expect-error supplied shipping requires the registered submission container
const missingShippingFields: CheckoutShippingAddressInput = { city: "London" }
void [billing, shipping, partialConfirm, partialRetry, inferredConfirm, inferredRetry, missingBilling, missingFields, missingShippingFields]
