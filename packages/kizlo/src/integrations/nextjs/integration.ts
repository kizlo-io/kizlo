import { createServerIntegration } from "../../server"
import { createNextCookiesInterface, createNextHeadersInterface } from "./utils"

/** Resolve Next's native request services only when an integration uses them. */
export function nextjs() {
	return createServerIntegration({
		id: "nextjs",
		order: -100,
		adapters: { cookies: createNextCookiesInterface(), headers: createNextHeadersInterface() },
	})
}
