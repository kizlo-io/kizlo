import { expect, test } from "vitest"
import { ConfirmCheckoutInput, RetryCheckoutInput } from "./schema"

test.each(["0", "1250", "001250", "9007199254740993"])("reviewed total %s survives parsing unchanged", (expected_total) => {
	expect(ConfirmCheckoutInput.shape.expected_total.parse(expected_total)).toBe(expected_total)
})

test("reviewed total is optional", () => {
	expect(ConfirmCheckoutInput.shape.expected_total.parse(undefined)).toBeUndefined()
})

test.each(["", "-1", "+1", "1.5", "1e3", "a", " 1", "1 ", "1\n", "１２", 0, 1250, null, false])(
	"reviewed total rejects %j without coercion",
	(expected_total) => {
		expect(ConfirmCheckoutInput.shape.expected_total.safeParse(expected_total).success).toBe(false)
	},
)

for (const [operation, schema] of Object.entries({ confirm: ConfirmCheckoutInput, retry: RetryCheckoutInput })) {
	const input = { payment_method: "bacs", key: "key", order_id: 42 }

	test(`${operation} accepts minimal billing and partial shipping without address defaults`, () => {
		const billing_address = { additional_fields: {} }
		const shipping_address = { city: "London", additional_fields: { "qa/address-flag": false } }
		const parsed = schema.parse({ ...input, billing_address, shipping_address })
		expect(parsed.billing_address).toEqual(billing_address)
		expect(parsed.shipping_address).toEqual(shipping_address)
		expect(schema.parse({ ...input, billing_address })).not.toHaveProperty("shipping_address")
	})

	test(`${operation} retains explicit empty core fields and Tax ID`, () => {
		const billing_address = { email: "", company: "", address_2: "", phone: "", tax_id: "", additional_fields: {} }
		expect(schema.parse({ ...input, billing_address }).billing_address).toEqual(billing_address)
	})

	test(`${operation} requires billing and additional_fields on supplied addresses`, () => {
		expect(schema.safeParse(input).success).toBe(false)
		expect(schema.safeParse({ ...input, billing_address: {} }).success).toBe(false)
		expect(schema.safeParse({ ...input, billing_address: { additional_fields: {} }, shipping_address: {} }).success).toBe(false)
	})

	test.each([null, [], { "qa/reference": 42 }, { "kizlo/tax-id": "GB" }])(
		`${operation} rejects invalid billing additional_fields %j`,
		(additional_fields) => {
			expect(schema.safeParse({ ...input, billing_address: { additional_fields } }).success).toBe(false)
		},
	)
}
