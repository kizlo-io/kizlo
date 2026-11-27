import type { ConnInfo } from "../adapters/geo"
import { HeadersStorage } from "../adapters/headers"
import { consoleLog, createLogger, type Logger } from "../adapters/logger"
import type { BrowserAdapters, ServerAdapters } from "../adapters/types"
import type { ActiveKizloClient } from "../client"
import { CookiesStorage } from "../cookie"
import type { ActiveWordPressClient } from "../wordpress/types"

export interface SharedContext<TWordPress> {
	readonly url: string
	readonly introspection: object
	readonly wordpress: TWordPress
	readonly cookies: CookiesStorage
	readonly logger: Logger
}

export type BrowserContext<TWordPress = ActiveKizloClient> = SharedContext<TWordPress> & { readonly runtime: "browser" }
export type ServerContext<TWordPress = ActiveWordPressClient> = SharedContext<TWordPress> & {
	readonly runtime: "server"
	readonly headers: HeadersStorage
	getConnInfo(): Promise<ConnInfo | null>
}

export type IntegrationContext<TTarget extends "browser" | "server" = "browser" | "server"> = TTarget extends "browser"
	? BrowserContext
	: ServerContext

export interface ContextOptions {
	url: string
	runtime: "browser" | "server"
	introspection: object
	wordpress: object
	adapters?: ServerAdapters
}

/** Setup closures stay usable across requests; only stable services are captured. */
export function createIntegrationContext(options: ContextOptions): {
	context: IntegrationContext
	snapshot: () => IntegrationContext
	forRequest: (request: Request, cookies?: CookiesStorage) => ServerContext
} {
	const { url, runtime, introspection, wordpress, adapters = {} } = options
	const shared = Object.freeze({
		url,
		introspection,
		wordpress,
		cookies: new CookiesStorage(adapters.cookies),
		logger: createLogger(adapters.logger ?? consoleLog()),
	})
	const browser = Object.freeze({ ...shared, runtime: "browser" as const }) as BrowserContext
	const server = Object.freeze({
		...shared,
		headers: new HeadersStorage(adapters.headers ?? { getAll: () => adapters.requestContext?.get()?.request.headers ?? new Headers() }),
		runtime: "server" as const,
		getConnInfo: async () => (await adapters.geo?.getConnInfo(adapters.requestContext?.get()?.request ?? null)) ?? null,
	}) as ServerContext
	const requestCookies = new WeakMap<Request, CookiesStorage>()
	const cookiesFor = (request: Request) => {
		let cookies = requestCookies.get(request)
		if (!cookies) {
			cookies = new CookiesStorage(
				adapters.cookies
					? {
							...adapters.cookies,
							isSecure: adapters.cookies.isSecure ?? (() => new URL(request.url).protocol === "https:"),
						}
					: undefined,
			)
			requestCookies.set(request, cookies)
		}
		return cookies
	}

	const forRequest = (request: Request, cookies = cookiesFor(request)) =>
		Object.freeze({
			...shared,
			cookies,
			headers: new HeadersStorage(adapters.headers ?? { getAll: () => request.headers }),
			runtime: "server" as const,
			getConnInfo: async () => (await adapters.geo?.getConnInfo(request)) ?? null,
		}) as ServerContext
	const snapshot = (): IntegrationContext => {
		if (runtime === "browser") return browser
		const scope = adapters.requestContext?.get()
		return scope ? forRequest(scope.request) : server
	}

	const context =
		runtime === "browser"
			? browser
			: new Proxy({} as ServerContext, {
					get: (_target, key) => Reflect.get(snapshot(), key),
					has: (_target, key) => key in snapshot(),
					ownKeys: () => Reflect.ownKeys(snapshot()),
					getOwnPropertyDescriptor: (_target, key) => {
						const descriptor = Object.getOwnPropertyDescriptor(snapshot(), key)
						return descriptor ? { ...descriptor, configurable: true } : undefined
					},
					set: () => false,
				})
	return { context, snapshot, forRequest }
}

export type IntegrationAdapters<TTarget extends "browser" | "server"> = TTarget extends "browser" ? BrowserAdapters : ServerAdapters
