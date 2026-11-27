import {
	type Promisify,
	type SearchParamsLike,
	stringifyQueryString,
	type TryCatchResult,
	trimLeadingTrailingSlashes,
	tryCatch,
	tryCatchSync,
} from "@kizlo/shared"
import { z } from "zod"
import { createIntegrationContext, type IntegrationContext } from "../shared/context"
import type { IntegrationHooks } from "../shared/integration"
import { UNEXPECTED_BODY_SNIPPET_LENGTH, WP_AUTH_HEADER_KEY, WP_AUTH_TYPE } from "./constants"
import { createWordPressClient } from "./endpoint"
import { WP_Error } from "./error"
import type { WordPressCredentials, WP_List, WP_ListMetadata, WP_RequestContentType, WP_RequestInput, WP_Result } from "./types"
import { isWordPressResourceError } from "./utils"

const clientIpSchema = z.union([z.ipv4(), z.ipv6()])

export interface WordPressTransportOptions {
	/** Resolve a trusted IP for this invocation. Missing or invalid IPs are omitted. */
	getClientIp?: () => Promisify<string | null>
	credentials?: WordPressCredentials
	/** Public WordPress origin for direct clients without service credentials. */
	url?: string
	integrations?: readonly IntegrationHooks[]
	getContext?: () => IntegrationContext
	onResponse?: (headers: Headers) => void
	onResult?: (result: WordPressTransportResult) => void
}

export interface WordPressTransportResult {
	url: string
	status: number
	headers: Headers
}

export class WordPressTransport {
	private readonly getContext: () => IntegrationContext
	private readonly getClientIp?: WordPressTransportOptions["getClientIp"]
	private readonly siteBase: string
	private readonly authHeader: string
	private readonly integrations: readonly IntegrationHooks[]
	/** Called with the response headers of every non-transport-error response, so callers can observe
	 * per-response signals (e.g. the plugin version header) without threading them through every method. */
	private readonly onResponse?: (headers: Headers) => void
	/** Called after every request attempt, including transport failures, with the URL and response metadata. */
	private readonly onResult?: (result: WordPressTransportResult) => void

	constructor(context: WordPressTransportOptions) {
		const siteUrl = context.credentials?.url ?? context.url
		if (!siteUrl) throw new TypeError("A WordPress URL is required")
		const parsedUrl = new URL(siteUrl)
		if (!["http:", "https:"].includes(parsedUrl.protocol) || parsedUrl.username || parsedUrl.password) {
			throw new TypeError("Use an HTTP(S) WordPress URL without embedded credentials")
		}
		const credentialBytes = new TextEncoder().encode(
			context.credentials ? `${context.credentials.username}:${context.credentials.password}` : "",
		)
		let binary = ""
		for (const byte of credentialBytes) binary += String.fromCharCode(byte)
		const encoded = btoa(binary)
		this.authHeader = context.credentials ? `${WP_AUTH_TYPE} ${encoded}` : ""
		this.integrations = context.integrations ?? []
		this.siteBase = siteUrl.endsWith("/") ? siteUrl : `${siteUrl}/`
		this.onResponse = context.onResponse
		this.onResult = context.onResult
		this.getClientIp = context.getClientIp
		this.getContext =
			context.getContext ??
			createIntegrationContext({
				url: siteUrl,
				runtime: typeof window === "undefined" ? "server" : "browser",
				introspection: {},
				wordpress: createWordPressClient(this, {}),
			}).snapshot
	}

	public async post<TData, TCode extends string = never>(
		path: string,
		input: {
			body?: unknown
			base?: string
			headers?: Record<string, string>
			searchParams?: SearchParamsLike
			signal?: AbortSignal
		},
	): Promise<WP_Result<TData, TCode>> {
		return this.request<TData, TCode>({ ...input, path, method: "POST" })
	}

	public async get<TData, TCode extends string = never>(
		path: string,
		input: {
			base?: string
			headers?: Record<string, string>
			searchParams?: SearchParamsLike
			signal?: AbortSignal
		},
	): Promise<WP_Result<TData, TCode>> {
		return this.request<TData, TCode>({ ...input, path, method: "GET" })
	}

	public async put<TData, TCode extends string = never>(
		path: string,
		input: {
			body: unknown
			base?: string
			headers?: Record<string, string>
			searchParams?: SearchParamsLike
			signal?: AbortSignal
		},
	): Promise<WP_Result<TData, TCode>> {
		return this.request<TData, TCode>({ ...input, path, method: "PUT" })
	}

	public async patch<TData, TCode extends string = never>(
		path: string,
		input: {
			body: unknown
			base?: string
			headers?: Record<string, string>
			searchParams?: SearchParamsLike
			signal?: AbortSignal
		},
	): Promise<WP_Result<TData, TCode>> {
		return this.request<TData, TCode>({ ...input, path, method: "PATCH" })
	}

	public async delete<TData, TCode extends string = never>(
		path: string,
		input: {
			body?: unknown
			base?: string
			headers?: Record<string, string>
			searchParams?: SearchParamsLike
			signal?: AbortSignal
		},
	): Promise<WP_Result<TData, TCode>> {
		return this.request<TData, TCode>({ ...input, path, method: "DELETE" })
	}

