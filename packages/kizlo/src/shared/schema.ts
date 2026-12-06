import { NumberLike } from "@kizlo/shared"
import z from "zod/v4"
import type { WP_Schema } from "../wordpress/types"

export const LIST_ORDER = ["asc", "desc"] as const

export const ListOrder = z.enum(LIST_ORDER)
export type ListOrder = WP_Schema<"kizlo.final.list_order">

export const ListMetadata = z.object({
	page: z.number(),
	total_items: z.number(),
	total_pages: z.number(),
	next_page: z.number().nullable(),
	prev_page: z.number().nullable(),
	has_next_page: z.boolean(),
	has_prev_page: z.boolean(),
})
export type ListMetadata = WP_Schema<"kizlo.final.list_metadata">

export const CurrencyFormat = z.object({
	currency_code: z.string(),
	currency_symbol: z.string(),
	currency_prefix: z.string(),
	currency_suffix: z.string(),
	currency_minor_unit: z.number(),
	currency_decimal_separator: z.string(),
	currency_thousand_separator: z.string(),
})
export type CurrencyFormat = WP_Schema<"kizlo.final.currency_format">

export const IdentifierInput = z.union([NumberLike, z.string()])
export type IdentifierInput = z.output<typeof IdentifierInput>

/** Preserve a project's generated custom-field shape while checking the runtime value is an object. */
export const customFieldsSchema = <TCustom extends object>() =>
	z.custom<TCustom>(
		(value) => typeof value === "object" && value !== null && !Array.isArray(value),
		"Expected custom fields to be an object",
	)
export type PreviewTokenPayload = WP_Schema<"kizlo.final.preview_token_payload">
export type PreviewTokenData = WP_Schema<"kizlo.final.preview_token_data">
