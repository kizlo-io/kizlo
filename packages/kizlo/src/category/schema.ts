import { arrayable, BooleanLike, lenient, NumberLike } from "@kizlo/shared"
import z from "zod/v4"
import { IdentifierInput, ListOrder } from "../shared/schema"
import type { WP_CustomFields, WP_EndpointData } from "../wordpress"
import type { WP_Schema } from "../wordpress/types"

const WP_CATEGORY_ORDER_BYS = ["id", "include", "name", "slug", "include_slugs", "term_group", "description", "count"] as const

// ====================================================
// CATEGORY
// ====================================================

type PublicCategory = WP_EndpointData<"categories.retrieve">
export type CategoryCustomFields = [PublicCategory] extends [never]
	? WP_CustomFields<"kizlo.taxonomies.category">
	: NonNullable<PublicCategory["kizlo"]>["custom"]
export type Category = WP_EndpointData<"kizlo.content.taxonomies.category.retrieve">

// ====================================================
// RETRIEVE
// ====================================================

export const RetrieveCategoryInput = z.object({
	identifier: IdentifierInput,
})
export type RetrieveCategoryInput = z.input<typeof RetrieveCategoryInput>
export type CategoryList = WP_EndpointData<"kizlo.content.taxonomies.category.list">

const CategoryOrderBy = z.enum(WP_CATEGORY_ORDER_BYS)
export type CategoryOrderBy = WP_Schema<"kizlo.final.category_order_by">

export const ListCategoryInput = z.object({
	page: NumberLike.pipe(z.number().int().min(1)).catch(1).optional(),
	per_page: lenient(NumberLike.pipe(z.number().int().min(1).max(100))),
	search: lenient(z.string()),
	exclude: lenient(arrayable(NumberLike)),
	include: lenient(arrayable(NumberLike)),
	order: lenient(ListOrder),
	order_by: lenient(CategoryOrderBy),
	hide_empty: lenient(BooleanLike),
	parent: lenient(NumberLike),
	post: lenient(NumberLike),
	slug: lenient(arrayable(z.string())),
})
export type ListCategoryInputIn = z.input<typeof ListCategoryInput>
export type ListCategoryInputOut = z.output<typeof ListCategoryInput>
