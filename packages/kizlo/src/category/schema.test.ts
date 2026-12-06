import { expect, test } from "vitest"
import { ListCategoryInput } from "./schema"

test("ListCategoryInput coerces a bad page to 1 instead of throwing", () => {
	expect(ListCategoryInput.parse({ page: -1 })).toEqual({ page: 1 })
	expect(ListCategoryInput.parse({ page: "abc" })).toEqual({ page: 1 })
	expect(ListCategoryInput.parse({ page: "3" })).toEqual({ page: 3 })
})

test("ListCategoryInput drops an out-of-range per_page instead of throwing", () => {
	expect(ListCategoryInput.parse({ per_page: 500 })).toEqual({})
	expect(ListCategoryInput.parse({ per_page: 0 })).toEqual({})
	expect(ListCategoryInput.parse({ per_page: "20" })).toEqual({ per_page: 20 })
})

test("ListCategoryInput drops an unknown order_by but keeps a valid one", () => {
	expect(ListCategoryInput.parse({ order_by: "bogus" })).toEqual({})
	expect(ListCategoryInput.parse({ order_by: "count" })).toEqual({ order_by: "count" })
})

test("ListCategoryInput coerces booleans and arrayable numbers", () => {
	expect(ListCategoryInput.parse({ hide_empty: "true" })).toEqual({ hide_empty: true })
	expect(ListCategoryInput.parse({ include: "5" })).toEqual({ include: 5 })
	expect(ListCategoryInput.parse({ include: ["5", "6"] })).toEqual({ include: [5, 6] })
})

test("ListCategoryInput drops a filter with an uncoercible value", () => {
	expect(ListCategoryInput.parse({ parent: "x" })).toEqual({})
	expect(ListCategoryInput.parse({ exclude: ["x", 2] })).toEqual({})
})

test("ListCategoryInput never throws on a fully invalid query", () => {
	expect(() => ListCategoryInput.parse({ page: -3, per_page: 9999, order_by: "nope", parent: "bad", hide_empty: "maybe" })).not.toThrow()
})
