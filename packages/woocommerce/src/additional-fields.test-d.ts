import type { WP_Schema } from "kizlo"
import { expectTypeOf } from "vitest"
import type { AddressAdditionalFields, BillingAdditionalFields } from "./additional-fields"
import type { Cart, UpdateCartAddressInput } from "./cart/schema"
import type { Checkout, ConfirmCheckoutInput, RetryCheckoutInput, UpdateCheckoutInput } from "./checkout/schema"
import type { Customer } from "./customer/schema"
import type { Order } from "./order/schema"
import type { BillingAddress, ShippingAddress } from "./schema"

expectTypeOf<Cart["billing_address"]["additional_fields"]["qa/reference"]>().toEqualTypeOf<string | undefined>()
expectTypeOf<Cart["shipping_address"]["additional_fields"]["qa/address-flag"]>().toEqualTypeOf<boolean | undefined>()
expectTypeOf<Checkout["additional_fields"]["qa/opt-in"]>().toEqualTypeOf<boolean | undefined>()
expectTypeOf<Order["additional_fields"]["qa/slot"]>().toEqualTypeOf<"" | "morning" | "afternoon" | undefined>()
expectTypeOf<Customer["billing"]["additional_fields"]["qa/reference"]>().toEqualTypeOf<string | undefined>()
expectTypeOf<Customer["shipping"]["additional_fields"]["qa/address-flag"]>().toEqualTypeOf<boolean | undefined>()
expectTypeOf<Customer["billing"]["additional_fields"]["qa/reference"]>().toEqualTypeOf<string | undefined>()
expectTypeOf<BillingAddress["additional_fields"]>().toEqualTypeOf<BillingAdditionalFields | undefined>()
expectTypeOf<ShippingAddress["additional_fields"]>().toEqualTypeOf<AddressAdditionalFields | undefined>()
expectTypeOf<Customer["additional_fields"]["qa/opt-in"]>().toEqualTypeOf<boolean | undefined>()
expectTypeOf<WP_Schema<"woocommerce.additional-fields.address.read">["kizlo/tax-id"]>().toEqualTypeOf<string | undefined>()
expectTypeOf<Checkout["additional_fields"]["qa/opt-in"]>().toEqualTypeOf<boolean | undefined>()
expectTypeOf<NonNullable<ConfirmCheckoutInput["additional_fields"]>["qa/opt-in"]>().toEqualTypeOf<boolean | undefined>()
expectTypeOf<NonNullable<RetryCheckoutInput["additional_fields"]>["qa/slot"]>().toEqualTypeOf<"" | "morning" | "afternoon" | undefined>()

const address: UpdateCartAddressInput = { shipping_address: { additional_fields: { "qa/reference": "", "qa/address-flag": false } } }
const checkout: UpdateCheckoutInput = { additional_fields: { "qa/opt-in": false, "qa/slot": "morning" } }
// @ts-expect-error contact keys do not belong in address literal inputs
const contactInAddress: UpdateCartAddressInput = { shipping_address: { additional_fields: { "qa/opt-in": false } } }
// @ts-expect-error address keys do not belong in checkout literal inputs
const addressInCheckout: UpdateCheckoutInput = { additional_fields: { "qa/reference": "BILL" } }
// @ts-expect-error checkbox assignments must be boolean
const wrongBoolean: UpdateCheckoutInput = { additional_fields: { "qa/opt-in": "false" } }
// @ts-expect-error select assignments must use an official option or optional empty value
const wrongSelect: ConfirmCheckoutInput["additional_fields"] = { "qa/slot": "evening" }
// @ts-expect-error retry retains checkbox types
const wrongRetry: RetryCheckoutInput["additional_fields"] = { "qa/opt-in": "true" }
void [address, checkout, contactInAddress, addressInCheckout, wrongBoolean, wrongSelect, wrongRetry]

expectTypeOf<Cart["billing_address"]["tax_id"]>().toEqualTypeOf<string>()
expectTypeOf<"kizlo/tax-id" extends keyof Cart["billing_address"]["additional_fields"] ? true : false>().toEqualTypeOf<false>()
expectTypeOf<"kizlo/tax-id" extends keyof Checkout["billing_address"]["additional_fields"] ? true : false>().toEqualTypeOf<false>()
expectTypeOf<"kizlo/tax-id" extends keyof Order["billing_address"]["additional_fields"] ? true : false>().toEqualTypeOf<false>()
expectTypeOf<"kizlo/tax-id" extends keyof Customer["billing"]["additional_fields"] ? true : false>().toEqualTypeOf<false>()
const native: UpdateCartAddressInput = { billing_address: { tax_id: "", additional_fields: { "qa/address-flag": false } } }
// @ts-expect-error the native projection is the only billing input
const duplicate: UpdateCartAddressInput = { billing_address: { tax_id: "GB", additional_fields: { "kizlo/tax-id": "GB" } } }
// @ts-expect-error confirm must not expose two independently writable tax values
const duplicateConfirm: ConfirmCheckoutInput["billing_address"]["additional_fields"] = { "kizlo/tax-id": "GB" }
// @ts-expect-error retry uses the same billing projection
const duplicateRetry: RetryCheckoutInput["billing_address"]["additional_fields"] = { "kizlo/tax-id": "GB" }
void [native, duplicate, duplicateConfirm, duplicateRetry]
