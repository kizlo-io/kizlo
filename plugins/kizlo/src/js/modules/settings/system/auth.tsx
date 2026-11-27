import { zodResolver } from "@hookform/resolvers/zod"
import type { AuthSettings } from "@kizlo/shared"
import { CheckIcon, CopyIcon, PlusIcon, ProhibitIcon, TrashIcon } from "@phosphor-icons/react"
import { useEffect } from "react"
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form"
import z from "zod"
import {
	FieldError,
	NumberInputField,
	PasswordInputField,
	SelectField,
	SwitchField,
	TextareaInputField,
	TextInputField,
} from "@/shared/components/fields"
import { SettingsForm, SettingsSection } from "@/shared/components/settings"
import { Button } from "@/shared/components/ui/button"
import { FieldLabel } from "@/shared/components/ui/field-label"
import { RadioCards } from "@/shared/components/ui/radio"
import { useClipboard } from "@/shared/hooks/use-clipboard"
import { sectionsFor } from "@/shared/lib/nav"
import { useSettings, useSettingsForm } from "@/shared/lib/settings"
import { CaptchaSettingsSection, useCaptchaSettingsForm } from "./captcha"
import { CustomWebhookSettings, customWebhookDefaults, customWebhookSchema } from "./custom-webhook"
import auth0Logo from "./provider-logos/auth0.svg"
import clerkLogo from "./provider-logos/clerk.svg"
import jwtLogo from "./provider-logos/jsonwebtokens.svg"
import kindeLogo from "./provider-logos/kinde.svg"
import supabaseLogo from "./provider-logos/supabase.svg"

const S = sectionsFor("system/auth")
const providers = [
	{ value: "disabled", label: "Disabled", desc: "Keep identity provider authentication turned off.", icon: ProhibitIcon },
	{ value: "clerk", label: "Clerk", desc: "Verify sessions from your Clerk instance.", logo: clerkLogo },
	{ value: "kinde", label: "Kinde", desc: "Verify access tokens from your Kinde domain.", logo: kindeLogo },
	{ value: "auth0", label: "Auth0", desc: "Verify user access tokens for your Auth0 API.", logo: auth0Logo },
	{ value: "supabase", label: "Supabase", desc: "Verify user sessions from your Supabase project.", logo: supabaseLogo },
	{ value: "custom", label: "JWT", desc: "Configure token verification with your provider’s keys and algorithm.", logo: jwtLogo },
]
const lines = z.string().transform((value) =>
	value
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter(Boolean),
)
const schema = z
	.object({
		...customWebhookSchema.shape,
		provider: z.enum(["disabled", "clerk", "kinde", "auth0", "supabase", "custom"]),
		issuer: z.string().trim(),
		key_source: z.enum(["jwks", "public_key", "shared_secret"]),
		jwks_url: z.string().trim(),
		public_key: z.string().trim(),
		shared_secret: z.string(),
		algorithm: z.enum(["RS256", "ES256", "HS256", "HS384", "HS512"]),
		audience: z.string().trim(),
		audience_required: z.boolean(),
		authorized_parties_required: z.boolean(),
		untrusted_claim_prefixes: lines,
		authorized_parties: lines,
		allowed_origins: z.array(z.object({ origin: z.string().trim() })).transform((rows) => rows.map((row) => row.origin).filter(Boolean)),
		clock_tolerance: z.number().int().min(0).max(60),
		subject_claim: z.string(),
		email_claim: z.string(),
		email_verified_claim: z.string(),
		first_name_claim: z.string(),
		last_name_claim: z.string(),
		webhook_secret: z.string(),
		required_claims: z.string().transform((value, context): AuthSettings["required_claims"] => {
			try {
				const rules = JSON.parse(value)
				if (Array.isArray(rules)) return rules
			} catch {}
			context.addIssue({ code: "custom", message: "Enter a JSON array of claim requirements." })
			return z.NEVER
		}),
	})
	.superRefine((value, context) => {
		if (value.provider === "custom" && !value.webhook_protocol) {
			context.addIssue({ code: "custom", path: ["webhook_protocol"], message: "Choose a webhook verification protocol." })
		}
		const needsSecret =
			value.provider !== "disabled" &&
			value.provider !== "kinde" &&
			!(
				value.provider === "custom" &&
				(!value.webhook_protocol || (value.webhook_protocol === "jwt" && value.webhook_key_source !== "shared_secret"))
			)
		if (needsSecret && !value.webhook_secret.trim()) {
			context.addIssue({ code: "custom", path: ["webhook_secret"], message: "Enter the required webhook secret." })
		}
	})

