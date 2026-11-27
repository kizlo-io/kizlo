import { arrayable, lenient, NumberLike } from "@kizlo/shared"
import z from "zod/v4"
import { ListOrder } from "../shared/schema"
import type { WP_Schema } from "../wordpress/types"

const WP_MENU_ITEM_ORDER_BYES = [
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
const WP_MENU_ITEM_TAX_RELATIONS = ["AND", "OR"] as const

export const MENU_TYPES = ["page", "post", "category", "tag", "product", "product_cat", "product_tag", "custom"] as const
export type MenuType = WP_Schema<"kizlo.final.menu_type">
export type MenuTarget = WP_Schema<"kizlo.final.menu_target">
export type MenuItem = WP_Schema<"kizlo.final.menu_item">

export type MenuGroupItem = WP_Schema<"kizlo.final.menu_group_item">
export type MenuItemList = WP_Schema<"kizlo.final.menu_item_list">
export type MenuGroupItemList = WP_Schema<"kizlo.final.menu_group_item_list">

// ====================================================
// LIST
// ====================================================

const MenuItemOrderBy = z.enum(WP_MENU_ITEM_ORDER_BYES).exclude(["modified"])
export type MenuItemOrderBy = WP_Schema<"kizlo.final.menu_item_order_by">

export const MENU_ITEM_SEARCH_COLUMNS = ["post_title", "post_content", "post_excerpt"] as const
const MenuItemSearchColumn = z.enum(MENU_ITEM_SEARCH_COLUMNS)
export type MenuItemSearchColumn = WP_Schema<"kizlo.final.menu_item_search_column">

export const ListMenuInput = z.object({
	page: NumberLike.pipe(z.number().int().min(1)).catch(1).optional(),
	per_page: lenient(NumberLike.pipe(z.number().int().min(1).max(100))),
	search: lenient(z.string()),
	after: lenient(z.string()),
	before: lenient(z.string()),
	exclude: lenient(arrayable(NumberLike)),
	include: lenient(arrayable(NumberLike)),
	offset: lenient(NumberLike.pipe(z.number().int().min(0))),
	order: lenient(ListOrder),
	orderby: lenient(MenuItemOrderBy),
	search_columns: lenient(z.array(MenuItemSearchColumn)),
	slug: lenient(arrayable(z.string())),
	tax_relation: lenient(z.enum(WP_MENU_ITEM_TAX_RELATIONS)),
	menus: lenient(arrayable(NumberLike)),
	menus_exclude: lenient(arrayable(NumberLike)),
	menu_order: lenient(NumberLike.pipe(z.number().int())),
})
export type ListMenuInputIn = z.input<typeof ListMenuInput>
export type ListMenuInputOut = z.output<typeof ListMenuInput>
