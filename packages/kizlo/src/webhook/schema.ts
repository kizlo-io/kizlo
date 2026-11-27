import z from "zod/v4"

export const TERM_EVENT_TYPES = ["term.created", "term.updated", "term.deleted"] as const
export const POST_EVENT_TYPES = ["post.created", "post.updated", "post.trashed", "post.deleted"] as const
export type PostEventType = (typeof POST_EVENT_TYPES)[number]

export const SETTINGS_SIMPLE_EVENT_TYPES = [
	"settings.site.updated",
	"settings.brand.updated",
	"settings.identity.updated",
	"settings.authors.updated",
	"settings.crawling.updated",
	"settings.headless.updated",
	"settings.integration.updated",
	"settings.woocommerce.updated",
] as const
export const SETTINGS_INDEXED_EVENT_TYPES = ["settings.post_type.updated", "settings.taxonomy.updated"] as const
export const SETTINGS_EVENT_TYPES = [...SETTINGS_SIMPLE_EVENT_TYPES, ...SETTINGS_INDEXED_EVENT_TYPES] as const
export type SettingsEventType = (typeof SETTINGS_EVENT_TYPES)[number]
export type TermEventType = (typeof TERM_EVENT_TYPES)[number]
export type KizloEvent = import("../wordpress/types").WP_RegisteredEvent
export type PostEvent = Extract<KizloEvent, { type: PostEventType }>
export type TermEvent = Extract<KizloEvent, { type: TermEventType }>
export type SettingsEvent = Extract<KizloEvent, { type: SettingsEventType }>
export type EventType = KizloEvent["type"]

export const AnyEvent = z.object({ type: z.string(), data: z.unknown() })
export type AnyEvent = z.infer<typeof AnyEvent>
