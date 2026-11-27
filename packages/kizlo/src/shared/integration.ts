import {
	INTEGRATION_VERSIONS_HEADER,
	type IntegrationPluginRequirement,
	integrationUpdateMessage,
	type Promisify,
	parseIntegrationVersions,
	satisfiesVersion,
	type UnionToIntersection,
} from "@kizlo/shared"
import type { EventHandler } from "../webhook"
import type { WP_RouteAccess } from "../wordpress/types"

export type { BrowserContext, IntegrationContext, ServerContext, SharedContext } from "./context"

import type { IntegrationAdapters, IntegrationContext } from "./context"

export type IntegrationRequestContext<TTarget extends "browser" | "server" = "browser" | "server"> = IntegrationContext<TTarget> & {
	readonly access: WP_RouteAccess
}

/** Return a replacement to transform the fetch value, or nothing to observe it. Context identifies one HTTP request across both hooks. */
export interface IntegrationHooks<TTarget extends "browser" | "server" = "browser" | "server"> {
	// biome-ignore lint/suspicious/noConfusingVoidType: Explicitly typed void observers must remain assignable.
	onRequest?(request: Request, context: IntegrationRequestContext<TTarget>): Promisify<Request | void>
	// biome-ignore lint/suspicious/noConfusingVoidType: Explicitly typed void observers must remain assignable.
	onResponse?(response: Response, request: Request, context: IntegrationRequestContext<TTarget>): Promisify<Response | void>
}

/** Compose client behavior without adding an application API server. Setup state belongs to one client. */
export interface Integration<
	TId extends string = string,
	TClient extends object = object,
	TTarget extends "browser" | "server" = "browser" | "server",
> {
	id: TId
	target: TTarget
	order?: number
	adapters?: IntegrationAdapters<TTarget>
	/** Signed webhook handlers contributed to the server receiver. */
	events?: TTarget extends "server" ? readonly EventHandler[] : never
	requires?: {
		endpoints?: readonly string[]
		plugins?: readonly IntegrationPluginRequirement[]
	}
	setup?(context: IntegrationContext<TTarget>): IntegrationHooks<TTarget> & { client?: TClient }
}

export type BrowserIntegration<TId extends string = string, TClient extends object = object> = Integration<TId, TClient, "browser">
export type ServerIntegration<TId extends string = string, TClient extends object = object> = Integration<TId, TClient, "server">

export type IntegrationClient<TIntegrations extends readonly Integration[]> = [TIntegrations[number]] extends [never]
	? object
	: UnionToIntersection<
			TIntegrations[number] extends infer T
				? T extends Integration<infer TId, infer TClient>
					? keyof TClient extends never
						? object
						: Record<TId, TClient>
					: never
				: never
		>

export function setupIntegrations(
	integrations: readonly Integration[],
	context: IntegrationContext,
): { hooks: IntegrationHooks[]; clients: Record<string, object> } {
	for (const integration of integrations) {
		if (integration.target !== context.runtime)
			throw new TypeError(`The "${integration.id}" integration targets ${integration.target}, not ${context.runtime}`)
		if (context.runtime === "browser" && integration.events !== undefined)
			throw new TypeError("Webhook events require a server integration")
	}
	const ids = new Set<string>()
	const clients: Record<string, object> = Object.create(null)
	const mounted = [...integrations]
		.sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
		.map((integration) => {
			if (ids.has(integration.id)) throw new TypeError(`Duplicate integration "${integration.id}"`)
			ids.add(integration.id)
			for (const path of integration.requires?.endpoints ?? []) {
				let node: unknown = context.introspection
				for (const key of path.split(".")) node = node && typeof node === "object" ? Reflect.get(node, key) : undefined
				if (!node)
					throw new TypeError(
						`The "${integration.id}" integration requires "${path}". Install its WordPress plugin and run kizlo generate.`,
					)
			}
			const { client, ...hooks } = integration.setup?.(context) ?? {}
			if (client) {
				const namespace = Reflect.get(context.introspection, integration.id)
				for (const key of Object.keys(client))
					if (namespace && typeof namespace === "object" && key in namespace)
						throw new TypeError(`Integration "${integration.id}" cannot replace generated endpoint "${key}"`)
				clients[integration.id] = client
			}
			return integration.requires?.plugins?.length ? withPluginRequirements(integration, hooks) : hooks
		})
	return { hooks: mounted, clients }
}

/** Add each integration's helpers under its ID while preserving the generated API tree. */
export function extendClient<TClient extends object, TIntegrations extends readonly Integration[]>(
	client: TClient,
	clients: Record<string, object>,
): TClient & IntegrationClient<TIntegrations> {
	const cache = new Map<PropertyKey, object>()
	return new Proxy(client, {
		get(target, key, receiver) {
			if (typeof key !== "string" || !Object.hasOwn(clients, key)) return Reflect.get(target, key, receiver)
			if (!cache.has(key)) {
				const helpers = clients[key]
				if (!helpers) return Reflect.get(target, key, receiver)
				const namespace: object = Object(Reflect.get(target, key, receiver))
				cache.set(
					key,
					new Proxy(helpers, {
						get(own, name, ownReceiver) {
							return Object.hasOwn(own, name) ? Reflect.get(own, name, ownReceiver) : Reflect.get(namespace, name)
						},
						has(own, name) {
							return name in own || name in namespace
						},
					}),
				)
			}
			return cache.get(key)
		},
		has(target, key) {
			return Object.hasOwn(clients, key) || key in target
		},
	}) as TClient & IntegrationClient<TIntegrations>
}

function withPluginRequirements(integration: Integration, hooks: IntegrationHooks): IntegrationHooks {
	return {
		...hooks,
		async onResponse(response, request, context) {
			const versions = parseIntegrationVersions(response.headers.get(INTEGRATION_VERSIONS_HEADER))
			for (const requirement of integration.requires?.plugins ?? []) {
				const installed = versions[requirement.name]
				if (!satisfiesVersion(installed, requirement.version)) throw new Error(integrationUpdateMessage(requirement, installed))
			}
			return hooks.onResponse?.(response, request, context)
		},
	}
}