export type AuthFormInput = z.input<typeof schema>

function authFormDefaults(saved?: AuthSettings): AuthFormInput {
	return {
		...customWebhookDefaults(saved),
		provider: saved?.provider ?? "disabled",
		issuer: saved?.issuer ?? "",
		key_source: saved?.key_source ?? "jwks",
		jwks_url: saved?.jwks_url ?? "",
		public_key: saved?.public_key ?? "",
		shared_secret: saved?.shared_secret ?? "",
		algorithm: saved?.algorithm ?? "RS256",
		audience: saved?.audience ?? "",
		audience_required: saved?.audience_required ?? false,
		authorized_parties_required: saved?.authorized_parties_required ?? false,
		untrusted_claim_prefixes: saved?.untrusted_claim_prefixes?.join("\n") ?? "",
		authorized_parties: saved?.authorized_parties.join("\n") ?? "",
		allowed_origins: saved?.allowed_origins.length ? saved.allowed_origins.map((origin) => ({ origin })) : [{ origin: "" }],
		clock_tolerance: saved?.clock_tolerance ?? 5,
		subject_claim: saved?.subject_claim ?? "sub",
		email_claim: saved?.email_claim ?? "email",
		email_verified_claim: saved?.email_verified_claim ?? "email_verified",
		first_name_claim: saved?.first_name_claim ?? "given_name",
		last_name_claim: saved?.last_name_claim ?? "family_name",
		webhook_secret: saved?.webhook_secret ?? "",
		required_claims: JSON.stringify(saved?.required_claims ?? [], null, 2),
	}
}

