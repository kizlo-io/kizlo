import { arrayable, lenient, NumberLike } from "@kizlo/shared"
import z from "zod/v4"
import { customFieldsSchema, IdentifierInput, ListOrder } from "../shared/schema"
import type { WP_CustomFields, WP_EndpointData } from "../wordpress"
import type { WP_Schema } from "../wordpress/types"

const WP_PAGE_ORDER_BYES = [
	"author",
	"date",
	"id",
	"include",
	"modified",
	"parent",
	"relevance",
	"slug",
	"include_slugs",
	"title",
	"menu_order",
] as const
export type PageStatus = WP_Schema<"kizlo.final.page_status">
export type PageAuthorRef = WP_Schema<"kizlo.final.page_author_ref">

type PublicPage = WP_EndpointData<"kizlo.content.page.retrieve">
export type PageCustomFields = [PublicPage] extends [never] ? WP_CustomFields<"kizlo.post_types.page"> : NonNullable<PublicPage["custom"]>

export const PageCustomFieldsSchema: z.ZodType<PageCustomFields, PageCustomFields> = customFieldsSchema<PageCustomFields>()
export type Page = WP_EndpointData<"kizlo.content.page.retrieve">

// ====================================================
// RETRIEVE
// ====================================================

export const RetrievePageInput = z.object({
	identifier: IdentifierInput,
	password: z.string().optional(),
	preview_token: z.string().optional(),
})
export type RetrievePageInput = z.input<typeof RetrievePageInput>
export type PageList = WP_EndpointData<"kizlo.content.page.list">

const PageOrderBy = z.enum(WP_PAGE_ORDER_BYES)
export type PageOrderBy = WP_Schema<"kizlo.final.page_order_by">

export const PAGE_SEARCH_COLUMNS = ["post_title", "post_content", "post_excerpt"] as const
const PageSearchColumn = z.enum(PAGE_SEARCH_COLUMNS)
export type PageSearchColumn = WP_Schema<"kizlo.final.page_search_column">

export const ListPageInput = z.object({
	page: NumberLike.pipe(z.number().int().min(1)).catch(1).optional(),
	per_page: lenient(NumberLike.pipe(z.number().int().min(1).max(100))),
	search: lenient(z.string()),
	after: lenient(z.string()),
	before: lenient(z.string()),
	modified_after: lenient(z.string()),
	modified_before: lenient(z.string()),
	author: lenient(arrayable(NumberLike)),
	author_exclude: lenient(arrayable(NumberLike)),
	exclude: lenient(arrayable(NumberLike)),
	include: lenient(arrayable(NumberLike)),
	offset: lenient(NumberLike.pipe(z.number().int().min(0))),
	order: lenient(ListOrder),
	orderby: lenient(PageOrderBy),
	search_columns: lenient(z.array(PageSearchColumn)),
	slug: lenient(arrayable(z.string())),
	parent: lenient(arrayable(NumberLike)),
	parent_exclude: lenient(arrayable(NumberLike)),
	menu_order: lenient(NumberLike),
})
export type ListPageInputIn = z.input<typeof ListPageInput>
export type ListPageInputOut = z.output<typeof ListPageInput>
