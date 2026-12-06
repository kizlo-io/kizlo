import { afterEach, describe, expect, test, vi } from "vitest"
import { createWordPressClient, wpEndpoint } from "./endpoint"
import { WordPressTransport } from "./transport"
import type { WP_EndpointDefinition, WP_Result } from "./types"

type FetchFn = (input: Request, init?: RequestInit) => Promise<Response>

const credentials = { url: "https://wp.example", username: "admin", password: "secret" }

/** Runs one definition the way a generated client does: an endpoint bound to a transport. */
function call<TData = unknown, TError extends string = never>(
	definition: WP_EndpointDefinition,
	input: Record<string, unknown>,
): Promise<WP_Result<TData, TError>> {
	const transport = new WordPressTransport({ credentials })
	const endpoint = wpEndpoint<Record<string, unknown>, WP_Result<TData, TError>>(definition)
	return createWordPressClient(transport, { run: endpoint }).run(input)
}

function definition(overrides: Partial<WP_EndpointDefinition> = {}): WP_EndpointDefinition {
	return {
		access: "admin",
		namespace: "kizlo/v1",
		path: "/books",
		method: "GET",
		pathParameters: [],
		responseContentTypes: { "200": "application/json" },
		...overrides,
	}
}

afterEach(() => {
	vi.restoreAllMocks()
	vi.unstubAllGlobals()
})

