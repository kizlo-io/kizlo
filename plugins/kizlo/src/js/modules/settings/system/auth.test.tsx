// @vitest-environment jsdom

import apiFetch from "@wordpress/api-fetch"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest"
import type { Settings } from "@/shared/lib/schema"
import { $settings } from "@/shared/lib/store"

vi.mock("@wordpress/api-fetch", () => ({ default: vi.fn() }))
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock("@wordpress/components", () => ({ RadioControl: () => null, Tooltip: ({ children }: React.PropsWithChildren) => <>{children}</> }))
vi.mock("@/shared/components/ui/button", () => ({
	Button: ({ children, onClick, "aria-label": label }: React.PropsWithChildren<{ onClick: () => void; "aria-label"?: string }>) => (
		<button type="button" onClick={onClick} aria-label={label}>
			{children}
		</button>
	),
}))
vi.mock("@/shared/lib/nav", () => ({ sectionsFor: () => (id: string) => ({ id, title: id }) }))
vi.mock("@/shared/components/settings", () => ({
	SettingsSection: ({ id, children }: React.PropsWithChildren<{ id: string }>) => <section id={id}>{children}</section>,
	SettingsForm: ({ children, onSubmit, onCancel }: React.PropsWithChildren<{ onSubmit: React.FormEventHandler; onCancel: () => void }>) => (
		<form onSubmit={onSubmit}>
			{children}
			<button type="button" onClick={onCancel}>
				Cancel
			</button>
			<button type="submit">Update</button>
		</form>
	),
}))
vi.mock("@/shared/components/fields", async () => {
	const { useController } = await import("react-hook-form")
	type Props = {
		control: import("react-hook-form").Control<any>
		name: string
		options?: { value: string; label: string }[]
		onValueChange?: (value: string) => void
	}
	const Input = ({ control, name }: Props) => {
		const { field } = useController({ control, name })
		return <input {...field} value={field.value ?? ""} />
	}
	return {
		FieldError: () => null,
		TextInputField: Input,
		PasswordInputField: Input,
		TextareaInputField: ({ control, name }: Props) => {
			const { field } = useController({ control, name })
			return <textarea {...field} value={field.value ?? ""} />
		},
		NumberInputField: Input,
		SwitchField: ({ control, name }: Props) => {
			const { field } = useController({ control, name })
			return <input type="checkbox" name={name} checked={field.value} onChange={(event) => field.onChange(event.target.checked)} />
		},
		SelectField: ({ control, name, options, onValueChange }: Props) => {
			const { field } = useController({ control, name })
			return (
				<select
					{...field}
					onChange={(event) => {
						field.onChange(event.target.value)
						onValueChange?.(event.target.value)
					}}
				>
					{options?.map((option) => (
						<option key={option.value} value={option.value}>
							{option.label}
						</option>
					))}
				</select>
			)
		},
	}
})

import { AuthSettingsPage } from "./auth"

let host: HTMLDivElement
let root: Root

beforeAll(() => vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true))
afterAll(() => vi.unstubAllGlobals())
beforeEach(async () => {
	vi.mocked(apiFetch).mockReset().mockResolvedValue(null)
	$settings.set({
		auth: {
			provider: "disabled",
			issuer: "",
			key_source: "jwks",
			jwks_url: "",
			public_key: "",
			shared_secret: "",
			algorithm: "RS256",
			audience: "",
			authorized_parties: [],
			allowed_origins: [],
			clock_tolerance: 5,
			subject_claim: "sub",
			email_claim: "email",
			email_verified_claim: "email_verified",
			first_name_claim: "given_name",
			last_name_claim: "family_name",
			required_claims: [],
			webhook_secret: "",
		},
		captcha: { provider: "altcha", secret: "test-only-key", sitekey: "", min_score: 0.5 },
	} as unknown as Settings)
	host = document.createElement("div")
	document.body.append(host)
	root = createRoot(host)
	await act(async () => root.render(<AuthSettingsPage />))
})
afterEach(() => {
	act(() => root.unmount())
	host.remove()
	$settings.set(null)
})

function change(name: string, value: string) {
	const input = host.querySelector<HTMLInputElement | HTMLTextAreaElement>(`input[name="${name}"], textarea[name="${name}"]`)
	if (!input) throw Error(`Missing field: ${name}`)
	act(() => {
		Object.getOwnPropertyDescriptor(
			input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype,
			"value",
		)?.set?.call(input, value)
		input.dispatchEvent(new Event("input", { bubbles: true }))
	})
}