export function AuthSettingsPage() {
	const { settings } = useSettings()
	const saved = settings?.auth
	const form = useForm<z.input<typeof schema>, unknown, AuthSettings>({
		resolver: zodResolver(schema),
		defaultValues: authFormDefaults(saved),
	})
	const origins = useFieldArray({ control: form.control, name: "allowed_origins" })
	const provider = useWatch({ control: form.control, name: "provider" })
	const keySource = useWatch({ control: form.control, name: "key_source" })
	const algorithm = useWatch({ control: form.control, name: "algorithm" })
	const sharedSecret = keySource === "shared_secret"
	const custom = provider === "custom"
	const { copy, copied } = useClipboard()
	const webhookUrl = settings?.auth_webhook_base_url
		? `${settings.auth_webhook_base_url}${provider}`
		: `/wp-json/kizlo/v1/auth/webhooks/${provider}`
	const captchaForm = useCaptchaSettingsForm()
	const auth = useSettingsForm("auth", form)
	const captcha = useSettingsForm("captcha", captchaForm)
	useEffect(() => {
		if (saved && !auth.isDirty) form.reset(authFormDefaults(saved))
	}, [saved, auth.isDirty, form])

	return (
		<SettingsForm
			isLoading={auth.isLoading || captcha.isLoading}
			isDirty={auth.isDirty || captcha.isDirty}
			onSubmit={async (event) => {
				event.preventDefault()
				if (auth.isDirty) await auth.onSubmit()
				if (captcha.isDirty) await captcha.onSubmit()
			}}
			onCancel={() => {
				auth.onCancel()
				captcha.onCancel()
			}}
		>
			<SettingsSection {...S("provider")}>
				<Controller
					control={form.control}
					name="provider"
					render={({ field, fieldState }) => (
						<div role="radiogroup" aria-label="Identity provider">
							<RadioCards
								name="identity-provider"
								options={providers}
								value={field.value}
								onChange={(value) => {
									const keepPreset = value === "custom" && field.value !== "disabled" && field.value !== "custom" && !auth.isDirty
									if (!keepPreset) {
										form.setValue("webhook_secret", "", { shouldDirty: true })
										form.setValue("webhook_protocol", "", { shouldDirty: true })
									}
									field.onChange(value)
									if (value !== "custom" && value !== "disabled") {
										form.setValue("key_source", "jwks", { shouldDirty: true })
										form.setValue("algorithm", value === "supabase" ? "ES256" : "RS256", { shouldDirty: true })
									}
								}}
							/>
							<FieldError message={fieldState.error?.message} />
						</div>
					)}
				/>
				{provider !== "disabled" && (
					<TextInputField
						control={form.control}
						name="issuer"
						label={provider === "supabase" ? "Project URL or Auth issuer URL" : "Issuer URL"}
						placeholder={provider === "supabase" ? "https://project.supabase.co" : "https://auth.example.com"}
						description={
							provider === "supabase"
								? "Copy your project's HTTPS URL or its Auth issuer ending in /auth/v1. The preset fills the verification endpoints."
								: "Use the HTTPS issuer from your provider's token settings. It must match the signed iss claim, including any trailing slash."
						}
					/>
				)}
				{provider !== "disabled" && (
					<>
						{custom && (
							<>
								<SelectField
									control={form.control}
									name="key_source"
									label="Verification key source"
									description="Choose JWKS for provider-hosted public keys, PEM for a fixed public key, or a shared secret for HMAC-signed tokens."
									options={[
										{ value: "jwks", label: "JWKS URL (JSON Web Key Set)" },
										{ value: "public_key", label: "Public key (PEM)" },
										{ value: "shared_secret", label: "Shared secret (HMAC)" },
									]}
									onValueChange={(source) => {
										const hmac = source === "shared_secret"
										if (hmac !== form.getValues("algorithm").startsWith("HS")) {
											form.setValue("algorithm", hmac ? "HS256" : "RS256", { shouldDirty: true })
										}
									}}
								/>
								{sharedSecret ? (
									<PasswordInputField
										control={form.control}
										name="shared_secret"
										label="Signing secret"
										description={`Use your provider’s exact signing secret, at least ${algorithm === "HS512" ? 64 : algorithm === "HS384" ? 48 : 32} bytes. Keep it in WordPress; never include it in frontend code.`}
									/>
								) : keySource === "jwks" ? (
									<TextInputField
										control={form.control}
										name="jwks_url"
										label="JWKS URL"
										description="Copy the HTTPS JSON Web Key Set endpoint from your provider. WordPress uses it to fetch public signing keys and their updates."
									/>
								) : (
									<TextareaInputField
										control={form.control}
										name="public_key"
										label="PEM public key"
										description="Paste the complete public key, including its BEGIN and END lines. Update this value when the provider rotates the key."
									/>
								)}
								<SelectField
									control={form.control}
									name="algorithm"
									label="Signing algorithm (alg)"
									description="Choose the algorithm your provider uses to sign tokens. The token must match this setting."
									options={
										sharedSecret
											? [
													{ value: "HS256", label: "HS256" },
													{ value: "HS384", label: "HS384" },
													{ value: "HS512", label: "HS512" },
												]
											: [
													{ value: "RS256", label: "RS256" },
													{ value: "ES256", label: "ES256" },
												]
									}
								/>
							</>
						)}
						{provider === "supabase" && (
							<SelectField
								control={form.control}
								name="algorithm"
								label="Signing algorithm (alg)"
								description="Match your project’s active asymmetric signing key."
								options={[
									{ value: "ES256", label: "ES256" },
									{ value: "RS256", label: "RS256" },
								]}
							/>
						)}
						{(custom || provider === "kinde" || provider === "auth0") && (
							<TextInputField
								control={form.control}
								name="audience"
								label="API audience"
								description="Enter the API identifier configured at your provider. Tokens must include this exact value in their signed aud claim. A blank value skips this check unless audience configuration is required."
							/>
						)}
						{(custom || provider === "clerk") && (
							<TextareaInputField
								control={form.control}
								name="authorized_parties"
								label="Authorized parties"
								description="Enter the origins of frontend apps allowed to obtain tokens, one per line, such as https://store.example.com. Tokens must have a matching signed azp claim."
							/>
						)}

						{custom && (
							<>
								<SwitchField
									control={form.control}
									name="audience_required"
									label="Require API audience configuration"
									descMode="tooltip"
									description="Prevent saving without an API audience. A filled audience is checked on every token even when this switch is off."
								/>
								<SwitchField
									control={form.control}
									name="authorized_parties_required"
									label="Require authorized parties configuration"
									descMode="tooltip"
									description="Prevent saving without authorized parties. A nonempty list is checked against every token’s azp claim even when this switch is off."
								/>
								<TextareaInputField
									control={form.control}
									name="untrusted_claim_prefixes"
									label="Untrusted claim prefixes"
									description="List paths containing user-editable data, one per line, such as user_metadata. Email and email-verification mappings into these paths are rejected."
								/>
							</>
						)}
						{custom && (
							<NumberInputField
								control={form.control}
								name="clock_tolerance"
								label="Clock tolerance (seconds)"
								description="Allow 0-60 seconds for clock differences when checking token expiration, not-before and issued-at times. Default: 5 seconds."
							/>
						)}
						{custom && (
							<TextInputField
								control={form.control}
								name="subject_claim"
								label="User ID claim"
								description="Path to the provider’s stable user identifier in the signed token, usually sub. Nested paths such as user.id are supported."
							/>
						)}
						<TextInputField
							control={form.control}
							name="email_claim"
							label="Email claim"
							description={
								provider === "auth0"
									? "Use the claim added by your Auth0 Action, such as https://store.example.com/email."
									: "Path to the user’s email in the signed token, such as email or profile.email. Use a claim controlled by your identity provider."
							}
						/>
						<TextInputField
							control={form.control}
							name="email_verified_claim"
							label="Email verification claim"
							description={
								provider === "supabase"
									? "Use a trusted claim added by your access token hook from the account’s confirmed email status. Editable user metadata is not accepted."
									: "Path to a trusted email-verification flag in the signed token. It must be boolean true to find or create a customer by email; unverified sessions may use permitted guest flows."
							}
						/>
						{custom && (
							<>
								<TextInputField
									control={form.control}
									name="first_name_claim"
									label="First name claim"
									description="Path to the given name in the signed token, such as given_name or profile.first_name. A missing claim leaves this name unset."
								/>
								<TextInputField
									control={form.control}
									name="last_name_claim"
									label="Last name claim"
									description="Path to the family name in the signed token, such as family_name or profile.last_name. A missing claim leaves this name unset."
								/>
								<TextareaInputField
									control={form.control}
									name="required_claims"
									label="Additional claim requirements"
									description={
										'Extra checks every session token must pass. Use [] for none. JSON example: [{"claim":"scope","operator":"contains","value":"storefront"}]. Supported operators: present, nonempty_string, equals, not_equals, one_of, contains, not_contains, not_ends_with.'
									}
								/>
							</>
						)}
						<div className="flex flex-col gap-4">
							<div>
								<label htmlFor="auth-webhook-url" className="mb-2 block font-medium text-sm">
									<FieldLabel
										label="Webhook URL"
										desc="After saving, register this URL as the webhook destination in your provider's dashboard. Selecting JWT uses the custom endpoint."
									/>
								</label>
								<div className="flex items-center gap-2">
									<input
										id="auth-webhook-url"
										type="text"
										value={webhookUrl}
										readOnly
										className="components-text-control__input is-next-40px-default-size min-w-0 flex-1"
									/>
									<Button
										type="button"
										variant="secondary"
										aria-label={copied ? "Webhook URL copied" : "Copy webhook URL"}
										title={copied ? "Copied" : "Copy webhook URL"}
										onClick={() => copy(webhookUrl)}
									>
										{copied ? <CheckIcon aria-hidden="true" /> : <CopyIcon aria-hidden="true" />}
									</Button>
								</div>
							</div>
							{custom && <CustomWebhookSettings form={form} />}
							{!custom && provider !== "kinde" && (
								<PasswordInputField
									control={form.control}
									name="webhook_secret"
									label={provider === "clerk" || custom ? "Webhook signing secret" : "Webhook bearer secret"}
									description={
										provider === "clerk" || custom
											? "Copy the whsec_ signing secret from this endpoint in Clerk’s webhook dashboard. It is separate from session signing keys."
											: "Configure the same dedicated secret of at least 32 characters as Bearer authorization in your provider’s webhook."
									}
								/>
							)}
							{provider === "kinde" && (
								<p className="m-0 text-neutral-500 text-sm">Webhook JWTs are verified with your Kinde issuer’s public signing keys.</p>
							)}
						</div>
					</>
				)}
			</SettingsSection>
			<SettingsSection {...S("allowed-origins")}>
				<div className="flex min-w-0 flex-col gap-3">
					{origins.fields.map((row, index) => (
						<div key={row.id} className="flex items-end gap-2">
							<div className="min-w-0 flex-1">
								<TextInputField
									control={form.control}
									name={`allowed_origins.${index}.origin`}
									label={`Origin ${index + 1}`}
									placeholder="https://store.example.com"
								/>
							</div>
							<Button type="button" variant="ghost" onClick={() => origins.remove(index)} aria-label={`Remove origin ${index + 1}`}>
								<TrashIcon />
							</Button>
						</div>
					))}
					<Button type="button" variant="secondary" size="sm" onClick={() => origins.append({ origin: "" })}>
						<PlusIcon />
						Add origin
					</Button>
				</div>
			</SettingsSection>
			<CaptchaSettingsSection form={captchaForm} />
		</SettingsForm>
	)
}