describe("generated endpoints", () => {
	test("substitutes encoded path input and sends the remainder as GET query", async () => {
		const fetch = vi.fn<FetchFn>(async () => Response.json({ id: 1 }))
		vi.stubGlobal("fetch", fetch)
		const result = await call<{ id: number }>(definition({ path: "/books/{identifier}", pathParameters: ["identifier"] }), {
			params: { identifier: "dune messiah" },
			query: { page: 2 },
		})

		expect(result.data).toEqual({ id: 1 })
		const init = fetch.mock.calls[0]?.[0]
		const url = init?.url
		const headers = init?.headers
		expect(url).toBe("https://wp.example/wp-json/kizlo/v1/books/dune%20messiah?page=2")
		expect(init?.method).toBe("GET")
		expect(new Headers(headers).get("authorization")).toMatch(/^Basic /)
	})

	/**
	 * The transport used to append `context=edit` to every request, from back when it only spoke to
	 * `wp/v2` and `kizlo/v1`. It now carries whatever the described route declares and nothing else:
	 * the routes Kizlo serves pin the context server side, and the routes it only describes are
	 * described in the context WordPress falls back to. A Store API cart call is where the old rule
	 * was most obviously wrong, and it is the case with no query string to hide behind.
	 */
	test("sends only the query the caller gave it, on any namespace", async () => {
		const fetch = vi.fn<FetchFn>(async () => Response.json({ items: [] }))
		vi.stubGlobal("fetch", fetch)

		await call(definition({ namespace: "wc/store/v1", path: "/cart" }), {})

		expect(fetch.mock.calls[0]?.[0]?.url).toBe("https://wp.example/wp-json/wc/store/v1/cart")
	})

	/** The escape hatch an integration reaches for, so a context it asks for by hand still arrives. */
	test("carries a context the caller asked for", async () => {
		const fetch = vi.fn<FetchFn>(async () => Response.json({ id: 1 }))
		vi.stubGlobal("fetch", fetch)

		await call(definition(), { query: { context: "edit" } })

		expect(fetch.mock.calls[0]?.[0]?.url).toBe("https://wp.example/wp-json/kizlo/v1/books?context=edit")
	})

	test("keeps the path parameter out of the JSON request body", async () => {
		const fetch = vi.fn<FetchFn>(async () => Response.json({ ok: true }, { status: 201 }))
		vi.stubGlobal("fetch", fetch)
		await call(
			definition({
				path: "/books/{id}",
				method: "POST",
				pathParameters: ["id"],
				requestContentType: "application/json",
				responseContentTypes: { "201": "application/json" },
			}),
			{ params: { id: 7 }, body: { title: "Dune" } },
		)

		const init = fetch.mock.calls[0]?.[0]
		const url = init?.url
		const headers = init?.headers
		expect(url).toBe("https://wp.example/wp-json/kizlo/v1/books/7")
		expect(await init?.clone().text()).toBe('{"title":"Dune"}')
		expect(new Headers(headers).get("Content-Type")).toBe("application/json")
	})

	test("serializes multipart and URL-encoded request bodies", async () => {
		const fetch = vi.fn<FetchFn>(async () => Response.json({ ok: true }))
		vi.stubGlobal("fetch", fetch)
		await call(definition({ method: "POST", requestContentType: "multipart/form-data" }), {
			body: { title: "Dune", cover: new Blob(["cover"]), tags: ["sci-fi", "classic"] },
		})
		const multipart = await fetch.mock.calls[0]?.[0]?.clone().formData()
		const multipartHeaders = fetch.mock.calls[0]?.[0]?.headers
		expect(multipart).toBeInstanceOf(FormData)
		expect([...(multipart as FormData).keys()]).toEqual(["title", "cover", "tags[0]", "tags[1]"])
		expect(new Headers(multipartHeaders).get("Content-Type")).toMatch(/^multipart\/form-data; boundary=/)

		await call(definition({ method: "PATCH", requestContentType: "application/x-www-form-urlencoded" }), {
			body: { title: "Dune", tags: ["sci-fi", "classic"] },
		})
		expect(await fetch.mock.calls[1]?.[0]?.clone().text()).toBe("title=Dune&tags=sci-fi%2Cclassic")
		const urlEncodedHeaders = fetch.mock.calls[1]?.[0]?.headers
		expect(new Headers(urlEncodedHeaders).get("Content-Type")).toBe("application/x-www-form-urlencoded")
	})

	test("parses declared JSON, text, binary, empty, and WordPress error responses", async () => {
		const fetch = vi
			.fn<FetchFn>()
			.mockResolvedValueOnce(Response.json({ id: 1 }))
			.mockResolvedValueOnce(new Response("plain", { headers: { "content-type": "text/plain" } }))
			.mockResolvedValueOnce(new Response(new Uint8Array([1, 2]), { headers: { "content-type": "application/octet-stream" } }))
			.mockResolvedValueOnce(new Response(null, { status: 204 }))
			.mockResolvedValueOnce(Response.json({ code: "invalid_book", message: "No book" }, { status: 400 }))
		vi.stubGlobal("fetch", fetch)
		expect((await call<{ id: number }>(definition(), {})).data).toEqual({ id: 1 })
		expect((await call<string>(definition({ responseContentTypes: { "200": "text/plain" } }), {})).data).toBe("plain")
		expect((await call<Blob>(definition({ responseContentTypes: { "200": "application/octet-stream" } }), {})).data).toBeInstanceOf(Blob)
		expect((await call<null>(definition({ responseContentTypes: { "204": undefined } }), {})).data).toBeNull()
		const failed = await call<never, "invalid_book">(definition({ responseContentTypes: { "400": "application/json" } }), {})
		expect(failed.error?.code).toBe("invalid_book")
		expect(failed.status).toBe(400)
	})

	test("distinguishes declared non-2xx data from a WordPress error at the same status", async () => {
		const fetch = vi
			.fn<FetchFn>()
			.mockResolvedValueOnce(Response.json({ payment_result: { payment_status: "failure" } }, { status: 400 }))
			.mockResolvedValueOnce(
				Response.json({ code: "invalid_checkout", message: "Invalid", data: { params: { email: "Required" } } }, { status: 400 }),
			)
		vi.stubGlobal("fetch", fetch)
		const checkout = definition({ responseContentTypes: { "400": "application/json" }, dataResponseStatuses: ["400"] })

		const data = await call<{ payment_result: { payment_status: string } }, "invalid_checkout">(checkout, {})
		expect(data).toMatchObject({ status: 400, error: null, data: { payment_result: { payment_status: "failure" } } })

		const failed = await call<never, "invalid_checkout">(checkout, {})
		expect(failed).toMatchObject({ status: 400, data: null, error: { code: "invalid_checkout", data: { params: { email: "Required" } } } })
	})

	/**
	 * Preparing a request can fail as readily as sending one, and a body that will not serialize is
	 * the reachable case: it is caller data. It reports as a transport failure rather than rejecting,
	 * so a caller branching on `response.error` never has to also wrap the call in a try.
	 */
	test("reports a request it cannot prepare rather than rejecting", async () => {
		const fetch = vi.fn<FetchFn>(async () => Response.json({ ok: true }))
		vi.stubGlobal("fetch", fetch)
		const circular: Record<string, unknown> = {}
		circular.self = circular

		const result = await call(definition({ method: "POST", requestContentType: "application/json" }), { body: circular })

		expect(result.error?.code).toBe("unknown_error")
		expect(result.status).toBe(0)
		expect(fetch).not.toHaveBeenCalled()
	})
})

