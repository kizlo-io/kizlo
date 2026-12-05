import type { WP_Schema } from "kizlo"

import z from "zod/v4"
import {
	type AddressAdditionalFields,
	type AddressAdditionalFieldsInput,
	AddressAdditionalFieldsSchema,
	type AddressAdditionalFieldsSubmission,
	AddressAdditionalFieldsSubmissionSchema,
	type BillingAdditionalFieldsInput,
	BillingAdditionalFieldsSchema,
	type BillingAdditionalFieldsSubmission,
	BillingAdditionalFieldsSubmissionSchema,
} from "../additional-fields"
import { BillingNativeFields, BillingNativeInputFields } from "../field-projections"

export const CartAdditionalFields: typeof AddressAdditionalFieldsSchema = AddressAdditionalFieldsSchema
export type CartAdditionalFields = AddressAdditionalFields

const CartAddressFields = {
	first_name: z.string(),
	last_name: z.string(),
	company: z.string(),
	address_1: z.string(),
	address_2: z.string(),
	city: z.string(),
	state: z.string(),
	postcode: z.string(),
	country: z.string(),
	phone: z.string(),
	additional_fields: CartAdditionalFields,
}

const CartShippingAddress = z.object(CartAddressFields)
export type CartShippingAddress = WP_Schema<"woocommerce.final.cart_shipping_address">

const CartBillingAddress = z.object({
	...CartAddressFields,
	email: z.string(),
	...BillingNativeFields,
	additional_fields: BillingAdditionalFieldsSchema,
})
export type CartBillingAddress = WP_Schema<"woocommerce.final.cart_billing_address">

/** Full submissions retain registered requirements; cart mutations use the partial schemas below. */
export const CartShippingAddressSubmission = CartShippingAddress.extend({ additional_fields: AddressAdditionalFieldsSubmissionSchema })
export const CartBillingAddressSubmission = CartBillingAddress.extend({ additional_fields: BillingAdditionalFieldsSubmissionSchema })
export type CartShippingDestination = WP_Schema<"woocommerce.final.cart_shipping_destination">
export type CartShippingItem = WP_Schema<"woocommerce.final.cart_shipping_item">
export type CartShippingRateMetadata = WP_Schema<"woocommerce.final.cart_shipping_rate_metadata">
export type CartShippingRate = WP_Schema<"woocommerce.final.cart_shipping_rate">
export type CartShippingPackage = WP_Schema<"woocommerce.final.cart_shipping_package">
export type CartSelectedAttribute = WP_Schema<"woocommerce.final.cart_selected_attribute">
export type CartItemData = WP_Schema<"woocommerce.final.cart_item_data">
export type CartItemQuantityLimits = WP_Schema<"woocommerce.final.cart_item_quantity_limits">
export type CartItemTotals = WP_Schema<"woocommerce.final.cart_item_totals">
export type CartItem = WP_Schema<"woocommerce.final.cart_item">
export type CartCouponTotals = WP_Schema<"woocommerce.final.cart_coupon_totals">
export type CartCoupon = WP_Schema<"woocommerce.final.cart_coupon">
export type CartFeeTotals = WP_Schema<"woocommerce.final.cart_fee_totals">
export type CartFee = WP_Schema<"woocommerce.final.cart_fee">
export type CartTaxLine = WP_Schema<"woocommerce.final.cart_tax_line">
export type CartTotals = WP_Schema<"woocommerce.final.cart_totals">
export type CartError = WP_Schema<"woocommerce.final.cart_error">
export type CartPaymentMethod = WP_Schema<"woocommerce.final.cart_payment_method">
export type Cart = WP_Schema<"woocommerce.final.cart">

export const AddCartItemInput = z.object({
	product_id: z.number(),
	variation_id: z.number().optional(),
	quantity: z.number().optional(),
	selected_attributes: z.array(z.object({ attribute: z.string(), value: z.string() })).optional(),
})
export type AddCartItemInput = z.infer<typeof AddCartItemInput>

export const UpdateCartItemInput = z.object({ key: z.string(), quantity: z.number() })
export type UpdateCartItemInput = z.infer<typeof UpdateCartItemInput>

export const RemoveCartItemInput = z.object({ key: z.string() })
export type RemoveCartItemInput = z.infer<typeof RemoveCartItemInput>

export const ApplyCouponInput = z.object({ code: z.string() })
export type ApplyCouponInput = z.infer<typeof ApplyCouponInput>

export const RemoveCouponInput = z.object({ code: z.string() })
export type RemoveCouponInput = z.infer<typeof RemoveCouponInput>

export const SelectCartShippingRateInput = z.object({
	rate_id: z.string(),
	package_id: z.union([z.number(), z.string()]).nullable().optional(),
})
export type SelectCartShippingRateInput = z.infer<typeof SelectCartShippingRateInput>

const CartShippingAddressInput = z.object(CartAddressFields).partial()
const CartBillingAddressInput = CartBillingAddress.partial().extend(BillingNativeInputFields)

export const UpdateCartAddressInput = z.object({
	shipping_address: CartShippingAddressInput.optional(),
	billing_address: CartBillingAddressInput.optional(),
})
export type CartBillingAddressInput = Omit<z.input<typeof CartBillingAddress>, "additional_fields"> & {
	additional_fields: BillingAdditionalFieldsSubmission
}
export type CartShippingAddressInput = Omit<z.input<typeof CartShippingAddress>, "additional_fields"> & {
	additional_fields: AddressAdditionalFieldsSubmission
}
export type UpdateCartAddressInput = {
	billing_address?: Partial<Omit<CartBillingAddressInput, "additional_fields">> & { additional_fields?: BillingAdditionalFieldsInput }
	shipping_address?: Partial<Omit<CartShippingAddressInput, "additional_fields">> & { additional_fields?: AddressAdditionalFieldsInput }
}
