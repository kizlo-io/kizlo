import type { AuthSettings } from "@kizlo/shared"
import { PlusIcon, TrashIcon } from "@phosphor-icons/react"
import { type UseFormReturn, useFieldArray, useWatch } from "react-hook-form"
import z from "zod"
import {
	NumberInputField,
	PasswordInputField,
	SelectField,
	SwitchField,
	TextareaInputField,
	TextInputField,
} from "@/shared/components/fields"
import { Button } from "@/shared/components/ui/button"
import type { AuthFormInput } from "./auth"

export const customWebhookSchema = z.object({
	webhook_verify_issuer: z.boolean(),
	webhook_verify_audience: z.boolean(),
	webhook_require_expiration: z.boolean(),
	webhook_clock_tolerance: z.number().int().min(0).max(60),
	webhook_timestamp_claim: z.string().trim(),
	webhook_required_claims: z.string().transform((value, context): AuthSettings["required_claims"] => {
		try {
			const rules = JSON.parse(value)
			if (Array.isArray(rules)) return rules
		} catch {}
		context.addIssue({ code: "custom", message: "Enter a JSON array of claim requirements." })
		return z.NEVER
	}),
	webhook_event_id_source: z.enum(["payload", "body_hash"]),
	webhook_event_types: z.array(
		z
			.object({
				from: z.string().trim().min(1),
				to: z.string().trim().min(1),
				subject_claim: z.string().trim(),
				time_claim: z.string().trim(),
			})
			.transform(({ from, to, subject_claim, time_claim }) => ({
				from,
				to,
				...(subject_claim ? { subject_claim } : {}),
				...(time_claim ? { time_claim } : {}),
			})),
	),
	webhook_event_data_fields: z.string().transform((value) =>
		value
			.split(/\r?\n/)
			.map((line) => line.trim())
			.filter(Boolean),
	),
	webhook_event_time_fallback_claim: z.string().trim(),
	webhook_protocol: z.enum(["", "standard", "hmac", "jwt", "header"]),
	webhook_message_id_header: z.string().trim(),
	webhook_timestamp_header: z.string().trim(),
	webhook_standard_signature_header: z.string().trim(),
	webhook_hmac_algorithm: z.enum(["sha256", "sha384", "sha512"]),
	webhook_signature_header: z.string().trim(),
	webhook_signature_encoding: z.enum(["hex", "base64"]),
	webhook_signature_prefix: z.string(),
	webhook_secret_encoding: z.enum(["raw", "base64"]),
	webhook_token_header: z.string().trim(),
	webhook_token_prefix: z.string(),
	webhook_key_source: z.enum(["jwks", "public_key", "shared_secret"]),
	webhook_algorithm: z.enum(["RS256", "ES256", "HS256", "HS384", "HS512"]),
	webhook_jwks_url: z.string().trim(),
	webhook_public_key: z.string().trim(),
	webhook_issuer: z.string().trim(),
	webhook_audience: z.string().trim(),
	webhook_event_id_claim: z.string().trim(),
	webhook_event_type_claim: z.string().trim(),
	webhook_event_data_claim: z.string().trim(),
	webhook_event_subject_claim: z.string().trim(),
	webhook_event_time_claim: z.string().trim(),
	webhook_timestamp_format: z.enum(["unix", "iso8601"]),
	webhook_max_age: z.number().int().min(60).max(259200),
})

