import { arrayable, BooleanLike, lenient, NumberLike } from "@kizlo/shared"
import z from "zod/v4"
import { IdentifierInput, ListOrder } from "../shared/schema"
import type { WP_CustomFields, WP_EndpointData } from "../wordpress"
import type { WP_Schema } from "../wordpress/types"

const WP_TAG_ORDER_BYS = ["id", "include", "name", "slug", "include_slugs", "term_group", "description", "count"] as const

// ====================================================
// TAG
// ====================================================

type PublicTag = WP_EndpointData<"tags.retrieve">
export type TagCustomFields = [PublicTag] extends [never]
	? WP_CustomFields<"kizlo.taxonomies.post_tag">
	: NonNullable<PublicTag["kizlo"]>["custom"]
export type Tag = WP_EndpointData<"kizlo.content.taxonomies.post_tag.retrieve">

// ====================================================
// RETRIEVE
// ====================================================

export const RetrieveTagInput = z.object({
	identifier: IdentifierInput,
})
export type RetrieveTagInput = z.input<typeof RetrieveTagInput>
export type TagList = WP_EndpointData<"kizlo.content.taxonomies.post_tag.list">

const TagOrderBy = z.enum(WP_TAG_ORDER_BYS)
export type TagOrderBy = WP_Schema<"kizlo.final.tag_order_by">

export const ListTagInput = z.object({
	page: NumberLike.pipe(z.number().int().min(1)).catch(1).optional(),
	per_page: lenient(NumberLike.pipe(z.number().int().min(1).max(100))),
	search: lenient(z.string()),
	exclude: lenient(arrayable(NumberLike)),
	include: lenient(arrayable(NumberLike)),
	order: lenient(ListOrder),
	order_by: lenient(TagOrderBy),
	hide_empty: lenient(BooleanLike),
	post: lenient(NumberLike),
	slug: lenient(arrayable(z.string())),
})
export type ListTagInputIn = z.input<typeof ListTagInput>
export type ListTagInputOut = z.output<typeof ListTagInput>
