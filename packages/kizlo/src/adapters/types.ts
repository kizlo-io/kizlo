import type { CookiesAdapter } from "../shared/types"
import type { GeoAdapter } from "./geo"
import type { HeadersAdapter } from "./headers"
import type { LoggerAdapter } from "./logger"
import type { RequestContextAdapter } from "./request-context"

export interface BrowserAdapters {
	cookies?: CookiesAdapter
	logger?: LoggerAdapter
}

export interface ServerAdapters extends BrowserAdapters {
	headers?: HeadersAdapter
	geo?: GeoAdapter
	requestContext?: RequestContextAdapter
}

/** Later concrete contributions override defaults without erasing them with undefined. */
export function mergeAdapters(...contributions: (ServerAdapters | undefined)[]): ServerAdapters {
	const adapters: ServerAdapters = {}
	for (const contribution of contributions) {
		if (!contribution) continue
		if (contribution.cookies !== undefined) adapters.cookies = contribution.cookies
		if (contribution.logger !== undefined) adapters.logger = contribution.logger
		if (contribution.geo !== undefined) adapters.geo = contribution.geo
		if (contribution.headers !== undefined) adapters.headers = contribution.headers
		if (contribution.requestContext !== undefined) adapters.requestContext = contribution.requestContext
	}
	return adapters
}
