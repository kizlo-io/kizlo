import { expect, test } from "vitest"
import { ListTagInput } from "./schema"

test("ListTagInput coerces a bad page to 1 instead of throwing", () => {
	expect(ListTagInput.parse({ page: -1 })).toEqual({ page: 1 })
	expect(ListTagInput.parse({ page: "abc" })).toEqual({ page: 1 })
	expect(ListTagInput.parse({ page: "3" })).toEqual({ page: 3 })
})

test("ListTagInput drops an out-of-range per_page instead of throwing", () => {
	expect(ListTagInput.parse({ per_page: 500 })).toEqual({})
	expect(ListTagInput.parse({ per_page: 0 })).toEqual({})
	expect(ListTagInput.parse({ per_page: "20" })).toEqual({ per_page: 20 })
})

test("ListTagInput drops an unknown order_by but keeps a valid one", () => {
	expect(ListTagInput.parse({ order_by: "bogus" })).toEqual({})
	expect(ListTagInput.parse({ order_by: "count" })).toEqual({ order_by: "count" })
})

test("ListTagInput coerces booleans and arrayable numbers", () => {
	expect(ListTagInput.parse({ hide_empty: "true" })).toEqual({ hide_empty: true })
	expect(ListTagInput.parse({ include: "5" })).toEqual({ include: 5 })
	expect(ListTagInput.parse({ include: ["5", "6"] })).toEqual({ include: [5, 6] })
})

test("ListTagInput drops a filter with an uncoercible value", () => {
	expect(ListTagInput.parse({ exclude: ["x", 2] })).toEqual({})
})

test("ListTagInput never throws on a fully invalid query", () => {
	expect(() => ListTagInput.parse({ page: -3, per_page: 9999, order_by: "nope", hide_empty: "maybe" })).not.toThrow()
})