function select(name: string, value: string) {
	const input = host.querySelector<HTMLSelectElement>(`select[name="${name}"]`)
	if (!input) throw Error(`Missing field: ${name}`)
	act(() => {
		input.value = value
		input.dispatchEvent(new Event("change", { bubbles: true }))
	})
}

async function submit() {
	await act(async () => {
		const form = host.querySelector("form")
		if (!form) throw Error("Missing Auth settings form")
		form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))
	})
}

function clickButton(label: string) {
	const button = [...host.querySelectorAll<HTMLButtonElement>("button")].find(
		(button) => button.getAttribute("aria-label") === label || button.textContent?.trim() === label,
	)
	if (!button) throw Error(`Missing button: ${label}`)
	act(() => button.click())
}

test("CAPTCHA saves independently while identity authentication is disabled", async () => {
	expect(host.querySelector("#captcha")).toBeTruthy()
	change("secret", "new-test-only-key")
	await submit()
	expect(apiFetch).toHaveBeenCalledTimes(1)
	expect(apiFetch).toHaveBeenCalledWith(expect.objectContaining({ path: "/kizlo/v1/settings/captcha" }))
	expect($settings.get()?.auth?.provider).toBe("disabled")
	expect($settings.get()?.captcha?.secret).toBe("new-test-only-key")
})

test("editing identity settings preserves the existing CAPTCHA configuration", async () => {
	change("allowed_origins.0.origin", "https://store.example")
	await submit()
	expect(apiFetch).toHaveBeenCalledTimes(1)
	expect(apiFetch).toHaveBeenCalledWith(expect.objectContaining({ path: "/kizlo/v1/settings/auth" }))
	expect($settings.get()?.auth?.allowed_origins).toEqual(["https://store.example"])
	expect($settings.get()?.captcha?.secret).toBe("test-only-key")
})

test("a failed identity save does not block CAPTCHA and stays available to retry", async () => {
	vi.mocked(apiFetch).mockRejectedValueOnce({ message: "Invalid issuer" })
	change("allowed_origins.0.origin", "https://store.example")
	change("secret", "new-test-only-key")
	await submit()
	expect(apiFetch).toHaveBeenCalledTimes(2)
	expect($settings.get()?.captcha?.secret).toBe("new-test-only-key")
	expect($settings.get()?.auth?.allowed_origins).toEqual([])
	await submit()
	expect(apiFetch).toHaveBeenCalledTimes(3)
	expect($settings.get()?.auth?.allowed_origins).toEqual(["https://store.example"])
})

test("Cancel restores both sections without saving", async () => {
	change("allowed_origins.0.origin", "https://store.example")
	change("secret", "new-test-only-key")
	clickButton("Cancel")
	expect(host.querySelector<HTMLInputElement>('input[name="secret"]')?.value).toBe("test-only-key")
	expect(host.querySelector<HTMLInputElement>('input[name="allowed_origins.0.origin"]')?.value).toBe("")
	await submit()
	expect(apiFetch).not.toHaveBeenCalled()
})

test("origin rows save trimmed strings, omit blanks and preserve values after removal", async () => {
	change("allowed_origins.0.origin", " https://store.example ")
	clickButton("Add origin")
	change("allowed_origins.1.origin", "https://remove.example")
	clickButton("Add origin")
	change("allowed_origins.2.origin", "https://staging.example")
	clickButton("Remove origin 2")
	expect(host.querySelector<HTMLInputElement>('input[name="allowed_origins.1.origin"]')?.value).toBe("https://staging.example")
	clickButton("Add origin")
	await submit()
	expect($settings.get()?.auth?.allowed_origins).toEqual(["https://store.example", "https://staging.example"])
	const request = vi.mocked(apiFetch).mock.calls[0]?.[0]
	expect(JSON.parse(String(request?.body)).allowed_origins).toEqual(["https://store.example", "https://staging.example"])
	act(() => root.unmount())
	root = createRoot(host)
	await act(async () => root.render(<AuthSettingsPage />))
	expect(host.querySelector<HTMLInputElement>('input[name="allowed_origins.0.origin"]')?.value).toBe("https://store.example")
	expect(host.querySelector<HTMLInputElement>('input[name="allowed_origins.1.origin"]')?.value).toBe("https://staging.example")
})