export function customWebhookDefaults(saved?: AuthSettings): z.input<typeof customWebhookSchema> {
	return {
		webhook_verify_issuer: saved?.webhook_verify_issuer ?? true,
		webhook_verify_audience: saved?.webhook_verify_audience ?? true,
		webhook_require_expiration: saved?.webhook_require_expiration ?? true,
		webhook_clock_tolerance: saved?.webhook_clock_tolerance ?? 5,
		webhook_timestamp_claim: saved?.webhook_timestamp_claim ?? "",
		webhook_required_claims: JSON.stringify(saved?.webhook_required_claims ?? [], null, 2),
		webhook_event_id_source: saved?.webhook_event_id_source ?? "payload",
		webhook_event_types:
			saved?.webhook_event_types?.map((row) => ({ ...row, subject_claim: row.subject_claim ?? "", time_claim: row.time_claim ?? "" })) ??
			[],
		webhook_event_data_fields: saved?.webhook_event_data_fields?.join("\n") ?? "",
		webhook_event_time_fallback_claim: saved?.webhook_event_time_fallback_claim ?? "",
		webhook_protocol: saved?.webhook_protocol ?? "",
		webhook_message_id_header: saved?.webhook_message_id_header ?? "webhook-id",
		webhook_timestamp_header: saved?.webhook_timestamp_header ?? "webhook-timestamp",
		webhook_standard_signature_header: saved?.webhook_standard_signature_header ?? "webhook-signature",
		webhook_hmac_algorithm: saved?.webhook_hmac_algorithm ?? "sha256",
		webhook_signature_header: saved?.webhook_signature_header ?? "x-webhook-signature",
		webhook_signature_encoding: saved?.webhook_signature_encoding ?? "hex",
		webhook_signature_prefix: saved?.webhook_signature_prefix ?? "",
		webhook_secret_encoding: saved?.webhook_secret_encoding ?? "raw",
		webhook_token_header: saved?.webhook_token_header ?? "authorization",
		webhook_token_prefix: saved?.webhook_token_prefix ?? "Bearer ",
		webhook_key_source: saved?.webhook_key_source ?? "jwks",
		webhook_algorithm: saved?.webhook_algorithm ?? "RS256",
		webhook_jwks_url: saved?.webhook_jwks_url ?? "",
		webhook_public_key: saved?.webhook_public_key ?? "",
		webhook_issuer: saved?.webhook_issuer ?? "",
		webhook_audience: saved?.webhook_audience ?? "",
		webhook_event_id_claim: saved?.webhook_event_id_claim ?? "id",
		webhook_event_type_claim: saved?.webhook_event_type_claim ?? "type",
		webhook_event_data_claim: saved?.webhook_event_data_claim ?? "data",
		webhook_event_subject_claim: saved?.webhook_event_subject_claim ?? "data.id",
		webhook_event_time_claim: saved?.webhook_event_time_claim ?? "timestamp",
		webhook_timestamp_format: saved?.webhook_timestamp_format ?? "unix",
		webhook_max_age: saved?.webhook_max_age ?? 300,
	}
}

