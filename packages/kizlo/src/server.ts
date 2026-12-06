import type { ServerAdapters } from "./adapters/types"
import { mergeAdapters } from "./adapters/types"
import { requestCookies } from "./cookie"
import { createIntegrationContext } from "./shared/context"
import { extendClient, type IntegrationHooks, type ServerIntegration, setupIntegrations } from "./shared/integration"
import { createWebhookHandler } from "./webhook"
import { createWordPressClient } from "./wordpress/endpoint"
import { WordPressTransport } from "./wordpress/transport"
import type { WordPressCredentials, WP_Event, WP_Introspection } from "./wordpress/types"

export type {
	BrowserContext,
	IntegrationClient,
	IntegrationContext,
	IntegrationHooks,
	IntegrationRequestContext,
	ServerContext,
	ServerIntegration,
	SharedContext,
} from "./shared/integration"

export type ServerClientOptions<
	TIntrospection extends object,
	TIntegrations extends readonly ServerIntegration[] = readonly ServerIntegration[],
> = {
	serverIntrospection: WP_Introspection<TIntrospection, "server">
	/** Shared WordPress signing secret; required when exposing the webhook handler. */
	siteSecret?: string
	eventIntrospection?: Record<string, WP_Event>
	integrations?: TIntegrations
	adapters?: ServerAdapters
} & (
	| {
			credentials: WordPressCredentials
			url?: never
	  }
	| { url: string; credentials?: never }
)

/** Run visitor requests or service operations from a trusted server runtime. */
export function createServerClient<const TIntrospection extends object, const TIntegrations extends readonly ServerIntegration[] = []>(
	options: ServerClientOptions<TIntrospection, TIntegrations>,
) {
	if (typeof window !== "undefined") throw new TypeError("createServerClient must only be used on the server")
	if ("browserIntrospection" in options || (options.credentials !== undefined && options.url !== undefined))
		throw new TypeError("Use serverIntrospection with credentials or a WordPress URL")
	const object = options.serverIntrospection
	const url = options.credentials?.url ?? options.url
	if (!url) throw new TypeError("A WordPress URL is required")
	if (!object || Object.keys(object).length === 0) throw new TypeError("Generated introspection is required. Run kizlo generate.")
	if (Object.hasOwn(object, "handler")) throw new TypeError('"handler" is reserved for the server webhook handler')
	if (!options.siteSecret && options.integrations?.some((integration) => integration.events?.length)) {
		throw new TypeError("Configure siteSecret to receive integration webhook events")
	}

	const mounted = [...(options.integrations ?? [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
	const adapters = mergeAdapters(...mounted.map((integration) => integration.adapters), options.adapters)
	const hooks: IntegrationHooks[] = []
	const transport = new WordPressTransport({
		url,
		credentials: options.credentials,
		integrations: hooks,
		getContext: () => contexts.snapshot(),
		...(adapters.geo
			? {
					getClientIp: async () => {
						const context = contexts.snapshot()
						return context.runtime === "server" ? ((await context.getConnInfo())?.ip ?? null) : null
					},
				}
			: {}),
	})
	const wordpress = createWordPressClient(transport, { ...object })
	const contexts = createIntegrationContext({ url, runtime: "server", introspection: object, wordpress, adapters })
	const integrations = setupIntegrations(mounted, contexts.context)
	hooks.push(...integrations.hooks)
	const client = extendClient<typeof wordpress, TIntegrations>(wordpress, integrations.clients)

	if (Object.hasOwn(integrations.clients, "handler")) throw new TypeError('"handler" is reserved for the server webhook handler')
	const receive = options.siteSecret
		? createWebhookHandler({
				secret: options.siteSecret,
				context: (request, headers) => contexts.forRequest(request, adapters.cookies ? undefined : requestCookies(request, headers)),
				eventIntrospection: options.eventIntrospection,
				integrations: options.integrations,
			})
		: async (_request: Request): Promise<Response> => {
				throw new TypeError("Configure siteSecret before using server.handler")
			}
	const handler = (request: Request) =>
		adapters.requestContext?.run ? adapters.requestContext.run(request, undefined, () => receive(request)) : receive(request)
	Object.defineProperty(client, "handler", { value: handler, enumerable: true })
	return client as typeof client & { readonly handler: (request: Request) => Promise<Response> }
}

export function createServerIntegration<const TId extends string, TClient extends object = Record<never, never>>(
	integration: Omit<ServerIntegration<TId, TClient>, "target">,
): ServerIntegration<TId, TClient> {
	return { ...integration, target: "server" }
}

export { createCookiesAdapter } from "./adapters/cookies"
export * from "./adapters/geo"
export * from "./adapters/geo.cloudflare"
export * from "./adapters/geo.vercel"
export * from "./adapters/headers"
export * from "./adapters/logger"
export type { RequestContextAdapter } from "./adapters/request-context"
export type { BrowserAdapters, ServerAdapters } from "./adapters/types"
export { CookiesStorage } from "./cookie"
export * from "./email/service"
export * from "./settings/service"
export * from "./webhook/index"
export * from "./webhook/schema"
export { WordPressTransport } from "./wordpress/transport"
