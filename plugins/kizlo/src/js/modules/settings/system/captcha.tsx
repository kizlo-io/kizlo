import { zodResolver } from "@hookform/resolvers/zod"
import { ProhibitIcon } from "@phosphor-icons/react"
import { Controller, type UseFormReturn, useForm, useWatch } from "react-hook-form"
import z from "zod"
import { FieldError, NumberInputField, TextInputField } from "@/shared/components/fields"
import { SettingsSection } from "@/shared/components/settings"
import { RadioCards } from "@/shared/components/ui/radio"
import { sectionsFor } from "@/shared/lib/nav"
import { useSettings } from "@/shared/lib/settings"
import altchaLogo from "./provider-logos/altcha.svg"
import arkoseLogo from "./provider-logos/arkose.svg"
import cloudflareLogo from "./provider-logos/cloudflare.svg"
import friendlyLogo from "./provider-logos/friendly.svg"
import hcaptchaLogo from "./provider-logos/hcaptcha.svg"
import recaptchaLogo from "./provider-logos/recaptcha.svg"

const S = sectionsFor("system/auth")
const providers = [
	{ value: "disabled", label: "Not configured", desc: "Choose a provider to enable protected submissions.", icon: ProhibitIcon },
	{ value: "recaptcha", label: "reCAPTCHA", desc: "Verify Google reCAPTCHA responses.", logo: recaptchaLogo },
	{ value: "turnstile", label: "Cloudflare Turnstile", desc: "Verify Cloudflare Turnstile responses.", logo: cloudflareLogo },
	{ value: "hcaptcha", label: "hCaptcha", desc: "Verify hCaptcha responses.", logo: hcaptchaLogo },
	{ value: "friendly", label: "Friendly Captcha", desc: "Verify Friendly Captcha solutions.", logo: friendlyLogo },
	{ value: "arkose", label: "Arkose", desc: "Verify Arkose session tokens.", logo: arkoseLogo },
	{ value: "altcha", label: "ALTCHA", desc: "Verify self-hosted proof-of-work challenges.", logo: altchaLogo },
]
const schema = z.object({
	provider: z.enum(["disabled", "recaptcha", "turnstile", "hcaptcha", "friendly", "arkose", "altcha"]),
	secret: z.string(),
	sitekey: z.string(),
	min_score: z.number().min(0).max(1),
})

export function useCaptchaSettingsForm() {
	const { settings } = useSettings()
	return useForm<z.infer<typeof schema>>({
		resolver: zodResolver(schema),
		defaultValues: settings?.captcha ?? { provider: "disabled", secret: "", sitekey: "", min_score: 0.5 },
	})
}

export function CaptchaSettingsSection({ form }: { form: UseFormReturn<z.infer<typeof schema>> }) {
	const provider = useWatch({ control: form.control, name: "provider" })
	return (
		<SettingsSection {...S("captcha")}>
			<Controller
				control={form.control}
				name="provider"
				render={({ field, fieldState }) => (
					<div role="radiogroup" aria-label="CAPTCHA provider">
						<RadioCards name="captcha-provider" options={providers} value={field.value} onChange={field.onChange} />
						<FieldError message={fieldState.error?.message} />
					</div>
				)}
			/>
			{provider !== "disabled" && (
				<>
					<TextInputField
						control={form.control}
						name="secret"
						label={provider === "altcha" ? "HMAC key" : "Secret key"}
						type="password"
						description={
							provider === "altcha"
								? "Choose a private HMAC key for signing and verifying ALTCHA challenges. Keep it on the WordPress server."
								: "Copy the server-side secret key from your CAPTCHA provider’s dashboard. WordPress uses it to verify submitted challenges."
						}
					/>
					{["hcaptcha", "friendly"].includes(provider) && (
						<TextInputField
							control={form.control}
							name="sitekey"
							label="Site key"
							description="Copy the public site identifier from your provider’s dashboard. Use the same site key in your frontend CAPTCHA widget."
						/>
					)}
					{provider === "recaptcha" && (
						<NumberInputField
							control={form.control}
							name="min_score"
							label="Minimum v3 score"
							description="Accept reCAPTCHA v3 responses scoring at least this value, from 0 to 1. A higher threshold rejects more submissions."
						/>
					)}
				</>
			)}
		</SettingsSection>
	)
}
