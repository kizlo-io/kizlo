import { arrayable, NumberLike } from "@kizlo/shared"
import z from "zod/v4"
import { ListOrder } from "../shared/schema"
import type { WP_Schema } from "../wordpress/types"
export type CommentAuthorRef = WP_Schema<"kizlo.final.comment_author_ref">
export type CommentPostRef = WP_Schema<"kizlo.final.comment_post_ref">
export type Comment = WP_Schema<"kizlo.final.comment">

// ====================================================
// RETRIEVE
// ====================================================

export const GetCommentInput = z.object({
	id: NumberLike,
	password: z.string().optional(),
})
export type GetCommentInput = z.input<typeof GetCommentInput>
export type GetCommentInputOut = z.output<typeof GetCommentInput>

// ====================================================
// LIST
// ====================================================

export const COMMENT_LIST_ORDER_BYS = ["date", "id", "include", "post", "parent"] as const
const CommentListOrderBy = z.enum(COMMENT_LIST_ORDER_BYS)
export type CommentListOrderBy = WP_Schema<"kizlo.final.comment_list_order_by">

export const ListCommentInput = z.object({
	page: NumberLike.optional(),
	per_page: NumberLike.optional(),
	search: z.string().optional(),
	after: z.iso.datetime().optional(),
	author: arrayable(NumberLike).optional(),
	author_exclude: arrayable(NumberLike).optional(),
	before: z.iso.datetime().optional(),
	exclude: arrayable(NumberLike).optional(),
	include: arrayable(NumberLike).optional(),
	offset: NumberLike.optional(),
	order: ListOrder.optional(),
	orderby: CommentListOrderBy.optional(),
	parent: arrayable(NumberLike).optional(),
	parent_exclude: arrayable(NumberLike).optional(),
	post: arrayable(NumberLike).optional(),
	password: z.string().optional(),
})
export type ListCommentInput = z.input<typeof ListCommentInput>
export type ListCommentInputOut = z.output<typeof ListCommentInput>
export type CommentList = WP_Schema<"kizlo.final.comment_list">

// ====================================================
// SUBMIT
// ====================================================

export const SubmitCommentInput = z.object({
	post_id: z.number(),
	parent_id: z.number().optional(),
	content: z.string(),
	author_email: z.email().optional(),
	author_name: z.string().optional(),
	author_url: z.url().optional(),
	captcha_token: z.string().optional(),
})
export type SubmitCommentInput = z.infer<typeof SubmitCommentInput>
