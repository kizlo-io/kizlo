import { NumberLike } from "@kizlo/shared"
import z from "zod/v4"
import type { WP_Schema } from "../wordpress/types"
export type SeoHead = WP_Schema<"kizlo.final.seo_head">
export type SeoSchema = WP_Schema<"kizlo.final.seo_schema">
export type Seo = WP_Schema<"kizlo.final.seo">

export const CONTENT_TYPES = ["post_type", "taxonomy", "author"] as const
const ContentType = z.enum(CONTENT_TYPES)
export type ContentType = WP_Schema<"kizlo.final.content_type">
export type Sitemap = WP_Schema<"kizlo.final.sitemap">
export type SitemapList = WP_Schema<"kizlo.final.sitemap_list">
export type SitemapIndex = WP_Schema<"kizlo.final.sitemap_index">
export type SitemapUrlImage = WP_Schema<"kizlo.final.sitemap_url_image">
export type SitemapUrl = WP_Schema<"kizlo.final.sitemap_url">
export type SitemapUrlList = WP_Schema<"kizlo.final.sitemap_url_list">

export const ListSitemapUrlInputBase = z.object({
	type: ContentType,
	page: NumberLike.optional(),
})
export type ListSitemapUrlInputBase = z.input<typeof ListSitemapUrlInputBase>

export const ListSitemapUrlInput = z.union([
	ListSitemapUrlInputBase.extend({
		type: ContentType.exclude(["author"]),
		key: z.string(),
	}),
	ListSitemapUrlInputBase.extend({
		type: ContentType.extract(["author"]),
	}),
])
export type ListSitemapUrlInput = z.infer<typeof ListSitemapUrlInput>
export type RobotsRule = WP_Schema<"kizlo.final.robots_rule">
export type Robots = WP_Schema<"kizlo.final.robots">