test("removing every origin saves an empty list", async () => {
	change("allowed_origins.0.origin", "https://store.example")
	clickButton("Remove origin 1")
	await submit()
	expect($settings.get()?.auth?.allowed_origins).toEqual([])
	expect(apiFetch).toHaveBeenCalledTimes(1)
})

test("identity and CAPTCHA cards keep independent native radio selections", () => {
	const identity = host.querySelector<HTMLInputElement>('input[name="identity-provider"][value="clerk"]')
	const captcha = host.querySelector<HTMLInputElement>('input[name="captcha-provider"][value="turnstile"]')
	if (!identity || !captcha) throw Error("Missing provider cards")
	act(() => captcha.click())
	expect(host.querySelector<HTMLInputElement>('input[name="identity-provider"][value="disabled"]')?.checked).toBe(true)
	act(() => identity.click())
	expect(identity.checked).toBe(true)
	expect(captcha.checked).toBe(true)
})

test("JWT shared-secret settings select HMAC algorithms and preserve the secret on save", async () => {
	const jwt = host.querySelector<HTMLInputElement>('input[name="identity-provider"][value="custom"]')
	if (!jwt) throw Error("Missing JWT provider")
	act(() => jwt.click())
	change("issuer", "https://auth.example.com")
	const source = host.querySelector<HTMLSelectElement>('select[name="key_source"]')
	if (!source) throw Error("Missing verification key source")
	await act(async () => {
		source.value = "shared_secret"
		source.dispatchEvent(new Event("change", { bubbles: true }))
	})
	const algorithm = host.querySelector<HTMLSelectElement>('select[name="algorithm"]')
	expect(algorithm?.value).toBe("HS256")
	expect([...(algorithm?.options ?? [])].map((option) => option.value)).toEqual(["HS256", "HS384", "HS512"])
	expect(host.querySelector('input[name="jwks_url"]')).toBeNull()
	const secret = ` ${"s".repeat(62)} `
	change("shared_secret", secret)
	select("webhook_protocol", "standard")
	change("webhook_secret", btoa("w".repeat(32)))
	await submit()
	expect($settings.get()?.auth).toMatchObject({
		provider: "custom",
		key_source: "shared_secret",
		algorithm: "HS256",
		shared_secret: secret,
	})
	await act(async () => {
		source.value = "public_key"
		source.dispatchEvent(new Event("change", { bubbles: true }))
	})
	expect(algorithm?.value).toBe("RS256")
	expect([...(algorithm?.options ?? [])].map((option) => option.value)).toEqual(["RS256", "ES256"])
	expect(host.querySelector('input[name="shared_secret"]')).toBeNull()
})

test.each(["clerk", "kinde", "auth0", "supabase"] as const)(
	"%s preset saves its fields without exposing custom key inputs",
	async (provider) => {
		const card = host.querySelector<HTMLInputElement>(`input[name="identity-provider"][value="${provider}"]`)
		if (!card) throw Error(`Missing ${provider} provider`)
		act(() => card.click())
		change("issuer", "https://auth.example.com")
		if (provider !== "kinde") change("webhook_secret", "w".repeat(64))
		expect(host.querySelector('input[name="jwks_url"]')).toBeNull()
		expect(host.querySelector('input[name="shared_secret"]')).toBeNull()
		if (provider === "clerk") change("authorized_parties", "https://store.example.com")
		else expect(host.querySelector('textarea[name="authorized_parties"]')).toBeNull()
		if (provider === "kinde") change("audience", "wordpress")
		if (provider === "auth0") {
			change("audience", "wordpress")
			change("email_claim", "https://store.example.com/email")
			change("email_verified_claim", "https://store.example.com/email_verified")
		} else if (provider === "supabase") {
			const algorithm = host.querySelector<HTMLSelectElement>('select[name="algorithm"]')
			expect(algorithm?.value).toBe("ES256")
			expect([...(algorithm?.options ?? [])].map((option) => option.value)).toEqual(["ES256", "RS256"])
			expect(host.querySelector('input[name="audience"]')).toBeNull()
		}
		await submit()
		expect(apiFetch).toHaveBeenCalledTimes(1)
		expect($settings.get()?.auth).toMatchObject({ provider, algorithm: provider === "supabase" ? "ES256" : "RS256" })
	},
)