describe("trusted client IP forwarding", () => {
	test.each(["203.0.113.10", "2001:db8::1"])("forwards %s while preserving request data", async (ip) => {
		const fetch = vi.fn<FetchFn>(async (init) => {
			if (init?.redirect === "error") throw new TypeError('Invalid redirect value, must be one of "follow" or "manual"')
			return Response.json({ ok: true })
		})
		vi.stubGlobal("fetch", fetch)
		const controller = new AbortController()
		const transport = new WordPressTransport({ credentials, getClientIp: async () => ip })
		const result = await transport.post("wp-json/wc/store/v1/cart/add-item", {
			body: { id: 42, quantity: 2 },
			headers: { "Cart-Token": "guest-cart", "X-Real-IP": "spoofed", authorization: "spoofed" },
			signal: controller.signal,
		})
		expect(result).toMatchObject({ status: 200, data: { ok: true }, error: null })
		const init = fetch.mock.calls[0]?.[0]
		const headers = new Headers(init?.headers)
		expect(headers.get("x-real-ip")).toBe(ip)
		expect(headers.get("authorization")).toBe(`Basic ${btoa("admin:secret")}`)
		expect(headers.get("cart-token")).toBe("guest-cart")
		expect(headers.has("cookie")).toBe(false)
		expect(await init?.clone().text()).toBe(JSON.stringify({ id: 42, quantity: 2 }))
		expect(init?.redirect).toBe("manual")
		controller.abort()
		expect(init?.signal?.aborted).toBe(true)
	})

	test.each([301, 302, 303, 307, 308])("rejects HTTP %s without following or accepting redirect data", async (status) => {
		for (const location of ["https://wp.example/moved", "https://other.example/moved"]) {
			const response = Response.json({ ok: true }, { status, headers: { location } })
			const fetch = vi.fn<FetchFn>().mockResolvedValue(response)
			vi.stubGlobal("fetch", fetch)
			const onResponse = vi.fn()
			const onResult = vi.fn()
			const transport = new WordPressTransport({ credentials, getClientIp: () => "203.0.113.10", onResponse, onResult })
			const result = await transport.request({
				path: "wp-json/kizlo/v1/settings",
				method: "GET",
				dataResponseStatuses: ["default"],
			})

			expect(result).toMatchObject({ status: 0, data: null, error: { code: "unknown_error" } })
			expect(result.error?.message).toMatch(/redirect/i)
			expect(fetch).toHaveBeenCalledExactlyOnceWith(
				expect.objectContaining({ url: "https://wp.example/wp-json/kizlo/v1/settings", redirect: "manual" }),
				undefined,
			)
			expect(new Headers(fetch.mock.calls[0]?.[0]?.headers).get("x-real-ip")).toBe("203.0.113.10")
			expect(onResponse).not.toHaveBeenCalled()
			expect(onResult).toHaveBeenCalledWith(expect.objectContaining({ status: 0 }))
			expect(response.bodyUsed).toBe(true)
		}
	})

	test.each([
		null,
		"",
		"unknown-ip",
		"203.0.113.1, 203.0.113.2",
		"127.0.0.1:80",
		"[::1]",
		"fe80::1%eth0",
		"1.2.3.999",
		"1.2.3.4\r\nx-test: bad",
	])("omits missing or invalid IP %s and removes case variants of caller overrides", async (ip) => {
		const fetch = vi.fn<FetchFn>(async () => Response.json({}))
		vi.stubGlobal("fetch", fetch)
		await new WordPressTransport({ credentials, getClientIp: () => ip }).get("wp-json/kizlo/v1/settings", {
			headers: { "X-Real-Ip": "spoofed" },
		})
		expect(new Headers(fetch.mock.calls[0]?.[0]?.headers).has("x-real-ip")).toBe(false)
		expect(fetch.mock.calls[0]?.[0]?.redirect).toBe("error")
	})

	test("does not forward when disabled or resolve an IP for another origin", async () => {
		const fetch = vi.fn<FetchFn>(async () => Response.json({}))
		vi.stubGlobal("fetch", fetch)
		await new WordPressTransport({ credentials }).get("wp-json/kizlo/v1/settings", {})
		const getClientIp = vi.fn(() => "203.0.113.10")
		await new WordPressTransport({ credentials, getClientIp }).get("https://other.example/api", {})
		expect(getClientIp).not.toHaveBeenCalled()
		for (const [init] of fetch.mock.calls) expect(new Headers(init?.headers).has("x-real-ip")).toBe(false)
	})

	test("reports resolver failures through the existing transport error result", async () => {
		const fetch = vi.fn<FetchFn>()
		vi.stubGlobal("fetch", fetch)
		const transport = new WordPressTransport({
			credentials,
			getClientIp: async () => {
				throw new Error("resolver failed")
			},
		})
		const result = await transport.get("wp-json/kizlo/v1/settings", {})
		expect(result.status).toBe(0)
		expect(result.error?.message).toBe("resolver failed")
		expect(fetch).not.toHaveBeenCalled()
	})

	test("aborts while an async IP resolver is still pending", async () => {
		const fetch = vi.fn<FetchFn>()
		vi.stubGlobal("fetch", fetch)
		const controller = new AbortController()
		let started = () => {}
		const resolving = new Promise<void>((resolve) => {
			started = resolve
		})
		const transport = new WordPressTransport({
			credentials,
			getClientIp: () => {
				started()
				return new Promise(() => {})
			},
		})
		const pending = transport.get("wp-json/kizlo/v1/settings", { signal: controller.signal })
		await resolving
		controller.abort(new Error("cancelled"))
		expect((await pending).error?.message).toBe("cancelled")
		expect(fetch).not.toHaveBeenCalled()
	})

	test("honors a caller timeout during an unresolved IP lookup", async () => {
		const fetch = vi.fn<FetchFn>()
		vi.stubGlobal("fetch", fetch)
		const transport = new WordPressTransport({ credentials, getClientIp: () => new Promise(() => {}) })
		const result = await transport.get("wp-json/kizlo/v1/settings", { signal: AbortSignal.timeout(5) })
		expect(result.status).toBe(0)
		expect(result.error).not.toBeNull()
		expect(fetch).not.toHaveBeenCalled()
	})
})

