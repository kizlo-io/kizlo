import { browserCookies } from "./adapters/cookies.browser"
import { type BrowserAdapters, mergeAdapters } from "./adapters/types"
import { createIntegrationContext } from "./shared/context"
import { type BrowserIntegration, extendClient, type IntegrationHooks, setupIntegrations } from "./shared/integration"
import { createWordPressClient } from "./wordpress/endpoint"
import { WordPressTransport } from "./wordpress/transport"
import type { WP_Introspection } from "./wordpress/types"

export type {
	BrowserContext,
	BrowserIntegration,
	IntegrationClient,
	IntegrationContext,
	IntegrationHooks,
	IntegrationRequestContext,
	SharedContext,
} from "./shared/integration"
export { wpEndpoint } from "./wordpress/endpoint"
export type { WP_Client, WP_Endpoint, WP_Failure, WP_Success, WP_TransportFailure } from "./wordpress/types"

export interface BrowserClientOptions<
	TIntrospection extends object,
	TIntegrations extends readonly BrowserIntegration[] = readonly BrowserIntegration[],
> {
	browserIntrospection: WP_Introspection<TIntrospection, "browser">
	url: string
	integrations?: TIntegrations
	adapters?: BrowserAdapters
}

/** Bind generated WordPress APIs and integration behavior without an application API server. */
export function createBrowserClient<const TIntrospection extends object, const TIntegrations extends readonly BrowserIntegration[] = []>(
	options: BrowserClientOptions<TIntrospection, TIntegrations>,
) {
	if (typeof window === "undefined")
		throw new TypeError("Use createServerClient for server rendering; createBrowserClient runs in the browser")
	const object = options.browserIntrospection
	if (!object || Object.keys(object).length === 0) {
		throw new TypeError("Generated introspection is required. Run kizlo generate and pass the browser introspection.")
	}

	const mounted = [...(options.integrations ?? [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
	const adapters = mergeAdapters({ cookies: browserCookies() }, ...mounted.map((integration) => integration.adapters), options.adapters)
	const hooks: IntegrationHooks[] = []
	const transport = new WordPressTransport({ url: options.url, integrations: hooks, getContext: () => contexts.snapshot() })
	const wordpress = createWordPressClient(transport, object)
	const contexts = createIntegrationContext({ url: options.url, runtime: "browser", introspection: object, wordpress, adapters })
	const integrations = setupIntegrations(mounted, contexts.context)
	hooks.push(...integrations.hooks)
	return extendClient<typeof wordpress, TIntegrations>(wordpress, integrations.clients)
}

export function createBrowserIntegration<const TId extends string, TClient extends object = Record<never, never>>(
	integration: Omit<BrowserIntegration<TId, TClient>, "target">,
): BrowserIntegration<TId, TClient> {
	return { ...integration, target: "browser" }
}

export { createCookiesAdapter } from "./adapters/cookies"
export type { BrowserAdapters } from "./adapters/types"
export type { CookiesAdapter } from "./shared/types"