	public resolveList<T>(response: { data: T[]; headers: Headers; searchParams?: SearchParamsLike }): WP_List<T> {
		const totalItems = Number(response.headers.get("x-wp-total") ?? "0")
		const totalPages = Number(response.headers.get("x-wp-totalpages") ?? "0")
		const page = +(response.searchParams?.page ?? "1")
		const meta = this.resolveListMetadata({ page, totalItems, totalPages })
		return { items: response.data, meta }
	}

	public resolveListMetadata(params: { page: number; totalPages: number; totalItems: number }): WP_ListMetadata {
		const page = Math.max(params.page, 1)
		const next_page = params.totalPages > page ? page + 1 : null
		const prev_page = page > 1 ? page - 1 : null
		const has_next_page = !!next_page
		const has_prev_page = page > 1

		return {
			page,
			next_page,
			prev_page,
			has_next_page,
			has_prev_page,
			total_pages: params.totalPages,
			total_items: params.totalItems,
		}
	}

	public async request<TData, TCode extends string = never>(input: WP_RequestInput): Promise<WP_Result<TData, TCode>> {
		const { outcome, url } = await this.#fetch(input)
		const [transportErr, response] = outcome

		if (transportErr) {
			const result = {
				data: null,
				status: 0,
				headers: new Headers(),
				error: new WP_Error<TCode>({ code: "unknown_error", message: transportErr.message }),
			}
			this.onResult?.({ url, status: result.status, headers: result.headers })
			return result
		}

		this.onResponse?.(response.headers)
		this.onResult?.({ url, status: response.status, headers: response.headers })

		const expectedContentType = input.responseContentTypes?.[String(response.status)] ?? input.responseContentTypes?.default
		const acceptsData =
			response.ok ||
			input.dataResponseStatuses?.includes(String(response.status)) === true ||
			input.dataResponseStatuses?.includes("default") === true
		const contentType =
			response.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase() || expectedContentType || "application/json"
		let body: Blob | string
		try {
			body = contentType === "application/octet-stream" ? await response.blob() : await response.text()
		} catch (error) {
			return {
				data: null,
				status: response.status,
				headers: response.headers,
				error: new WP_Error<TCode>({ code: "unknown_error", message: error instanceof Error ? error.message : String(error) }),
			}
		}

		if (acceptsData && typeof body === "string" && body.trim() === "") {
			return { data: null as TData, status: response.status, headers: response.headers, error: null }
		}

		let parseErr: Error | null = null
		let data: TData
		if (contentType === "application/json" || contentType.endsWith("+json")) {
			const parsed = tryCatchSync<TData>(() => JSON.parse(body as string))
			parseErr = parsed[0]
			data = parsed[1] as TData
		} else {
			data = body as TData
		}

		if (!response.ok) {
			if (isWordPressResourceError<TCode>(data)) {
				return {
					data: null,
					status: response.status,
					headers: response.headers,
					error: new WP_Error<TCode>({ code: data.code, message: data.message, data: data.data }),
				}
			}

			if (!acceptsData) {
				return {
					data: null,
					status: response.status,
					headers: response.headers,
					error: new WP_Error<TCode>({ code: "unexpected_error", message: this.#snippet(String(body)) }),
				}
			}
		}

		if (parseErr) {
			return {
				data: null,
				status: response.status,
				headers: response.headers,
				error: new WP_Error<TCode>({ code: "unexpected_error", message: this.#snippet(String(body)) }),
			}
		}

		return { data, status: response.status, headers: response.headers, error: null }
	}

	/**
	 * Preparing the request is inside the same `tryCatch` as sending it, because preparing can fail
	 * too: a body that will not serialize, a path that will not resolve. Those are reported the way a
	 * refused connection is rather than rejecting, so no call through a generated endpoint throws.
	 */
	async #fetch(input: WP_RequestInput): Promise<{ outcome: TryCatchResult<Response, Error>; url: string }> {
		let url = this.siteBase
		const outcome = await tryCatch(
			(async () => {
				const resolved = this.resolveUrl(input)
				if (input.searchParams) {
					const params = new URLSearchParams(stringifyQueryString(input.searchParams))
					for (const [key, value] of params) resolved.searchParams.append(key, value)
				}
				url = resolved.toString()
				return this.#send(input, resolved, (preparedUrl) => {
					url = preparedUrl
				})
			})(),
		)
		return { outcome, url }
	}

	async #send(input: WP_RequestInput, url: URL, setUrl: (url: string) => void): Promise<Response> {
		if (url.origin !== new URL(this.siteBase).origin) throw new TypeError("Requests must stay on the configured WordPress origin")
		const body = this.#serializeBody(input.body, input.requestContentType)
		const headers = new Headers({
			...(body !== undefined && !(body instanceof FormData) && { "Content-Type": input.requestContentType ?? "application/json" }),
			...input.headers,
		})
		const { signal } = input
		signal?.throwIfAborted()
		let request = new Request(url, {
			method: input.method,
			headers,
			credentials: "omit",
			...(signal ? { signal } : {}),
			...(!["GET", "DELETE", "HEAD", "OPTIONS"].includes(input.method) && body !== undefined ? { body } : {}),
		})
		let replaced = false
		const access = input.access ?? "admin"
		const hookContext = Object.freeze({ ...this.getContext(), access })
		for (const integration of this.integrations) {
			const hookSignal = signal && replaced ? AbortSignal.any([signal, request.signal]) : (signal ?? request.signal)
			const next = await this.#withSignal(() => integration.onRequest?.(request, hookContext), hookSignal)
			if (next !== undefined) {
				if (!(next instanceof Request)) throw new TypeError("onRequest must return a Request or nothing")
				request = next
				replaced = true
			}
		}
		const finalUrl = new URL(request.url)
		if (finalUrl.origin !== new URL(this.siteBase).origin || finalUrl.username || finalUrl.password) {
			throw new TypeError("Requests must stay on the configured WordPress origin")
		}
		setUrl(request.url)
		if (access === "admin" && this.authHeader) request.headers.set(WP_AUTH_HEADER_KEY, this.authHeader)
		const requestSignal = signal && replaced ? AbortSignal.any([signal, request.signal]) : (signal ?? request.signal)
		let clientIp: string | undefined
		if (this.getClientIp) {
			request.headers.delete("x-real-ip")
			const value = await this.#withSignal(() => this.getClientIp?.(), requestSignal)
			const parsed = clientIpSchema.safeParse(value)
			if (parsed.success) {
				clientIp = parsed.data
				request.headers.set("x-real-ip", clientIp)
			}
		}
		requestSignal.throwIfAborted()
		request = new Request(request, {
			credentials: "omit",
			signal: requestSignal,
			...(["authorization", "nonce"].some((name) => request.headers.has(name)) ? { cache: "no-store", redirect: "error" } : {}),
			...(clientIp ? { redirect: "manual" } : {}),
		})
		// Preserve ordinary-read deduplication; caller signals and request replacements own cancellation.
		let response = await fetch(request, signal || replaced ? { signal: requestSignal } : undefined)
		if (clientIp && [301, 302, 303, 307, 308].includes(response.status)) {
			void response.body?.cancel().catch(() => {})
			throw new TypeError("WordPress redirects are not allowed when forwarding a client IP")
		}
		try {
			for (const integration of this.integrations) {
				const next = await this.#withSignal(() => integration.onResponse?.(response, request, hookContext), requestSignal)
				if (next !== undefined) {
					if (!(next instanceof Response)) throw new TypeError("onResponse must return a Response or nothing")
					if (next.body !== response.body && !response.bodyUsed) void response.body?.cancel().catch(() => {})
					response = next
				}
			}
		} catch (error) {
			void response.body?.cancel().catch(() => {})
			throw error
		}
		return response
	}