describe("caller-owned cancellation", () => {
	test("leaves ordinary reads eligible for framework fetch deduplication", async () => {
		const timeout = vi.spyOn(AbortSignal, "timeout")
		const fetch = vi.fn<FetchFn>(async () => Response.json({ ok: true }))
		vi.stubGlobal("fetch", fetch)
		const transport = new WordPressTransport({ credentials, getClientIp: async () => "203.0.113.10" })
		const result = await transport.get("wp-json/kizlo/v1/settings", {})
		expect(result.error).toBeNull()
		expect(fetch.mock.calls[0]?.[1]?.signal).toBeUndefined()
		expect(timeout).not.toHaveBeenCalled()
	})

	test.each([false, true])("rejects a pre-aborted signal before resolving IP or fetching (IP forwarding: %s)", async (forwardIp) => {
		const fetch = vi.fn<FetchFn>()
		vi.stubGlobal("fetch", fetch)
		const getClientIp = vi.fn(() => "203.0.113.10")
		const transport = new WordPressTransport({ credentials, getClientIp: forwardIp ? getClientIp : undefined })
		const result = await transport.get("wp-json/kizlo/v1/settings", { signal: AbortSignal.abort(new Error("cancelled")) })
		expect(result).toMatchObject({ status: 0, error: { message: "cancelled" } })
		expect(getClientIp).not.toHaveBeenCalled()
		expect(fetch).not.toHaveBeenCalled()
	})

	test.each([false, true])("removes the IP resolver abort listener after settlement (failure: %s)", async (fail) => {
		const controller = new AbortController()
		const add = vi.spyOn(controller.signal, "addEventListener")
		const remove = vi.spyOn(controller.signal, "removeEventListener")
		vi.stubGlobal(
			"fetch",
			vi.fn<FetchFn>(async () => Response.json({})),
		)
		const transport = new WordPressTransport({
			credentials,
			getClientIp: async () => {
				if (fail) throw new Error("resolver failed")
				return "203.0.113.10"
			},
		})
		await transport.get("wp-json/kizlo/v1/settings", { signal: controller.signal })
		expect(remove).toHaveBeenCalledWith("abort", expect.any(Function))
		for (const [, listener] of remove.mock.calls) expect(add).toHaveBeenCalledWith("abort", listener, { once: true })
	})
})