test("switching from a shared-secret configuration to a preset keeps the key source and algorithm compatible", () => {
	const selectProvider = (value: string) => {
		const card = host.querySelector<HTMLInputElement>(`input[name="identity-provider"][value="${value}"]`)
		if (!card) throw Error(`Missing ${value} provider`)
		act(() => card.click())
	}
	selectProvider("custom")
	const source = host.querySelector<HTMLSelectElement>('select[name="key_source"]')
	if (!source) throw Error("Missing verification key source")
	act(() => {
		source.value = "shared_secret"
		source.dispatchEvent(new Event("change", { bubbles: true }))
	})
	selectProvider("supabase")
	selectProvider("custom")
	expect(host.querySelector<HTMLSelectElement>('select[name="key_source"]')?.value).toBe("jwks")
	expect(host.querySelector<HTMLSelectElement>('select[name="algorithm"]')?.value).toBe("ES256")
})

test("provider webhook controls show the provider URL and save a separate secret", async () => {
	const card = host.querySelector<HTMLInputElement>('input[name="identity-provider"][value="clerk"]')
	if (!card) throw Error("Missing Clerk provider")
	act(() => card.click())
	expect(host.querySelector<HTMLInputElement>("#auth-webhook-url")?.value).toBe("/wp-json/kizlo/v1/auth/webhooks/clerk")
	await submit()
	expect(apiFetch).not.toHaveBeenCalled()
	change("webhook_secret", `whsec_${btoa("s".repeat(32))}`)
	await submit()
	expect($settings.get()?.auth).toMatchObject({
		webhook_secret: `whsec_${btoa("s".repeat(32))}`,
		shared_secret: "",
	})
	const next = host.querySelector<HTMLInputElement>('input[name="identity-provider"][value="auth0"]')
	if (!next) throw Error("Missing Auth0 provider")
	act(() => next.click())
	expect(host.querySelector('input[name="webhook_enabled"]')).toBeNull()
	await submit()
	expect(apiFetch).toHaveBeenCalledTimes(1)
	change("webhook_secret", "a".repeat(64))
	await submit()
	expect($settings.get()?.auth).toMatchObject({ provider: "auth0", webhook_secret: "a".repeat(64) })
	expect(JSON.parse(String(vi.mocked(apiFetch).mock.calls[1]?.[0]?.body))).not.toHaveProperty("webhook_enabled")
})

test("custom webhooks require an explicit protocol and expose matching HMAC options", async () => {
	const card = host.querySelector<HTMLInputElement>('input[name="identity-provider"][value="custom"]')
	if (!card) throw Error("Missing JWT provider")
	act(() => card.click())
	expect(host.querySelector<HTMLSelectElement>('select[name="webhook_protocol"]')?.value).toBe("")
	await submit()
	expect(apiFetch).not.toHaveBeenCalled()
	select("webhook_protocol", "hmac")
	select("webhook_hmac_algorithm", "sha512")
	select("webhook_signature_encoding", "base64")
	change("webhook_signature_header", "x-provider-signature")
	change("webhook_signature_prefix", "sha512=")
	change("webhook_event_type_claim", "event.name")
	change("webhook_secret", "k".repeat(64))
	await submit()
	expect($settings.get()?.auth).toMatchObject({
		webhook_protocol: "hmac",
		webhook_hmac_algorithm: "sha512",
		webhook_signature_encoding: "base64",
		webhook_signature_header: "x-provider-signature",
		webhook_signature_prefix: "sha512=",
		webhook_event_type_claim: "event.name",
	})
})

test("webhook JWT key source and algorithm stay separate from session settings", async () => {
	const card = host.querySelector<HTMLInputElement>('input[name="identity-provider"][value="custom"]')
	if (!card) throw Error("Missing JWT provider")
	act(() => card.click())
	select("webhook_protocol", "jwt")
	expect(host.querySelector('input[name="webhook_secret"]')).toBeNull()
	change("webhook_issuer", "https://hooks.example.com")
	change("webhook_audience", "webhook-api")
	change("webhook_jwks_url", "https://hooks.example.com/keys")
	await submit()
	expect($settings.get()?.auth).toMatchObject({
		webhook_protocol: "jwt",
		webhook_key_source: "jwks",
		webhook_event_time_claim: "iat",
		webhook_secret: "",
	})
	select("webhook_key_source", "shared_secret")
	expect(host.querySelector<HTMLSelectElement>('select[name="webhook_algorithm"]')?.value).toBe("HS256")
	expect(host.querySelector<HTMLSelectElement>('select[name="key_source"]')?.value).toBe("jwks")
	expect(host.querySelector<HTMLSelectElement>('select[name="algorithm"]')?.value).toBe("RS256")
	change("webhook_secret", "k".repeat(64))
	await submit()
	expect(apiFetch).toHaveBeenCalledTimes(2)
	expect($settings.get()?.auth).toMatchObject({ webhook_algorithm: "HS256", algorithm: "RS256" })
})

