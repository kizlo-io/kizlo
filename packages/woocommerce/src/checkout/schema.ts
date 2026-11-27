import { NumberLike } from "@kizlo/shared"
import type { WP_Schema } from "kizlo"
import z from "zod"
import {
	type AddressAdditionalFieldsSubmission,
	type BillingAdditionalFieldsSubmission,
	type CheckoutAdditionalFieldsInput,
	CheckoutAdditionalFieldsSchema,
	type CheckoutAdditionalFieldsSubmission,
	CheckoutAdditionalFieldsSubmissionSchema,
	type CheckoutAdditionalFields as RegisteredCheckoutAdditionalFields,
} from "../additional-fields"
import { CartBillingAddressSubmission, CartShippingAddressSubmission } from "../cart/schema"
import { BillingNativeInputFields } from "../field-projections"

export const CheckoutAdditionalFields: typeof CheckoutAdditionalFieldsSchema = CheckoutAdditionalFieldsSchema
export type CheckoutAdditionalFields = RegisteredCheckoutAdditionalFields

const CheckoutExtensions = z.record(z.string(), z.unknown())
export type CheckoutExtensions = WP_Schema<"woocommerce.final.checkout_extensions">

const CheckoutPaymentData = z.array(z.object({ key: z.string(), value: z.union([z.string(), z.boolean()]) }))
export type CheckoutPaymentData = WP_Schema<"woocommerce.final.checkout_payment_data">

// A frontend path the store redirects to after checkout. Relative-only: it must
// start with a single "/" so a scheme (`https:`) or a protocol-relative `//host`
// cannot smuggle an off-site origin past WooCommerce's redirect allow-list.
const RelativePath = z.string().refine((value) => /^\/(?![/\\])/.test(value), "must be a relative path starting with a single '/'")
export type CheckoutPaymentResult = WP_Schema<"woocommerce.final.checkout_payment_result">
export type Checkout = WP_Schema<"woocommerce.final.checkout">

export const UpdateCheckoutInput = z.object({
	payment_method: z.string().optional(),
	customer_note: z.string().optional(),
	recalculate_totals: z.boolean().optional(),
	additional_fields: CheckoutAdditionalFields.optional(),
	extensions: CheckoutExtensions.optional(),
})
export type UpdateCheckoutInput = Omit<z.input<typeof UpdateCheckoutInput>, "additional_fields"> & {
	additional_fields?: CheckoutAdditionalFieldsInput
}

export const CheckoutBillingAddressInput = CartBillingAddressSubmission.partial().extend({
	...BillingNativeInputFields,
	additional_fields: CartBillingAddressSubmission.shape.additional_fields,
})
export type CheckoutBillingAddressInput = Omit<z.input<typeof CheckoutBillingAddressInput>, "additional_fields"> & {
	additional_fields: BillingAdditionalFieldsSubmission
}

export const CheckoutShippingAddressInput = CartShippingAddressSubmission.partial().extend({
	additional_fields: CartShippingAddressSubmission.shape.additional_fields,
})
export type CheckoutShippingAddressInput = Omit<z.input<typeof CheckoutShippingAddressInput>, "additional_fields"> & {
	additional_fields: AddressAdditionalFieldsSubmission
}

export const ConfirmCheckoutInput = z.object({
	billing_address: CheckoutBillingAddressInput,
	shipping_address: CheckoutShippingAddressInput.optional(),
	payment_method: z.string(),
	expected_total: z
		.string()
		.regex(/^[0-9]+$/)
		.optional(),
	customer_note: z.string().optional(),
	create_account: z.boolean().optional(),
	customer_password: z.string().optional(),
	payment_data: CheckoutPaymentData.optional(),
	additional_fields: CheckoutAdditionalFieldsSubmissionSchema.optional(),
	extensions: CheckoutExtensions.optional(),
	success_path: RelativePath.optional(),
	cancel_path: RelativePath.optional(),
})
export type ConfirmCheckoutInput = Omit<
	z.input<typeof ConfirmCheckoutInput>,
	"additional_fields" | "billing_address" | "shipping_address"
> & {
	additional_fields?: CheckoutAdditionalFieldsSubmission
	billing_address: CheckoutBillingAddressInput
	shipping_address?: CheckoutShippingAddressInput
}

export const RetryCheckoutInput = z.object({
	key: z.string(),
	order_id: NumberLike,
	payment_method: z.string(),
	billing_email: z.email().optional(),
	billing_address: CheckoutBillingAddressInput,
	payment_data: CheckoutPaymentData.optional(),
	shipping_address: CheckoutShippingAddressInput.optional(),
	customer_note: z.string().optional(),
	additional_fields: CheckoutAdditionalFieldsSubmissionSchema.optional(),
	extensions: CheckoutExtensions.optional(),
	success_path: RelativePath.optional(),
	cancel_path: RelativePath.optional(),
})
export type RetryCheckoutInput = Omit<z.input<typeof RetryCheckoutInput>, "additional_fields" | "billing_address" | "shipping_address"> & {
	additional_fields?: CheckoutAdditionalFieldsSubmission
	billing_address: CheckoutBillingAddressInput
	shipping_address?: CheckoutShippingAddressInput
}
