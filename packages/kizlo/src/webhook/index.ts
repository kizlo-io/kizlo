import { type Schema, type SchemaOutput, tryCatchSync, verifyWebhook } from "@kizlo/shared"
import { HeadersStorage } from "../adapters/headers"
import { consoleLog, createLogger } from "../adapters/logger"
import { requestCookies } from "../cookie"
import type { ServerContext } from "../shared/context"
import { KizloError } from "../shared/error"
import type { ServerIntegration } from "../shared/integration"
import type { WP_Event } from "../wordpress/types"
import { AnyEvent, type KizloEvent } from "./schema"
import { validateEvent } from "./utils"
import { eventDataValidator } from "./validate-schema"

export type AnyEventSchema<TData = unknown> = Schema<unknown, TData>

export type AnyEvents = {
	/** Event type strings this entry matches, e.g. `["review.created"]`. The handler's `event.type` is narrowed to this union. */
	types: string[]
	/** Standard Schema that validates and types each matched event's `data` payload. */
	data: AnyEventSchema
}[]

export type InferEventUnion<T extends AnyEvents> = {
	[K in keyof T]: { type: T[K]["types"][number]; data: SchemaOutput<T[K]["data"]> }
}[number]

export type EventHandlerFn<T extends AnyEvents> = (
	event: InferEventUnion<T> | KizloEvent | null,
	context: WebhookContext,
) => Promise<void> | void

export type WebhookContext = ServerContext & {
	readonly request: Request
	readonly responseHeaders: Headers
}

export interface WebhookOptions {
	secret: string
	context?: (request: Request, headers: Headers) => ServerContext
	integrations?: readonly ServerIntegration[]
	events?: readonly EventHandler[]
	eventIntrospection?: Record<string, WP_Event>
	logger?: Pick<Console, "error">
}

export interface EventHandler {
	/** Generated producer contract; handler-specific schemas may only narrow it. */
	contract?: WP_Event
	/** Required handlers fail acknowledgement so the sender can retry. Defaults to log-only. */
	failureMode?: "log" | "retry"
	events?: AnyEvents
	handler: EventHandlerFn<AnyEvents>
}

export function createEventHandler<const TType extends string, TData>(
	event: WP_Event<TType, TData>,
	handler: (event: { type: TType; data: TData }, context: WebhookContext) => Promise<void> | void,
): EventHandler
export function createEventHandler<const T extends AnyEvents = never>(handler: EventHandlerFn<T>): EventHandler
export function createEventHandler<const T extends AnyEvents = never>(events: T, handler: EventHandlerFn<T>): EventHandler
export function createEventHandler(
	eventsOrHandler: AnyEvents | WP_Event | EventHandlerFn<AnyEvents>,
	maybeHandler?: (...args: never[]) => void | Promise<void>,
): EventHandler {
	if (typeof eventsOrHandler === "object" && !Array.isArray(eventsOrHandler)) {
		if (!maybeHandler) throw new Error("Event handler not defined.")
		return {
			contract: eventsOrHandler,
			events: [{ types: [eventsOrHandler.type], data: eventValidator(eventsOrHandler) }],
			handler: maybeHandler as EventHandlerFn<AnyEvents>,
		}
	}
	const events = Array.isArray(eventsOrHandler) ? eventsOrHandler : []
	const handler = Array.isArray(eventsOrHandler) ? maybeHandler : eventsOrHandler
	if (!handler) throw new Error("Event handler not defined.")
	return { events, handler } as EventHandler
}

export function eventValidator(event: WP_Event | undefined) {
	if (!event?.type || !event.data) throw new TypeError("Generated event contract is missing. Run kizlo generate.")
	return eventDataValidator(event.data)
}

