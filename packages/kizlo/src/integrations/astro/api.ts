import type { AstroRoute } from "./utils"

/** Adapt the server client's handler to an Astro endpoint context. */
export function toAstroHandler(handler: (request: Request) => Response | Promise<Response>): AstroRoute {
	return ({ request }) => handler(request)
}
