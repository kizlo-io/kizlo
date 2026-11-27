import { arrayable, BooleanLike, NumberLike } from "@kizlo/shared"
import type { WP_Schema } from "kizlo"
import { customFieldsSchema, IdentifierInput } from "kizlo"
import { z } from "zod/v4"
import type { ProductCustomFields } from "./types"

export const SWATCH_TYPES = ["text", "color", "image"] as const
export type SwatchType = WP_Schema<"woocommerce.final.swatch_type">

export const PRODUCT_TYPES = ["simple", "grouped", "external", "variable", "variation"] as const
export type ProductType = WP_Schema<"woocommerce.final.product_type">
export type ProductTermSummary = WP_Schema<"woocommerce.final.product_brand_summary">
export type ProductTagSummary = WP_Schema<"woocommerce.final.product_brand_summary">
export type ProductBrandSummary = WP_Schema<"woocommerce.final.product_brand_summary">
export type ProductCategorySummary = WP_Schema<"woocommerce.final.product_brand_summary">
export type ProductAttributeTermSummary = WP_Schema<"woocommerce.final.product_attribute_term_summary">
export type ProductAttributeSummary = WP_Schema<"woocommerce.final.product_attribute_summary">
export type ProductVariationAttributeSummary = WP_Schema<"woocommerce.final.product_variation_attribute_summary">
export type ProductVariationSummary = WP_Schema<"woocommerce.final.product_variation_summary">
export type ProductPriceRange = WP_Schema<"woocommerce.final.product_price_range">
export type ProductPrices = WP_Schema<"woocommerce.final.product_prices">
export type ProductStockAvailability = WP_Schema<"woocommerce.final.product_stock_availability">
export type ProductDimensions = WP_Schema<"woocommerce.final.product_dimensions">
export type ProductAddToCart = WP_Schema<"woocommerce.final.product_add_to_cart">
export type ProductExtensions = WP_Schema<"woocommerce.final.product_extensions">
export type ProductSummary = WP_Schema<"woocommerce.final.product_summary">
export type ProductRecommendations = WP_Schema<"woocommerce.final.product_recommendations">

export const ProductCustomFieldsSchema: z.ZodType<ProductCustomFields, ProductCustomFields> = customFieldsSchema<ProductCustomFields>()
export type Product = WP_Schema<"woocommerce.final.product">
export type ProductList = WP_Schema<"woocommerce.final.product_list">

export const RetrieveProductInput = z.object({
	identifier: IdentifierInput,
	preview_token: z.string().optional(),
	recommendations: BooleanLike.optional(),
})
export type RetrieveProductInput = z.input<typeof RetrieveProductInput>

const PRODUCTS_ORDER_BYS = [
	"date",
	"modified",
	"id",
	"include",
	"title",
	"slug",
	"price",
	"popularity",
	"rating",
	"menu_order",
	"comment_count",
] as const

const ProductOrderBy = z.enum(PRODUCTS_ORDER_BYS)
export type ProductOrderBy = WP_Schema<"woocommerce.final.product_order_by">

export const PRODUCT_DATE_COLUMNS = ["date", "date_gmt", "modified", "modified_gmt"] as const
const ProductDateColumn = z.enum(PRODUCT_DATE_COLUMNS)
export type ProductDateColumn = WP_Schema<"woocommerce.final.product_date_column">

const PRODUCT_TAXONOMY_OPERATORS = ["in", "not_in", "and"] as const
const ProductTaxonomyOperator = z.enum(PRODUCT_TAXONOMY_OPERATORS)
export type ProductTaxonomyOperator = WP_Schema<"woocommerce.final.product_taxonomy_operator">

export const PRODUCT_ATTRIBUTE_RELATIONS = ["in", "and"] as const
const ProductAttributeRelation = z.enum(PRODUCT_ATTRIBUTE_RELATIONS)
export type ProductAttributeRelation = WP_Schema<"woocommerce.final.product_attribute_relation">

export const PRODUCT_STOCK_STATUSES = ["instock", "outofstock", "onbackorder"] as const
const ProductStockStatus = z.enum(PRODUCT_STOCK_STATUSES)
export type ProductStockStatus = WP_Schema<"woocommerce.final.product_stock_status">

export const PRODUCT_CATALOG_VISIBILITIES = ["any", "visible", "catalog", "search", "hidden"] as const
const ProductCatalogVisibility = z.enum(PRODUCT_CATALOG_VISIBILITIES)
export type ProductCatalogVisibility = WP_Schema<"woocommerce.final.product_catalog_visibility">

