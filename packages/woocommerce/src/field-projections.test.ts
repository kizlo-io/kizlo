import { expect, test } from "vitest"
import { resolveRegisteredFieldTarget } from "./field-projections"

const locations = { address: ["kizlo/tax-id", "qa/reference"], contact: ["qa/opt-in"], order: ["qa/message"] }

test("metadata and error targets keep native identity beside the Woo-shaped conditional document", () => {
	expect(resolveRegisteredFieldTarget(locations, "kizlo/tax-id", "billing")).toEqual({
		id: "kizlo/tax-id",
		location: "address",
		group: "billing",
		path: ["billing_address", "tax_id"],
		wire_path: ["billing_address", "kizlo/tax-id"],
	})
	expect(resolveRegisteredFieldTarget(locations, "kizlo/tax-id", "billing", "customer")?.path).toEqual(["billing", "tax_id"])
	expect(resolveRegisteredFieldTarget(locations, "qa/reference", "shipping")?.path).toEqual([
		"shipping_address",
		"additional_fields",
		"qa/reference",
	])
	expect(resolveRegisteredFieldTarget(locations, "qa/opt-in")?.path).toEqual(["additional_fields", "qa/opt-in"])
	expect(resolveRegisteredFieldTarget(locations, "qa/message", "other", "customer")).toBeNull()
	for (const id of ["unknown/key", "billing_address", "kizlo/tax-id"]) expect(resolveRegisteredFieldTarget(locations, id)).toBeNull()
	expect(resolveRegisteredFieldTarget(locations, "kizlo/tax-id", "shipping")).toBeNull()
	expect(resolveRegisteredFieldTarget({ ...locations, contact: ["kizlo/tax-id"] }, "kizlo/tax-id", "billing")).toBeNull()
})
