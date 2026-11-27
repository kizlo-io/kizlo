import type { GetToken } from "./auth"
import { sessionHeaders } from "./auth"

export function sessionHooks(getToken: GetToken) {
	return {
		async onRequest(request: Request, context: { access: string }) {
			if (context.access === "admin") return
			const headers = new Headers(request.headers)
			headers.delete("Authorization")
			const authorization = (await sessionHeaders(getToken)).get("Authorization")
			if (authorization) headers.set("Authorization", authorization)
			return new Request(request, { headers })
		},
	}
}
