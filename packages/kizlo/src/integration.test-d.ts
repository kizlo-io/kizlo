import { expectTypeOf, test } from "vitest"
import { z } from "zod"
import { createBrowserClient, createBrowserIntegration, wpEndpoint } from "./browser"
import { createEventHandler, createServerClient, createServerIntegration, createWebhookHandler } from "./server"
import type { WP_Result } from "./wordpress/types"

const introspection = {
	posts: {
		list: wpEndpoint<{ query?: { page?: number } }, WP_Result<{ id: number }[], "denied">>({
			access: "public",
			namespace: "wp/v2",
			path: "/posts",
			method: "GET",
			pathParameters: [],
			responseContentTypes: {},
		}),
	},
}
const feature = createBrowserIntegration({ id: "posts", setup: () => ({ client: { label: (id: number) => `Post ${id}` } }) })
const client = createBrowserClient({ browserIntrospection: introspection, url: "https://wp.example", integrations: [feature] })
const server = createServerClient({
	serverIntrospection: introspection,
	credentials: { url: "https://wp.example", username: "a", password: "b" },
	integrations: [createServerIntegration({ id: "posts", setup: () => ({ client: { label: (id: number) => `Post ${id}` } }) })],
})

test("integration helpers compose with exact generated methods in both client types", async () => {
	expectTypeOf(client.posts.label(3)).toEqualTypeOf<string>()
	expectTypeOf(server.posts.label(3)).toEqualTypeOf<string>()
	expectTypeOf(await client.posts.list.call()).toEqualTypeOf<{ id: number }[]>()
	expectTypeOf(await server.posts.list()).toEqualTypeOf<WP_Result<{ id: number }[], "denied">>()
	// @ts-expect-error integration helper inputs remain exact
	client.posts.label("3")
	// @ts-expect-error generated inputs remain exact after mounting integration helpers
	server.posts.list({ query: { page: "3" } })
	// @ts-expect-error missing helpers never fall back to any
	client.posts.unknown()
})

test("integration callbacks use native fetch values and accept void observers", () => {
	createBrowserIntegration({
		id: "native",
		setup: () => ({
			async onRequest(request, context) {
				expectTypeOf(context.access).toEqualTypeOf<"public" | "authenticated" | "custom" | "admin">()
				// @ts-expect-error access policy belongs to the generated endpoint
				context.access = "admin"
				expectTypeOf(request).toEqualTypeOf<Request>()
				// @ts-expect-error native request policies are readonly; return a replacement
				request.cache = "no-store"
				return new Request(request, { cache: "no-store" })
			},
			async onResponse(response, request) {
				expectTypeOf(response).toEqualTypeOf<Response>()
				expectTypeOf(request).toEqualTypeOf<Request>()
				return new Response(response.body, { headers: response.headers })
			},
		}),
	})
	createBrowserIntegration({
		id: "observe",
		setup: () => ({
			onRequest(_request): void {},
			async onResponse(_response): Promise<void> {},
		}),
	})
})

test("integrations ship typed event handlers and may omit client setup", () => {
	const events = createServerIntegration({
		id: "reviews",
		events: [
			createEventHandler([{ types: ["review.created"], data: z.object({ review_id: z.number(), rating: z.number() }) }], (event) => {
				if (event?.type !== "review.created") return
				expectTypeOf(event.data.review_id).toEqualTypeOf<number>()
				// @ts-expect-error custom event data remains schema typed
				event.data.invented
			}),
		],
	})
	const integrations = [events] as const
	createServerClient({
		serverIntrospection: introspection,
		credentials: { url: "https://wp.example", username: "a", password: "b" },
		siteSecret: "test-secret",
		integrations,
	})
	createWebhookHandler({ secret: "test-secret", integrations })
})

test("only the server client exports a stable Request/Response handler", () => {
	expectTypeOf(server.handler).toEqualTypeOf<(request: Request) => Promise<Response>>()
	// @ts-expect-error webhook receiver is a server-only export
	client.handler
})

test("integration targets and introspection options cannot be mixed", () => {
	const browser = createBrowserIntegration({ id: "browser" })
	const server = createServerIntegration({ id: "server" })
	const url = "https://wp.example"
	// @ts-expect-error server integrations cannot run in browser clients
	createBrowserClient({ browserIntrospection: introspection, url, integrations: [server] })
	// @ts-expect-error browser integrations cannot run in server clients, regardless of credentials
	createServerClient({ serverIntrospection: introspection, url, integrations: [browser] })
	// @ts-expect-error webhook events belong to server integrations
	createBrowserIntegration({ id: "events", events: [] })
	createServerClient({ serverIntrospection: introspection, url })
	// @ts-expect-error choose the URL in credentials or url, not both
	createServerClient({ serverIntrospection: introspection, url, credentials: { url, username: "a", password: "b" } })
	createServerClient({ serverIntrospection: introspection, url, integrations: [server] })
})

test("server services preserve typed helper inputs without invocation modes", () => {
	const integration = createServerIntegration({
		id: "context",
		setup(context) {
			expectTypeOf(context.runtime).toEqualTypeOf<"server">()
			expectTypeOf(context.headers.get("authorization")).toEqualTypeOf<Promise<string | null>>()
			context.getConnInfo()
			// @ts-expect-error invocation modes are not exposed
			context.invokedBy
			// @ts-expect-error raw requests are not exposed
			context.getRequest()
			return {
				client: {
					async remember(input: { key: string; value: string; maxAge?: number }) {
						await context.cookies.set({ name: input.key, value: input.value, options: { maxAge: input.maxAge } })
						return { saved: true as const }
					},
				},
				onRequest(_request, context) {
					context.headers.getAll()
				},
			}
		},
	})
	const client = createServerClient({ serverIntrospection: introspection, url: "https://wp.example", integrations: [integration] })
	expectTypeOf(client.context.remember({ key: "theme", value: "dark" })).toEqualTypeOf<Promise<{ saved: true }>>()
	// @ts-expect-error helper input fields are required
	client.context.remember({ key: "theme" })
	// @ts-expect-error helper input values remain exact
	client.context.remember({ key: 123, value: "dark" })
	// @ts-expect-error no implicit string conversion for numeric options
	client.context.remember({ key: "theme", value: "dark", maxAge: "1h" })
	createBrowserIntegration({
		id: "browser-context",
		setup(context) {
			// @ts-expect-error server request methods never appear in browser setup
			context.getRequest()
			// @ts-expect-error connection services are server only
			context.getConnInfo()
			return {
				onRequest(_request, context) {
					// @ts-expect-error browser fetch hooks cannot access server requests
					context.getRequest()
				},
			}
		},
	})
})
