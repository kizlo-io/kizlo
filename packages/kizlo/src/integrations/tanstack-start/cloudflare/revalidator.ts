import z from "zod/v4"
import { KizloError } from "../../../shared/error"
import { createEventHandler, eventValidator } from "../../../webhook"
import {
	type KizloEvent,
	POST_EVENT_TYPES,
	SETTINGS_EVENT_TYPES,
	SETTINGS_INDEXED_EVENT_TYPES,
	type SettingsEventType,
	TERM_EVENT_TYPES,
} from "../../../webhook/schema"
import type { WP_Event } from "../../../wordpress/types"
import { getCacheContext, purgeCache, revalidateTags } from "./cache"
import { validateTags } from "./cache-policy"

type TermDependencies = Record<string, number[]>
export type RevalidationPostData = Extract<KizloEvent, { type: "post.updated" }>["data"] & { affected_terms: TermDependencies }
export type RevalidationTermData = Extract<KizloEvent, { type: "term.updated" }>["data"] & { affected_terms: TermDependencies }
export interface RevalidationPostRule {
	resourceTag(id: number): string
	collectionTags?(data: RevalidationPostData): readonly string[]
}
export interface RevalidationTaxonomyRule {
	resourceTag(id: number): string
	collectionTags?(id: number, data: RevalidationTermData): readonly string[]
}
export type RevalidationSettingsEvent<K extends SettingsEventType> = {
	type: K
	data: K extends (typeof SETTINGS_INDEXED_EVENT_TYPES)[number] ? { key: string } : null
}
export interface RevalidatorOptions {
	eventIntrospection: Record<string, WP_Event>
	/** Public origin whose cache this signed webhook may invalidate. */
	origin?: string
	post_types?: Record<string, RevalidationPostRule>
	taxonomies?: Record<string, RevalidationTaxonomyRule>
	settings?: "purge" | { [K in SettingsEventType]?: (event: RevalidationSettingsEvent<K>) => readonly string[] }
}

const rule = z
	.object({
		resourceTag: z.custom<(...args: never[]) => unknown>((value) => typeof value === "function"),
		collectionTags: z.custom((value) => typeof value === "function").optional(),
	})
	.strict()
const rules = z.record(z.string().regex(/^[a-zA-Z0-9_-]+$/), rule)
const optionsSchema = z
	.object({
		eventIntrospection: z.record(z.string(), z.object({ type: z.string(), data: z.record(z.string(), z.unknown()) })),
		origin: z.url().optional(),
		post_types: rules.optional(),
		taxonomies: rules.optional(),
		settings: z
			.union([
				z.literal("purge"),
				z.partialRecord(
					z.enum(SETTINGS_EVENT_TYPES),
					z.custom((value) => typeof value === "function"),
				),
			])
			.optional(),
	})
	.strict()

