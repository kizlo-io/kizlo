import { describe, expect, test } from "vitest"
import { ListProductInput, RetrieveProductFiltersInput, RetrieveProductInput } from "./schema"

describe("Product recommendation inputs", () => {
	test("normalizes recommendation query strings to booleans", () => {
		expect(RetrieveProductInput.parse({ identifier: 42, recommendations: "true" }).recommendations).toBe(true)
		expect(ListProductInput.parse({ recommendations: "false" }).recommendations).toBe(false)
	})

	test("keeps the Kizlo-only recommendation option out of product filters", () => {
		expect(RetrieveProductFiltersInput.parse({ recommendations: true })).not.toHaveProperty("recommendations")
	})
})
