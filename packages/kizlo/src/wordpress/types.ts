import type { SearchParamsLike } from "@kizlo/shared"
import type { WP_Error } from "./error"

/**
 * One endpoint as data: its definition, plus the two types the call site needs. Both extra members
 * are phantom — nothing assigns them, and they erase at build. Carrying them on the definition
 * itself is what lets a leaf stay inert data rather than a function that has to be invoked to
 * reveal what it describes.
 */
export interface WP_Endpoint<TInput, TResult> extends WP_EndpointDefinition {
	/** Phantom. Carries the endpoint's input type; never present at runtime. */
	readonly input?: TInput
	/** Phantom. Carries the endpoint's result type; never present at runtime. */
	readonly result?: TResult
}

declare const introspectionAudience: unique symbol

/** Phantom role prevents swapping generated maps; it adds no runtime properties. */
export type WP_Introspection<T extends object, TAudience extends "browser" | "server"> = T & {
	readonly [introspectionAudience]?: TAudience
}

/**
 * Per-call overrides. The definition describes the endpoint, these describe this one invocation:
 * what the caller knows only at the moment of calling. Headers belong here rather than on the
 * definition because a request can carry per-caller state (a guest cart token, the caller's geo)
 * that the route it travels to has no way to declare.
 *
 * `searchParams` is the same idea for the URL, and is merged into the query the operation declares
 * rather than replacing it. It is for the parameters WordPress answers for every route — `_embed`,
 * `_fields` — which belong to no route's contract and so can never appear in a generated input.
 */
export type WP_CallOptions = Pick<WP_RequestInput, "signal" | "headers" | "searchParams">

/**
 * The callable shape of a generated endpoint tree: every definition becomes its typed request.
 */
export type WP_Client<T> = {
	[K in keyof T]: IsAny<T[K]> extends true
		? any
		: T[K] extends WP_Endpoint<infer TInput, infer TResult>
			? WP_Method<TInput, TResult>
			: WP_Client<T[K]>
}

export type WP_Method<TInput, TResult> = {
	(...args: WP_CallArguments<TInput>): Promise<TResult>
	call: (...args: WP_CallArguments<TInput>) => Promise<Extract<TResult, { error: null }> extends { data: infer TData } ? TData : never>
}

/**
 * Input is only worth demanding when the endpoint has a field that must be supplied. An endpoint
 * whose fields are all optional, or that takes none at all, is callable bare rather than with an
 * empty object passed to satisfy a parameter that carries nothing.
 */
type WP_CallArguments<TInput> =
	Record<string, never> extends TInput ? [input?: TInput, options?: WP_CallOptions] : [input: TInput, options?: WP_CallOptions]

/** Detect an explicitly untyped input without erasing typed endpoint definitions. */
type IsAny<T> = 0 extends 1 & T ? true : false

/** Generated WordPress endpoint trees augment this registry in the project that owns them. */
export interface WordPressClientRegistry {}

/** The explicitly public endpoint projection used by browser hooks. */
export interface BrowserClientRegistry {}

/** Generated WordPress modules augment this flat registry with every raw operation they expose. */
export interface WordPressEndpointRegistry {}

/** Generated WordPress modules augment this registry from managed-content item schemas. */
export interface WordPressCustomFieldsRegistry {}

/** Generated modules register every named schema, independently of endpoints and managed content. */
export interface WordPressSchemaRegistry {}

/** Resolve a consumer's named schema, retaining an explicit fallback for older plugin contracts. */
export type WP_Schema<TName extends string, TFallback = unknown> = TName extends keyof WordPressSchemaRegistry
	? WordPressSchemaRegistry[TName]
	: TFallback

/** The generated service endpoint tree. Missing generation is a setup error. */
export type ActiveWordPressClient = WordPressClientRegistry extends { object: infer TEndpoints extends object }
	? WP_Client<TEndpoints>
	: { readonly ERROR_Import_introspection_after_running_kizlo_generate: never }

/** Every raw WordPress operation path generated for the active project. */
export type WP_EndpointPath = keyof WordPressEndpointRegistry extends never ? string : Extract<keyof WordPressEndpointRegistry, string>

/** Missing generation cannot supply endpoint input or response types. */
type WP_EndpointAtPath<TPath extends WP_EndpointPath> = keyof WordPressEndpointRegistry extends never
	? never
	: TPath extends keyof WordPressEndpointRegistry
		? WordPressEndpointRegistry[TPath]
		: never

type WP_EndpointCallResult<TEndpoint> =
	IsAny<TEndpoint> extends true ? any : TEndpoint extends WP_Endpoint<any, infer TResult> ? TResult : never