export const PRODUCT_RATINGS = [1, 2, 3, 4, 5] as const
const ProductRating = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)])
export type ProductRating = WP_Schema<"woocommerce.final.product_rating">

const ProductRatingInput = NumberLike.pipe(ProductRating)
const ProductTermIdentifier = z.union([NumberLike, z.string()])
const ProductTaxonomyName = z
	.string()
	.min(1)
	.regex(/^[a-z0-9_-]+$/)
	.refine((name) => !name.endsWith("_operator"))

const ProductAttributeFilter = z.object({
	taxonomy: z.string(),
	slug: arrayable(z.string()).optional(),
	term_id: arrayable(NumberLike).optional(),
	operator: ProductTaxonomyOperator.optional(),
})
export type ProductAttributeFilter = WP_Schema<"woocommerce.final.product_attribute_filter">

const ProductTaxonomyFilter = z
	.object({
		taxonomy: ProductTaxonomyName,
		term_ids: arrayable(NumberLike).optional(),
		slugs: arrayable(z.string()).optional(),
		operator: ProductTaxonomyOperator.optional(),
	})
	.refine((filter) => (filter.term_ids === undefined) !== (filter.slugs === undefined), {
		message: "Provide either term_ids or slugs.",
	})
export type ProductTaxonomyFilter = WP_Schema<"woocommerce.final.product_taxonomy_filter">

export const ListProductInput = z.object({
	page: NumberLike.optional(),
	per_page: NumberLike.optional(),
	search: z.string().optional(),
	recommendations: BooleanLike.optional(),
	slug: arrayable(z.string()).optional(),
	after: z.string().optional(),
	before: z.string().optional(),
	date_column: ProductDateColumn.optional(),
	exclude: arrayable(NumberLike).optional(),
	include: arrayable(NumberLike).optional(),
	offset: NumberLike.optional(),
	order: z.enum(["asc", "desc"]).optional(),
	order_by: ProductOrderBy.optional(),
	parent: arrayable(NumberLike).optional(),
	parent_exclude: arrayable(NumberLike).optional(),
	type: z.string().optional(),
	sku: arrayable(z.string()).optional(),
	featured: BooleanLike.optional(),
	category: arrayable(ProductTermIdentifier).optional(),
	category_operator: ProductTaxonomyOperator.optional(),
	brand: arrayable(ProductTermIdentifier).optional(),
	brand_operator: ProductTaxonomyOperator.optional(),
	tag: arrayable(ProductTermIdentifier).optional(),
	tag_operator: ProductTaxonomyOperator.optional(),
	on_sale: BooleanLike.optional(),
	min_price: NumberLike.optional(),
	max_price: NumberLike.optional(),
	stock_status: arrayable(ProductStockStatus).optional(),
	attributes: z.array(ProductAttributeFilter).optional(),
	attribute_relation: ProductAttributeRelation.optional(),
	catalog_visibility: ProductCatalogVisibility.optional(),
	rating: arrayable(ProductRatingInput).optional(),
	related: NumberLike.optional(),
	taxonomies: z.array(ProductTaxonomyFilter).optional(),
})
export type ListProductInput = z.input<typeof ListProductInput>
export type ListProductInputOut = z.output<typeof ListProductInput>
export type ProductFiltersPriceRange = WP_Schema<"woocommerce.final.product_filters_price_range">
export type ProductFiltersStockStatus = WP_Schema<"woocommerce.final.product_filters_stock_status">
export type ProductFiltersRatingCount = WP_Schema<"woocommerce.final.product_filters_rating_count">
export type ProductFiltersTerm = WP_Schema<"woocommerce.final.product_filters_term">
export type ProductFiltersTaxonomyTerm = WP_Schema<"woocommerce.final.product_filters_taxonomy_term">
export type ProductFiltersAttributeTerm = WP_Schema<"woocommerce.final.product_filters_attribute_term">
export type ProductFilters = WP_Schema<"woocommerce.final.product_filters">

const ProductAttributeCount = z.object({
	taxonomy: z.string(),
	operator: z.enum(["or", "and"]).optional(),
})
export type ProductAttributeCount = WP_Schema<"woocommerce.final.product_attribute_count">

export const RetrieveProductFiltersInput = ListProductInput.omit({ recommendations: true }).extend({
	rating_counts: BooleanLike.optional(),
	stock_status_counts: BooleanLike.optional(),
	taxonomy_counts: z.array(z.string()).optional(),
	attribute_counts: z.array(ProductAttributeCount).optional(),
})
export type RetrieveProductFiltersInput = z.input<typeof RetrieveProductFiltersInput>
export type RetrieveProductFiltersInputOut = z.output<typeof RetrieveProductFiltersInput>