test("webhook copy button copies the displayed URL without submitting settings", async () => {
	const writeText = vi.fn().mockResolvedValue(undefined)
	const originalNavigator = navigator
	vi.stubGlobal("navigator", { clipboard: { writeText } })
	try {
		await act(async () => {
			$settings.set({ ...$settings.get(), auth_webhook_base_url: "https://cms.example.com/wp-json/kizlo/v1/auth/webhooks/" } as Settings)
		})
		const card = host.querySelector<HTMLInputElement>('input[name="identity-provider"][value="custom"]')
		if (!card) throw Error("Missing JWT provider")
		act(() => card.click())
		const webhookInput = host.querySelector<HTMLInputElement>("#auth-webhook-url")
		expect(webhookInput?.readOnly).toBe(true)
		expect(webhookInput?.value).toBe("https://cms.example.com/wp-json/kizlo/v1/auth/webhooks/custom")
		await act(async () => clickButton("Copy webhook URL"))
		expect(writeText).toHaveBeenCalledWith("https://cms.example.com/wp-json/kizlo/v1/auth/webhooks/custom")
		expect(host.querySelector('button[aria-label="Webhook URL copied"]')).toBeTruthy()
		expect(host.textContent).not.toContain("Configure this required webhook")
		expect(apiFetch).not.toHaveBeenCalled()
	} finally {
		vi.stubGlobal("navigator", originalNavigator)
	}
})

test("manual Clerk configuration saves the session rules and Svix header names", async () => {
	const card = host.querySelector<HTMLInputElement>('input[name="identity-provider"][value="custom"]')
	if (!card) throw Error("Missing JWT provider")
	act(() => card.click())
	change("issuer", "https://tenant.clerk.accounts.dev")
	change("jwks_url", "https://tenant.clerk.accounts.dev/.well-known/jwks.json")
	change("authorized_parties", "https://store.example.com")
	const rules = [
		{ claim: "sid", operator: "nonempty_string" },
		{ claim: "sts", operator: "not_equals", value: "pending" },
	]
	change("required_claims", JSON.stringify(rules))
	select("webhook_protocol", "standard")
	change("webhook_message_id_header", "svix-id")
	change("webhook_timestamp_header", "svix-timestamp")
	change("webhook_standard_signature_header", "svix-signature")
	change("webhook_secret", btoa("w".repeat(32)))
	await submit()
	expect($settings.get()?.auth).toMatchObject({
		provider: "custom",
		algorithm: "RS256",
		key_source: "jwks",
		issuer: "https://tenant.clerk.accounts.dev",
		jwks_url: "https://tenant.clerk.accounts.dev/.well-known/jwks.json",
		authorized_parties: ["https://store.example.com"],
		required_claims: rules,
		webhook_protocol: "standard",
		webhook_message_id_header: "svix-id",
		webhook_timestamp_header: "svix-timestamp",
		webhook_standard_signature_header: "svix-signature",
	})
})

test("manual JWT can use Kinde-style signed events without session-only JWT claims", async () => {
	const card = host.querySelector<HTMLInputElement>('input[name="identity-provider"][value="custom"]')
	if (!card) throw Error("Missing JWT provider")
	act(() => card.click())
	select("webhook_protocol", "jwt")
	for (const name of ["webhook_verify_issuer", "webhook_verify_audience", "webhook_require_expiration"]) {
		const checkbox = host.querySelector<HTMLInputElement | HTMLTextAreaElement>(`input[name="${name}"], textarea[name="${name}"]`)
		if (!checkbox) throw Error(`Missing switch ${name}`)
		act(() => checkbox.click())
	}
	change("webhook_jwks_url", "https://tenant.kinde.com/.well-known/jwks")
	change("webhook_event_id_claim", "event_id")
	change("webhook_event_subject_claim", "data.user.id")
	change("webhook_event_time_claim", "event_timestamp")
	change("webhook_event_time_fallback_claim", "timestamp")
	change("webhook_timestamp_claim", "timestamp")
	select("webhook_timestamp_format", "iso8601")
	await submit()
	expect($settings.get()?.auth).toMatchObject({
		provider: "custom",
		webhook_protocol: "jwt",
		webhook_verify_issuer: false,
		webhook_verify_audience: false,
		webhook_require_expiration: false,
		webhook_timestamp_claim: "timestamp",
		webhook_event_time_claim: "event_timestamp",
		webhook_event_time_fallback_claim: "timestamp",
		webhook_timestamp_format: "iso8601",
	})
})

