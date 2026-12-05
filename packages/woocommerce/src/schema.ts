import z from "zod/v4"
import {
	type AddressAdditionalFields,
	AddressAdditionalFieldsSchema,
	type BillingAdditionalFields,
	BillingAdditionalFieldsSchema,
} from "./additional-fields"
import { BillingNativeFields } from "./field-projections"

export const Totals = z.object({
	discount_total: z.number(),
	discount_tax_total: z.number(),
	shipping_total: z.number(),
	shipping_tax_total: z.number(),
	fee_total: z.number(),
	fee_tax_total: z.number(),
	tax_total: z.number(),
	total: z.number(),
})

export const ItemTotals = z.object({
	unit_price: z.number(),
	gross_amount: z.number(),
	discount_amount: z.number(),
	discount_tax_amount: z.number(),
	net_amount: z.number(),
	tax_amount: z.number(),
	total: z.number(),
})

export const ShippingAddress = z.object({
	additional_fields: AddressAdditionalFieldsSchema.optional(),
	first_name: z.string(),
	last_name: z.string(),
	phone: z.string(),
	company: z.string().optional(),
	address_1: z.string(),
	address_2: z.string().optional(),
	city: z.string(),
	postcode: z.string(),
	state: z.string(),
	country: z.string(),
})
export type ShippingAddress = Omit<z.infer<typeof ShippingAddress>, "additional_fields"> & { additional_fields?: AddressAdditionalFields }

export const BillingAddress = ShippingAddress.extend({
	email: z.string(),
	...BillingNativeFields,
	additional_fields: BillingAdditionalFieldsSchema.optional(),
})
export type BillingAddress = Omit<z.infer<typeof BillingAddress>, "additional_fields"> & { additional_fields?: BillingAdditionalFields }