/**
 * `never` is short-circuited rather than let through: every type is assignable to it, so an
 * unresolved path would otherwise match the `{ data: infer TData }` branch and infer `unknown`,
 * turning a misspelt path into a loose type instead of a missing one.
 */
type WP_EndpointSuccessData<TEndpoint> =
	IsAny<TEndpoint> extends true
		? any
		: [TEndpoint] extends [never]
			? never
			: Extract<WP_EndpointCallResult<TEndpoint>, { error: null }> extends { data: infer TData }
				? TData
				: never

/**
 * The success payload of a generated endpoint, addressed by the dotted path the client nests it
 * under. Kizlo's own modules use this instead of re-declaring WordPress shapes by hand, and it
 * resolves against whichever client is compiling, so it stays well-formed in a project that has
 * not generated one yet (`any`) or whose WordPress does not serve the endpoint (`never`).
 */
export type WP_EndpointData<TPath extends WP_EndpointPath> = WP_EndpointSuccessData<WP_EndpointAtPath<TPath>>

/**
 * Everything a generated endpoint resolves to, success and failure alike, addressed the same way.
 * {@link WP_EndpointData} is the success payload on its own; this is what a signature that has to
 * name the whole result uses, so a service can publish its return type without the project's
 * generated module leaking into the package's own declarations.
 */
export type WP_EndpointResult<TPath extends WP_EndpointPath> = WP_EndpointCallResult<WP_EndpointAtPath<TPath>>

type WP_EndpointCallInput<TEndpoint> =
	IsAny<TEndpoint> extends true ? any : TEndpoint extends WP_Endpoint<infer TInput, any> ? TInput : never

/**
 * What a generated endpoint accepts, addressed the same way as {@link WP_EndpointData}. Kizlo's own
 * modules name their WordPress payloads with this rather than restating them, so an input can only
 * drift from the route it is sent to by the route itself changing.
 */
export type WP_EndpointInput<TPath extends WP_EndpointPath> = WP_EndpointCallInput<WP_EndpointAtPath<TPath>>

type WP_EndpointCallError<TEndpoint> =
	IsAny<TEndpoint> extends true
		? any
		: TEndpoint extends WP_Endpoint<any, infer TResult>
			? Exclude<TResult extends { error: infer TError } ? TError : never, null>
			: never

/** The non-null WordPress error returned by a generated raw endpoint. */
export type WP_EndpointError<TPath extends WP_EndpointPath> = WP_EndpointCallError<WP_EndpointAtPath<TPath>>

/** Every canonical managed-content custom-field mapping generated for the active project. */
export type WP_CustomFieldsPath = keyof WordPressCustomFieldsRegistry extends never
	? string
	: Extract<keyof WordPressCustomFieldsRegistry, string>

/**
 * Exact custom fields from a managed post type or taxonomy's canonical item schema. The fallback
 * remains permissive until a generated module augments the registry with the project's mappings.
 */
export type WP_CustomFields<TPath extends WP_CustomFieldsPath> = keyof WordPressCustomFieldsRegistry extends never
	? Record<string, unknown>
	: TPath extends keyof WordPressCustomFieldsRegistry
		? WordPressCustomFieldsRegistry[TPath]
		: never

/**
 * The codes that widen every endpoint's own union, because no introspection document can declare
 * them. `rest_no_route` is the answer when the route does not exist, which no route can describe
 * about itself, and the rest are raised here rather than received: the request either never left or
 * came back as something the route never promised. Codes WordPress publishes per route belong in the
 * generated union instead, which already spells them out on every endpoint.
 */
export type WP_CommonErrorCode =
	| "rest_no_route"
	| "rest_cookie_invalid_nonce"
	| "invalid_path_parameter"
	| "unexpected_error"
	| "unknown_error"

export interface WP_ErrorData<T extends string> {
	code: T | WP_CommonErrorCode
	message: string
	data?: unknown
}

export interface WP_ListMetadata {
	page: number
	total_items: number
	total_pages: number
	next_page: number | null
	prev_page: number | null
	has_next_page: boolean
	has_prev_page: boolean
}

export interface WP_List<T> {
	items: T[]
	meta: WP_ListMetadata
}

export interface WP_CurrencyFormat {
	currency_code: string
	currency_symbol: string
	currency_minor_unit: number
	currency_decimal_separator: string
	currency_thousand_separator: string
	currency_prefix: string
	currency_suffix: string
}