/** Optional content-change rules; does not install a response caching policy. */
export function revalidator(options: RevalidatorOptions) {
	const TermDependencies = z.record(z.string().min(1), z.array(z.number().int().positive().max(Number.MAX_SAFE_INTEGER)))
	const PostEventData = eventValidator(options.eventIntrospection["post.updated"])
	const TermEventData = eventValidator(options.eventIntrospection["term.updated"])
	const SettingsIndexedEventData = eventValidator(options.eventIntrospection["settings.post_type.updated"])
	const SettingsSimpleEventData = eventValidator(options.eventIntrospection["settings.site.updated"])
	optionsSchema.parse(options)
	const purgeSettings = options.settings === "purge"
	const settings = typeof options.settings === "object" ? options.settings : {}
	const postSchema = z.unknown().transform((data, ctx) => {
		const configured =
			data !== null &&
			typeof data === "object" &&
			"post_type" in data &&
			typeof data.post_type === "string" &&
			Object.hasOwn(options.post_types ?? {}, data.post_type)
		// Unconfigured legacy content does not impose a newer plugin contract.
		if (!configured) {
			if (
				Object.keys(options.post_types ?? {}).length &&
				(data === null ||
					typeof data !== "object" ||
					!("post_type" in data) ||
					typeof data.post_type !== "string" ||
					!data.post_type.length)
			) {
				ctx.addIssue({ code: "custom", message: "A post_type is required to select configured rules" })
				return z.NEVER
			}
			return data
		}
		const result = PostEventData.and(z.object({ affected_terms: TermDependencies })).safeParse(data)
		if (!result.success) {
			ctx.addIssue({ code: "custom", message: "Complete affected_terms is required for configured post types" })
			return z.NEVER
		}
		return result.data
	})
	const termSchema = z.unknown().transform((data, ctx) => {
		const configured =
			data !== null &&
			typeof data === "object" &&
			"taxonomy" in data &&
			typeof data.taxonomy === "string" &&
			Object.hasOwn(options.taxonomies ?? {}, data.taxonomy)
		if (!configured) {
			if (
				Object.keys(options.taxonomies ?? {}).length &&
				(data === null || typeof data !== "object" || !("taxonomy" in data) || typeof data.taxonomy !== "string" || !data.taxonomy.length)
			) {
				ctx.addIssue({ code: "custom", message: "A taxonomy is required to select configured rules" })
				return z.NEVER
			}
			return data
		}
		const result = TermEventData.and(z.object({ affected_terms: TermDependencies })).safeParse(data)
		if (!result.success) {
			ctx.addIssue({ code: "custom", message: "Complete affected_terms is required for configured taxonomies" })
			return z.NEVER
		}
		return result.data
	})
	const events = [
		{ types: [...POST_EVENT_TYPES], data: postSchema },
		{ types: [...TERM_EVENT_TYPES], data: termSchema },
		...(purgeSettings ? SETTINGS_EVENT_TYPES : Object.keys(settings)).map((type) => ({
			types: [type],
			data: SETTINGS_INDEXED_EVENT_TYPES.includes(type as never) ? SettingsIndexedEventData : SettingsSimpleEventData,
		})),
	]
	const handler = createEventHandler(events, async (event, context) => {
		if (!event) return
		const selected: string[] = []
		const addResource = (tag: string) => {
			selected.push(...validateTags([tag]))
		}
		const addCollection = (tags: readonly string[]) => {
			selected.push(...validateTags(tags))
		}
		if (POST_EVENT_TYPES.includes(event.type as never)) {
			const data = event.data as RevalidationPostData | null
			const rule =
				data && typeof data.post_type === "string" && Object.hasOwn(options.post_types ?? {}, data.post_type)
					? options.post_types?.[data.post_type]
					: undefined
			if (!rule || !data) return
			addResource(rule.resourceTag(data.post_id))
			if (rule.collectionTags) addCollection(rule.collectionTags(data))
		} else if (TERM_EVENT_TYPES.includes(event.type as never)) {
			const data = event.data as RevalidationTermData | null
			const rule =
				data && typeof data.taxonomy === "string" && Object.hasOwn(options.taxonomies ?? {}, data.taxonomy)
					? options.taxonomies?.[data.taxonomy]
					: undefined
			if (!rule || !data) return
			for (const id of new Set([data.term_id, ...(data.affected_terms[data.taxonomy] ?? [])])) {
				addResource(rule.resourceTag(id))
				if (rule.collectionTags) addCollection(rule.collectionTags(id, data))
			}
		} else {
			if (!purgeSettings) {
				const setting = settings[event.type as SettingsEventType]
				if (!setting) return
				addCollection(setting(event as never))
			}
		}
		const purge = purgeSettings && SETTINGS_EVENT_TYPES.includes(event.type as SettingsEventType)
		if (!purge && !selected.length) return
		const active = getCacheContext()
		if (!options.origin) throw new KizloError("UNPROCESSABLE_CONTENT", { message: "Configure the revalidation origin." })
		const expected = new URL(options.origin).origin
		if (active.url.origin !== expected || !context.request || new URL(context.request.url).origin !== expected) {
			throw new KizloError("UNPROCESSABLE_CONTENT", {
				message: "Revalidation webhook must use the configured public origin and cache-owning Worker entrypoint.",
			})
		}
		try {
			if (purge) await purgeCache()
			else await revalidateTags(selected)
		} catch (error) {
			if (error !== null && typeof error === "object" && "status" in error && error.status === 429)
				throw new KizloError("TOO_MANY_REQUESTS", { cause: error })
			throw error
		}
	})
	return { ...handler, failureMode: "retry" as const }
}
