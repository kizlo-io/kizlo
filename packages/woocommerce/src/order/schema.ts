import { NumberLike } from "@kizlo/shared"
import type { WP_Schema } from "kizlo"
import { z } from "zod/v4"

export type OrderItemProduct = WP_Schema<"woocommerce.final.order_item_product">
export type OrderItem = WP_Schema<"woocommerce.final.order_item">
export type OrderFee = WP_Schema<"woocommerce.final.order_fee">
export type OrderTotals = WP_Schema<"woocommerce.final.order_totals">
export type Order = WP_Schema<"woocommerce.final.order">

export const GetOrderInput = z.object({
	order_id: NumberLike,
	key: z.string().optional(),
	billing_email: z.email().optional(),
})
export type GetOrderInput = z.input<typeof GetOrderInput>

export const ListOrderInput = z.object({
	page: NumberLike.pipe(z.int().min(1)).optional(),
	per_page: NumberLike.pipe(z.int().min(1).max(100)).optional(),
})
export type ListOrderInput = z.input<typeof ListOrderInput>
export type OrderList = WP_Schema<"woocommerce.final.order_list">