test("manual webhook event mappings and data filtering save independently of the preset name", async () => {
	const card = host.querySelector<HTMLInputElement>('input[name="identity-provider"][value="custom"]')
	if (!card) throw Error("Missing JWT provider")
	act(() => card.click())
	select("webhook_protocol", "header")
	select("webhook_event_id_source", "body_hash")
	expect(host.querySelector('input[name="webhook_event_id_claim"]')).toBeNull()
	change("webhook_secret", "s".repeat(64))
	change("webhook_event_data_claim", "")
	change("webhook_required_claims", JSON.stringify([{ claim: "table", operator: "equals", value: "users" }]))
	change("webhook_event_data_fields", "record.id\nold_record.id\nrecord.email")
	clickButton("Add event mapping")
	change("webhook_event_types.0.from", "DELETE")
	change("webhook_event_types.0.to", "user.deleted")
	change("webhook_event_types.0.subject_claim", "old_record.id")
	change("webhook_event_types.0.time_claim", "old_record.updated_at")
	await submit()
	expect($settings.get()?.auth).toMatchObject({
		provider: "custom",
		webhook_event_id_source: "body_hash",
		webhook_required_claims: [{ claim: "table", operator: "equals", value: "users" }],
		webhook_event_data_fields: ["record.id", "old_record.id", "record.email"],
		webhook_event_types: [{ from: "DELETE", to: "user.deleted", subject_claim: "old_record.id", time_claim: "old_record.updated_at" }],
	})
	clickButton("Remove event mapping 1")
	await submit()
	expect($settings.get()?.auth?.webhook_event_types).toEqual([])
})

test("a saved preset fills the manual fields when switching to JWT", async () => {
	vi.mocked(apiFetch).mockResolvedValueOnce({
		...$settings.get()?.auth,
		provider: "kinde",
		issuer: "https://tenant.kinde.com",
		jwks_url: "https://tenant.kinde.com/.well-known/jwks",
		audience: "wordpress",
		audience_required: true,
		required_claims: [{ claim: "gty", operator: "not_contains", value: "client_credentials" }],
		webhook_protocol: "jwt",
		webhook_jwks_url: "https://tenant.kinde.com/.well-known/jwks",
		webhook_verify_issuer: false,
		webhook_verify_audience: false,
		webhook_require_expiration: false,
		webhook_timestamp_claim: "timestamp",
		webhook_timestamp_format: "iso8601",
		webhook_max_age: 259200,
		webhook_event_id_claim: "event_id",
		webhook_event_subject_claim: "data.user.id",
		webhook_event_time_claim: "event_timestamp",
		webhook_event_time_fallback_claim: "timestamp",
	})
	const kinde = host.querySelector<HTMLInputElement>('input[name="identity-provider"][value="kinde"]')
	if (!kinde) throw Error("Missing Kinde provider")
	act(() => kinde.click())
	change("issuer", "https://tenant.kinde.com")
	change("audience", "wordpress")
	await submit()
	const manual = host.querySelector<HTMLInputElement>('input[name="identity-provider"][value="custom"]')
	if (!manual) throw Error("Missing JWT provider")
	act(() => manual.click())
	expect(host.querySelector<HTMLSelectElement>('select[name="webhook_protocol"]')?.value).toBe("jwt")
	expect(host.querySelector<HTMLInputElement>('input[name="webhook_jwks_url"]')?.value).toBe("https://tenant.kinde.com/.well-known/jwks")
	expect(host.querySelector<HTMLInputElement>('input[name="webhook_max_age"]')?.value).toBe("259200")
	expect(host.querySelector('input[name="webhook_secret"]')).toBeNull()
	await submit()
	expect($settings.get()?.auth).toMatchObject({
		provider: "custom",
		webhook_protocol: "jwt",
		webhook_max_age: 259200,
		webhook_verify_audience: false,
	})
})