export function CustomWebhookSettings({ form }: { form: UseFormReturn<AuthFormInput, unknown, AuthSettings> }) {
	const { control } = form
	const protocol = useWatch({ control, name: "webhook_protocol" })
	const verifyIssuer = useWatch({ control, name: "webhook_verify_issuer" })
	const verifyAudience = useWatch({ control, name: "webhook_verify_audience" })
	const idSource = useWatch({ control, name: "webhook_event_id_source" })
	const eventTypes = useFieldArray({ control, name: "webhook_event_types" })
	const keySource = useWatch({ control, name: "webhook_key_source" })
	const signed = protocol === "hmac" || protocol === "jwt"
	const hmacKey = keySource === "shared_secret"
	return (
		<>
			<SelectField
				control={control}
				name="webhook_protocol"
				label="Webhook verification protocol"
				description="Choose your provider’s webhook format independently of its session tokens."
				options={[
					{ value: "", label: "Select a verification protocol" },
					{ value: "standard", label: "Standard Webhooks v1 (HMAC-SHA256)" },
					{ value: "hmac", label: "Raw-body HMAC" },
					{ value: "jwt", label: "Signed JWT" },
					{ value: "header", label: "Shared header token" },
				]}
				onValueChange={(value) => {
					form.setValue("webhook_secret", "", { shouldDirty: true })
					form.setValue("webhook_event_time_claim", value === "jwt" ? "iat" : "timestamp", { shouldDirty: true })
				}}
			/>
			{protocol === "standard" && (
				<>
					<TextInputField
						control={control}
						name="webhook_message_id_header"
						label="Message ID header"
						description="Header containing the signed message ID, such as webhook-id or svix-id. This ID is used to detect duplicate deliveries."
					/>
					<TextInputField
						control={control}
						name="webhook_timestamp_header"
						label="Delivery timestamp header"
						description="Header containing delivery time in Unix seconds, such as webhook-timestamp or svix-timestamp. Match the name documented by your provider."
					/>
					<TextInputField
						control={control}
						name="webhook_standard_signature_header"
						label="Signature header"
						description="Header containing the Standard Webhooks v1 signature, such as webhook-signature or svix-signature."
					/>
				</>
			)}
			{protocol === "hmac" && (
				<>
					<SelectField
						control={control}
						name="webhook_hmac_algorithm"
						description="Match the hash algorithm in your provider’s webhook documentation. SHA256, SHA384 and SHA512 require signing keys of at least 32, 48 and 64 decoded bytes respectively."
						label="Webhook HMAC algorithm"
						options={["sha256", "sha384", "sha512"].map((value) => ({ value, label: value.toUpperCase() }))}
					/>
					<TextInputField
						control={control}
						name="webhook_signature_header"
						label="Signature header"
						description="Header containing the HMAC signature of the raw body, such as x-webhook-signature. Copy the exact header name from your provider’s webhook documentation."
					/>
					<TextInputField
						control={control}
						name="webhook_signature_prefix"
						label="Signature prefix"
						description="Exact prefix before the encoded signature, such as sha256=. Leave blank for no prefix."
					/>
					<SelectField
						control={control}
						name="webhook_signature_encoding"
						description="Match how the provider encodes signature bytes in its header: lowercase hexadecimal or base64."
						label="Signature encoding"
						options={[
							{ value: "hex", label: "Lowercase hexadecimal" },
							{ value: "base64", label: "Base64" },
						]}
					/>
					<SelectField
						control={control}
						name="webhook_secret_encoding"
						description="Choose Base64 when the signing key must be decoded before calculating HMAC. Raw text uses the entered secret bytes unchanged."
						label="Signing secret encoding"
						options={[
							{ value: "raw", label: "Raw text" },
							{ value: "base64", label: "Base64" },
						]}
					/>
					<p className="m-0 text-neutral-500 text-sm">
						This protocol signs the exact raw JSON body. Timestamp-plus-body and other signing layouts require a provider adapter.
					</p>
				</>
			)}
			{protocol === "header" && (
				<>
					<TextInputField
						control={control}
						name="webhook_token_header"
						label="Authentication header"
						description="Header carrying the shared webhook credential, such as Authorization or X-Webhook-Token. Configure the same header at your provider."
					/>
					<TextInputField
						control={control}
						name="webhook_token_prefix"
						label="Authentication prefix"
						description="Use Bearer followed by a space for bearer authentication, or leave blank for a dedicated token header."
					/>
				</>
			)}
			{protocol === "jwt" && (
				<>
					<SwitchField
						control={control}
						name="webhook_verify_issuer"
						label="Verify webhook JWT issuer"
						descMode="tooltip"
						description="Require the signed iss claim to match the configured webhook issuer. Enable this when the provider includes an issuer in its webhook JWTs."
					/>
					{verifyIssuer && (
						<TextInputField
							control={control}
							name="webhook_issuer"
							label="Webhook JWT issuer"
							description="Exact HTTPS issuer expected in the webhook token’s iss claim. Use the issuer documented for webhook tokens, which can differ from session tokens."
						/>
					)}
					<SwitchField
						control={control}
						name="webhook_verify_audience"
						label="Verify webhook JWT audience"
						descMode="tooltip"
						description="Require the signed aud claim to include the configured webhook audience. Enable this when the provider issues webhook JWTs for a specific audience."
					/>
					<SwitchField
						control={control}
						name="webhook_require_expiration"
						descMode="tooltip"
						label="Require webhook JWT expiration"
						description="Reject webhook JWTs that omit exp. When exp is present, its value and expiration are always checked, even when this switch is off."
					/>
					<NumberInputField
						control={control}
						name="webhook_clock_tolerance"
						label="Webhook JWT clock tolerance (seconds)"
						description="Allow 0-60 seconds for clock differences when checking JWT expiration, not-before and issued-at times. Default: 5 seconds."
					/>
					{verifyAudience && (
						<TextInputField
							control={control}
							name="webhook_audience"
							label="Webhook JWT audience"
							description="Exact value expected in the webhook token’s aud claim. It can match a single value or an entry in an audience array. Use the audience documented by your provider."
						/>
					)}
					<SelectField
						control={control}
						name="webhook_key_source"
						description="Choose the public-key endpoint, fixed public key, or HMAC secret used to sign webhook JWTs. These keys are configured independently of session keys."
						label="Webhook verification key source"
						options={[
							{ value: "jwks", label: "JWKS URL" },
							{ value: "public_key", label: "Public key (PEM)" },
							{ value: "shared_secret", label: "Shared secret (HMAC)" },
						]}
						onValueChange={(value) => {
							if ((value === "shared_secret") !== form.getValues("webhook_algorithm").startsWith("HS"))
								form.setValue("webhook_algorithm", value === "shared_secret" ? "HS256" : "RS256", { shouldDirty: true })
						}}
					/>
					{keySource === "jwks" && (
						<TextInputField
							control={control}
							name="webhook_jwks_url"
							label="Webhook JWKS URL"
							description="HTTPS JSON Web Key Set endpoint publishing the webhook signing keys. WordPress fetches keys from this URL independently of session keys."
						/>
					)}
					{keySource === "public_key" && (
						<TextareaInputField
							control={control}
							name="webhook_public_key"
							label="Webhook PEM public key"
							description="Paste the complete PEM public key used to verify webhook JWTs, including its BEGIN and END lines. Update it when that key rotates."
						/>
					)}
					<SelectField
						control={control}
						name="webhook_algorithm"
						description="Match the alg used to sign webhook JWTs. Incoming tokens must use this exact algorithm and the selected verification key."
						label="Webhook JWT algorithm (alg)"
						options={(hmacKey ? ["HS256", "HS384", "HS512"] : ["RS256", "ES256"]).map((value) => ({ value, label: value }))}
					/>
				</>
			)}
			{protocol && (protocol !== "jwt" || hmacKey) && (
				<PasswordInputField
					control={control}
					name="webhook_secret"
					label={protocol === "header" ? "Webhook header secret" : "Webhook signing secret"}
					description={
						protocol === "standard"
							? "Copy the endpoint’s base64 signing secret from your provider, including whsec_ if supplied. Enter its matching message ID, timestamp and signature header names above."
							: protocol === "header"
								? "Use a dedicated 32-512 character secret without spaces. Configure the same secret, header and prefix at your provider."
								: protocol === "hmac"
									? "Enter the webhook signing key using the selected secret encoding. The required key length depends on the HMAC algorithm above."
									: "Enter the exact webhook JWT signing secret: at least 32 bytes for HS256, 48 for HS384, or 64 for HS512. Keep webhook and session signing keys separate."
					}
				/>
			)}
			{protocol && (
				<>
					{protocol !== "standard" && (
						<>
							<SelectField
								control={control}
								name="webhook_event_id_source"
								description="Prefer the provider’s unique event ID when available. A raw-body hash deduplicates only byte-for-byte identical bodies."
								label="Event ID source"
								options={[
									{ value: "payload", label: "Payload field" },
									{ value: "body_hash", label: "Raw body hash" },
								]}
							/>
							{idSource === "payload" && (
								<TextInputField
									control={control}
									name="webhook_event_id_claim"
									label="Event ID field"
									description="Path to an ID unique to this event and unchanged across retries, such as id or event_id. Used for duplicate detection."
								/>
							)}
						</>
					)}
					<TextInputField
						control={control}
						name="webhook_event_type_claim"
						label="Event type field"
						description="Path to the provider’s event name in the original payload, usually type or event.type. Event mappings can rename this value."
					/>
					<TextInputField
						control={control}
						name="webhook_event_data_claim"
						label="Event data field"
						description="Path to the object passed to event handlers as data, such as data or payload.user. Leave blank to use the complete event payload."
					/>
					<TextInputField
						control={control}
						name="webhook_event_subject_claim"
						label="Event user ID field"
						description="Path to the provider’s user ID in the original payload, such as data.id or data.user.id. Leave blank for events without a user ID."
					/>
					<TextInputField
						control={control}
						name="webhook_event_time_claim"
						label="Event time field"
						description="Path to event creation time, such as event_timestamp. Leave blank if no event time is needed; HMAC and JWT still need a signed timestamp below."
					/>
					<TextInputField
						control={control}
						name="webhook_event_time_fallback_claim"
						label="Fallback event time field"
						description="Optional path in the original payload to use when Event time field is missing or null, such as timestamp."
					/>
					<TextareaInputField
						control={control}
						name="webhook_required_claims"
						label="Webhook payload requirements"
						description='Checks the verified payload must pass before mapping. Use [] for none. Example: [{"claim":"specversion","operator":"equals","value":"1.0"}]. Use the operators from Additional claim requirements.'
					/>
					<TextareaInputField
						control={control}
						name="webhook_event_data_fields"
						label="Allowed event data fields"
						description="One dotted path per line within the selected data object, such as record.id or record.email. Only listed fields reach handlers; leave empty to pass all selected data."
					/>
					<fieldset className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
						<legend className="mb-2 font-medium text-sm">Event mappings</legend>
						<p className="m-0 text-neutral-500 text-sm">
							Leave empty to keep provider event names. With mappings, only listed events are accepted.
						</p>
						{eventTypes.fields.map((row, index) => (
							<div key={row.id} className="flex flex-col gap-3 rounded border border-neutral-200 p-3">
								<TextInputField
									control={control}
									name={`webhook_event_types.${index}.from`}
									label="Provider event"
									description="Exact event name sent by the provider, including its letter case, such as DELETE or user.updated."
								/>
								<TextInputField
									control={control}
									name={`webhook_event_types.${index}.to`}
									label="Kizlo event"
									description="Event name your handlers should receive, such as user.deleted. Use letters, digits, underscores, dots, colons, slashes or hyphens."
								/>
								<TextInputField
									control={control}
									name={`webhook_event_types.${index}.subject_claim`}
									label="User ID field override"
									description="For this event only, read the user ID from another payload path, such as old_record.id for deletion events. Leave empty to use Event user ID field."
								/>
								<TextInputField
									control={control}
									name={`webhook_event_types.${index}.time_claim`}
									label="Event time field override"
									description="For this event only, read creation time from another payload path, such as old_record.updated_at. Leave empty to use Event time field."
								/>
								<Button
									type="button"
									variant="ghost"
									size="sm"
									aria-label={`Remove event mapping ${index + 1}`}
									onClick={() => eventTypes.remove(index)}
								>
									<TrashIcon />
									Remove mapping
								</Button>
							</div>
						))}
						<Button
							type="button"
							variant="secondary"
							size="sm"
							onClick={() => eventTypes.append({ from: "", to: "", subject_claim: "", time_claim: "" })}
						>
							<PlusIcon />
							Add event mapping
						</Button>
					</fieldset>
					{signed && (
						<>
							<TextInputField
								control={control}
								name="webhook_timestamp_claim"
								label="Signed timestamp field"
								description="Path to delivery time inside the signed payload, such as iat or timestamp. Used to reject stale deliveries. Leave blank to use Event time field."
							/>
							<SelectField
								control={control}
								name="webhook_timestamp_format"
								description="Match the signed timestamp value: Unix seconds, or ISO 8601 with a timezone, such as 2026-01-01T12:00:00Z."
								label="Timestamp format"
								options={[
									{ value: "unix", label: "Unix seconds" },
									{ value: "iso8601", label: "ISO 8601 with timezone" },
								]}
							/>
							<NumberInputField
								control={control}
								name="webhook_max_age"
								label="Maximum webhook age (seconds)"
								description="Reject deliveries whose signed timestamp is older than this window. Range: 60 seconds to 3 days (259200 seconds). Allow for your provider’s expected retries."
							/>
						</>
					)}
				</>
			)}
		</>
	)
}