export interface WP_RequestInput {
	/** Generated route policy; raw transport calls default to administrator authentication. */
	access?: WP_RouteAccess
	path: string
	body?: unknown
	base?: string
	searchParams?: SearchParamsLike
	headers?: Record<string, string>
	method: WP_RequestMethod
	requestContentType?: WP_RequestContentType
	responseContentTypes?: Record<string, WP_ResponseContentType | undefined>
	dataResponseStatuses?: string[]
	signal?: AbortSignal
}

/**
 * A request that was built, or the reason it could not be. Building fails before anything is sent,
 * so the error is reported rather than thrown: a caller holding a generated endpoint branches on
 * `response.error` for every other failure and this one arrives the same way.
 */
export type WP_RequestBuild = { request: WP_RequestInput; error: null } | { request: null; error: WP_Error<"invalid_path_parameter"> }

/**
 * A call's input in the three parts a request is made of, mirroring the contract. Each part is
 * optional because an operation only declares the ones it has, and `body` is `unknown` because a
 * route is free to take a bare array rather than an object.
 */
export interface WP_RequestParts {
	params?: Record<string, unknown>
	query?: Record<string, unknown>
	body?: unknown
}

export type WP_RequestMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD" | "OPTIONS"

export type WP_RequestContentType = "application/json" | "multipart/form-data" | "application/x-www-form-urlencoded"

export type WP_ResponseContentType =
	| "application/json"
	| "text/plain"
	| "text/html"
	| "application/xml"
	| "text/csv"
	| "application/octet-stream"

export type WP_RouteAccess = "public" | "authenticated" | "custom" | "admin"

export interface WP_EndpointDefinition {
	access: WP_RouteAccess
	namespace: string
	path: string
	method: WP_RequestMethod
	pathParameters: string[]
	requestContentType?: WP_RequestContentType
	responseContentTypes: Record<string, WP_ResponseContentType | undefined>
	/** Non-2xx statuses whose declared body is data rather than a WordPress error envelope. */
	dataResponseStatuses?: string[]
}

export interface WordPressCredentials {
	url: string
	username: string
	password: string
}

type WP_DeclaredHeaderName<T extends Record<string, unknown>> = string extends keyof T ? never : Extract<keyof T, string>

type WP_RequiredHeaderName<T extends Record<string, unknown>> = {
	[TName in WP_DeclaredHeaderName<T>]-?: undefined extends T[TName] ? never : TName
}[WP_DeclaredHeaderName<T>]

type WP_ReadableHeaders<THeaderName extends string> = {
	get<TName extends THeaderName | (string & Record<never, never>)>(name: TName): string | null
}

type WP_RequiredHeaders<THeaders extends Record<string, unknown>> = [WP_RequiredHeaderName<THeaders>] extends [never]
	? object
	: {
			get<TName extends string>(name: Lowercase<TName> extends Lowercase<WP_RequiredHeaderName<THeaders>> ? TName : never): string
		}

/**
 * Response headers keep the open `Headers` API, but a literal name the endpoint requires cannot be
 * absent. The declared spellings stay visible to editor completion while the open string member
 * accepts any other header, and lowercasing both sides follows the case-insensitive runtime API.
 */
export type WP_TypedHeaders<THeaders extends Record<string, unknown>, THeaderName extends string = WP_DeclaredHeaderName<THeaders>> = Omit<
	Headers,
	"get"
> &
	WP_RequiredHeaders<THeaders> &
	WP_ReadableHeaders<THeaderName>

export type WP_Success<
	TData,
	TStatus extends number = number,
	THeaders extends Record<string, unknown> = Record<string, never>,
	THeaderName extends string = string,
> = {
	data: TData
	status: TStatus
	headers: WP_TypedHeaders<THeaders, THeaderName>
	error: null
}

export type WP_Failure<
	TError extends string,
	TStatus extends number = number,
	THeaders extends Record<string, unknown> = Record<string, never>,
	THeaderName extends string = string,
> = {
	data: null
	status: TStatus
	headers: WP_TypedHeaders<THeaders, THeaderName>
	error: WP_Error<TError>
}

export type WP_TransportFailure<TError extends string, THeaderName extends string = string> = WP_Failure<
	TError,
	0,
	Record<string, never>,
	THeaderName
>

export type WP_Result<TData, TError extends string> = WP_Success<TData> | WP_Failure<TError>

/** A generated outgoing event contract. Payload types erase; the JSON schema validates signed input. */
export interface WP_Event<TType extends string = string, TData = unknown> {
	readonly type: TType
	readonly data: Record<string, unknown>
	readonly payload?: TData
}
export interface WordPressEventRegistry {}
export type WP_RegisteredEvent = {
	[K in keyof WordPressEventRegistry]: { type: K; data: WordPressEventRegistry[K] }
}[keyof WordPressEventRegistry]
