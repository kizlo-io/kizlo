import { arrayable, BooleanLike, lenient, NumberLike } from "@kizlo/shared"
import z from "zod/v4"
import { customFieldsSchema, IdentifierInput, ListOrder } from "../shared/schema"
import type { WP_CustomFields, WP_EndpointData } from "../wordpress"
import type { WP_Schema } from "../wordpress/types"

const WP_POST_ORDER_BYES = ["author", "date", "id", "include", "modified", "parent", "relevance", "slug", "include_slugs", "title"] as const
const WP_POST_TAX_RELATIONS = ["AND", "OR"] as const
export type PostTypeFormat = WP_Schema<"kizlo.final.post_type_format">
export type PostStatus = WP_Schema<"kizlo.final.post_status">
export type PostAuthorRef = WP_Schema<"kizlo.final.post_author_ref">
export type PostCategoryRef = WP_Schema<"kizlo.final.post_category_ref">
export type PostTagRef = WP_Schema<"kizlo.final.post_tag_ref">

type PublicPost = WP_EndpointData<"kizlo.content.post.retrieve">
export type PostCustomFields = [PublicPost] extends [never] ? WP_CustomFields<"kizlo.post_types.post"> : NonNullable<PublicPost["custom"]>

export const PostCustomFieldsSchema: z.ZodType<PostCustomFields, PostCustomFields> = customFieldsSchema<PostCustomFields>()
export type Post = WP_EndpointData<"kizlo.content.post.retrieve">

// ====================================================
// RETRIEVE
// ====================================================

export const RetrievePostInput = z.object({
	identifier: IdentifierInput,
	password: z.string().optional(),
	preview_token: z.string().optional(),
})
export type RetrievePostInput = z.input<typeof RetrievePostInput>
export type PostList = WP_EndpointData<"kizlo.content.post.list">

const PostOrderBy = z.enum(WP_POST_ORDER_BYES)
export type PostOrderBy = WP_Schema<"kizlo.final.post_order_by">

export const POST_SEARCH_COLUMNS = ["post_title", "post_content", "post_excerpt"] as const
const PostSearchColumn = z.enum(POST_SEARCH_COLUMNS)
export type PostSearchColumn = WP_Schema<"kizlo.final.post_search_column">

export const ListPostInput = z.object({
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
	orderby: lenient(PostOrderBy),
	search_columns: lenient(z.array(PostSearchColumn)),
	slug: lenient(arrayable(z.string())),
	tax_relation: lenient(z.enum(WP_POST_TAX_RELATIONS)),
	categories: lenient(arrayable(NumberLike)),
	categories_exclude: lenient(arrayable(NumberLike)),
	tags: lenient(arrayable(NumberLike)),
	tags_exclude: lenient(arrayable(NumberLike)),
	sticky: lenient(BooleanLike),
})
export type ListPostInputIn = z.input<typeof ListPostInput>
export type ListPostInputOut = z.output<typeof ListPostInput>