	async #withSignal<T>(action: () => T | Promise<T>, signal?: AbortSignal): Promise<T> {
		signal?.throwIfAborted()
		let onAbort = () => {}
		try {
			const pending = Promise.resolve().then(action)
			return await (signal
				? Promise.race([
						pending,
						new Promise<never>((_, reject) => {
							onAbort = () => reject(signal.reason)
							signal.addEventListener("abort", onAbort, { once: true })
						}),
					])
				: pending)
		} finally {
			signal?.removeEventListener("abort", onAbort)
		}
	}

	#serializeBody(body: unknown, contentType: WP_RequestContentType | undefined): BodyInit | undefined {
		if (body === undefined || body === null) return undefined
		if (body instanceof FormData || body instanceof URLSearchParams || typeof body === "string" || body instanceof Blob) return body
		if (contentType === "multipart/form-data") {
			const form = new FormData()
			this.#appendFormData(form, "", body)
			return form
		}
		if (contentType === "application/x-www-form-urlencoded") {
			return new URLSearchParams(stringifyQueryString(body as SearchParamsLike))
		}
		return JSON.stringify(body)
	}

	#appendFormData(form: FormData, prefix: string, value: unknown): void {
		if (value === undefined || value === null) return
		if (value instanceof Blob) {
			form.append(prefix, value)
			return
		}
		if (Array.isArray(value)) {
			value.forEach((item, index) => {
				this.#appendFormData(form, `${prefix}[${index}]`, item)
			})
			return
		}
		if (typeof value === "object") {
			for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
				this.#appendFormData(form, prefix ? `${prefix}[${key}]` : key, child)
			}
			return
		}
		form.append(prefix, String(value))
	}

	public resolveUrl(requestConfig: WP_RequestInput) {
		const baseSegment = requestConfig.base ? `${trimLeadingTrailingSlashes(requestConfig.base)}/` : ""
		const pathSegment = trimLeadingTrailingSlashes(requestConfig.path)
		return new URL(`${baseSegment}${pathSegment}`, this.siteBase)
	}

	#snippet(text: string): string {
		return text.length > UNEXPECTED_BODY_SNIPPET_LENGTH ? `${text.slice(0, UNEXPECTED_BODY_SNIPPET_LENGTH)}…` : text
	}
}