/** A signed webhook receiver independent of the client and application procedure framework. */
export function createWebhookHandler(options: WebhookOptions): (request: Request) => Promise<Response> {
	if (!options.secret) throw new TypeError("A webhook signing secret is required")
	const ids = new Set<string>()
	const handlers = [...(options.integrations ?? [])]
		.sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
		.flatMap((integration) => {
			if (integration.target !== "server") throw new TypeError("Webhook handlers require server integrations")
			if (ids.has(integration.id)) throw new TypeError(`Duplicate integration "${integration.id}"`)
			ids.add(integration.id)
			return integration.events ?? []
		})
	handlers.push(...(options.events ?? []))
	if (handlers.some((handler) => !handler.events?.length) && !options.eventIntrospection) {
		throw new TypeError("Pass generated eventIntrospection to receive registered WordPress events")
	}
	const contracts = { ...options.eventIntrospection }
	for (const handler of handlers)
		if (handler.contract) {
			const previous = contracts[handler.contract.type]
			if (previous && JSON.stringify(previous.data) !== JSON.stringify(handler.contract.data))
				throw new TypeError(`Conflicting generated event contract: ${handler.contract.type}`)
			contracts[handler.contract.type] = handler.contract
		}
	const generatedEvents = Object.values(contracts).map((event) => ({ types: [event.type], data: eventValidator(event) }))
	return async (request) => {
		if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } })
		const headers = new Headers()
		headers.set("Cache-Control", "private, no-store")
		const base = options.context?.(request, headers)
		const logger = options.logger ?? base?.logger ?? console
		const missingClient = (): never => {
			throw new TypeError("Mount server.handler to access WordPress services in a webhook")
		}
		const context: WebhookContext = Object.freeze({
			get url() {
				return base ? base.url : missingClient()
			},
			get wordpress() {
				return base ? base.wordpress : missingClient()
			},
			introspection: base?.introspection ?? {},
			cookies: base?.cookies ?? requestCookies(request, headers),
			logger:
				base?.logger ??
				createLogger(
					options.logger
						? (payload) => {
								if (payload.level === "error") options.logger?.error(payload.message, payload.error)
							}
						: consoleLog(),
				),
			runtime: "server" as const,
			headers: base?.headers ?? new HeadersStorage({ getAll: () => request.headers }),
			getConnInfo: base ? () => base.getConnInfo() : async () => null,
			request,
			responseHeaders: headers,
		})
		let payload: string
		try {
			const reader = request.body?.getReader()
			const chunks: Uint8Array[] = []
			let size = 0
			if (reader) {
				try {
					for (;;) {
						const { done, value } = await reader.read()
						if (done) break
						size += value.byteLength
						if (size > 1024 * 1024) {
							await reader.cancel()
							return new Response(null, { status: 413, headers })
						}
						chunks.push(value)
					}
				} finally {
					reader.releaseLock()
				}
			}
			const body = new Uint8Array(size)
			let offset = 0
			for (const chunk of chunks) {
				body.set(chunk, offset)
				offset += chunk.length
			}
			payload = new TextDecoder().decode(body)
		} catch {
			return new Response(null, { status: 400, headers })
		}
		const [signatureError] = tryCatchSync(() =>
			verifyWebhook({ secret: options.secret, payload, headers: Object.fromEntries(request.headers) }),
		)
		if (signatureError) return new Response(null, { status: 403, headers })
		const [jsonError, decoded] = tryCatchSync(() => JSON.parse(payload))
		if (jsonError) return new Response(null, { status: 400, headers })
		const event = AnyEvent.safeParse(decoded)
		if (!event.success) return new Response(null, { status: 400, headers })
		const producer = generatedEvents.find((entry) => entry.types.includes(event.data.type))
		if (producer) {
			const result = await producer.data["~standard"].validate(event.data.data)
			if (result.issues) return new Response(null, { status: 422, headers })
		}
		const results = await Promise.allSettled(
			handlers.map(async ({ events, handler, failureMode }) => {
				const validated = await validateEvent(events?.length ? events : generatedEvents, event.data, failureMode)
				if (validated) await handler(validated as never, context)
			}),
		)
		for (const result of results) if (result.status === "rejected") logger.error("Webhook handler failed", result.reason)
		const required = results.find((result, index) => result.status === "rejected" && handlers[index]?.failureMode === "retry")
		if (required?.status === "rejected") {
			const status = required.reason instanceof KizloError && [422, 429].includes(required.reason.status) ? required.reason.status : 503
			if (status === 429) headers.set("Retry-After", "60")
			return new Response(null, { status, headers })
		}
		return new Response(null, { status: 204, headers })
	}
}
