import { createHash, generateKeyPairSync, randomBytes, randomUUID, sign } from "node:crypto"
import { clerk } from "@kizlo/clerk/server"
import { cartCookieName, woocommerce } from "@kizlo/woocommerce/server"
import { expect, test } from "vitest"
import { browserIntrospection, eventIntrospection, serverIntrospection } from "../../../introspection"
import { getTestCredentials } from "./cli/wp/utils"
import { createServerClient } from "./server"
import type { Settings } from "./settings/service.interface"

// Run through `kizlo test`: this suite needs the isolated, seeded fixture stack.
test("WordPress owns direct storefront identity, checkout, CAPTCHA and public content", async () => {
	const fixture = getTestCredentials()
	const base = new URL("/wp-json/", fixture.url)
	const authorization = `Basic ${btoa(`${fixture.users.admin.username}:${fixture.users.admin.applicationPassword}`)}`
	async function admin(path: string, body?: unknown) {
		const response = await fetch(new URL(`kizlo/v1/${path}`, base), {
			method: body ? "PUT" : "GET",
			headers: { Authorization: authorization, "Content-Type": "application/json" },
			body: body ? JSON.stringify(body) : undefined,
		})
		if (!response.ok) throw new Error(`Test settings request failed: ${response.status}`)
		return response.json()
	}
	const previous: Settings = await admin("settings")
	const keys = generateKeyPairSync("rsa", { modulusLength: 2048 })
	const issuer = "https://direct-test.example.com"
	const email = `direct-${randomUUID()}@example.test`
	const captchaSecret = randomUUID()
	let protectedPostId: number | undefined
	let token: string | null = null
	let cartToken: string | null = null
	const incoming = new Request("https://direct-store.example.com")
	expect(browserIntrospection.woocommerce.kizlo.cart.retrieve).toMatchObject({ namespace: "kizlo/v1", path: "/woocommerce/cart" })
	expect(browserIntrospection.woocommerce.kizlo.checkout.create).toMatchObject({ namespace: "kizlo/v1", path: "/woocommerce/checkout" })
	expect(browserIntrospection.woocommerce).not.toHaveProperty("store")
	const client = createServerClient({
		eventIntrospection,
		serverIntrospection,
		credentials: { url: fixture.url, username: fixture.users.admin.username, password: fixture.users.admin.applicationPassword },
		adapters: {
			requestContext: { get: () => ({ request: incoming, values: {} }) },
			cookies: {
				getAll: () => [
					...(cartToken ? [{ name: cartCookieName(fixture.url), value: cartToken }] : []),
					...(token ? [{ name: "__session", value: token }] : []),
				],
				setAll: (cookies) => {
					for (const cookie of cookies) if (cookie.name === cartCookieName(fixture.url)) cartToken = cookie.value
				},
				delete_all: (cookies) => {
					if (cookies.some((cookie) => cookie.name === cartCookieName(fixture.url))) cartToken = null
				},
			},
		},
		integrations: [clerk(), woocommerce()],
	})
	function session(verified: boolean) {
		const encode = (data: object) => Buffer.from(JSON.stringify(data)).toString("base64url")
		const message = `${encode({ alg: "RS256", typ: "JWT" })}.${encode({ iss: issuer, sub: email, aud: "wordpress", exp: Math.floor(Date.now() / 1000) + 300, email, email_verified: verified })}`
		return `${message}.${sign("RSA-SHA256", Buffer.from(message), keys.privateKey).toString("base64url")}`
	}
	async function captcha() {
		const challenge = await client.kizlo.captcha.challenge.retrieve.call()
		let number = 0
		while (
			number <= challenge.maxnumber &&
			createHash("sha256")
				.update(challenge.salt + number)
				.digest("hex") !== challenge.challenge
		)
			number++
		expect(number).toBeLessThanOrEqual(challenge.maxnumber)
		return Buffer.from(JSON.stringify({ ...challenge, number })).toString("base64")
	}
	try {
		await admin("settings/auth", {
			provider: "custom",
			webhook_protocol: "standard",
			webhook_secret: randomBytes(32).toString("base64"),
			issuer,
			key_source: "public_key",
			public_key: keys.publicKey.export({ type: "spki", format: "pem" }),
			algorithm: "RS256",
			audience: "wordpress",
			authorized_parties: [],
			required_claims: [],
			allowed_origins: ["https://direct-store.example.com"],
		})
		await admin("settings/captcha", { provider: "altcha", secret: captchaSecret })
		const protectedResponse = await fetch(new URL("wp/v2/posts", base), {
			method: "POST",
			headers: { Authorization: authorization, "Content-Type": "application/json" },
			body: JSON.stringify({
				title: "Protected direct test",
				slug: `protected-${randomUUID()}`,
				content: "Private test content",
				status: "publish",
				password: randomUUID(),
			}),
		})
		if (!protectedResponse.ok) throw Error("Could not create protected test content")
		protectedPostId = (await protectedResponse.json()).id
		const posts = await client.kizlo.content.post.list.call({ query: { per_page: 100 } })
		expect(posts.items.every((post) => post.status === "publish")).toBe(true)
		const locked = posts.items.find((post) => post.custom === null)
		expect(locked).toBeDefined()
		if (!locked) throw Error("Protected fixture missing")
		expect(locked).toMatchObject({ protected: true, content: null, custom: null, seo: null })
		const pages = await client.kizlo.content.page.list.call({ query: { per_page: 100 } })
		for (const page of pages.items) expect(page.protected).toBe(page.custom === null)

		const products = await client.woocommerce.kizlo.products.list.call({ query: { slug: "test-product-1" } })
		const product = products.items[0]
		if (!product) throw Error("Store product fixture missing")
		expect((await client.woocommerce.kizlo.cart.add_item.create({ body: { id: product.id, quantity: 1 } })).status).toBe(401)
		await client.woocommerce.kizlo.cart.retrieve.call()
		expect(cartToken).toBeTruthy()
		const added = await client.woocommerce.kizlo.cart.add_item.create.call({ body: { id: product.id, quantity: 1 } })
		expect(added.items.some((item) => item.product_id === product.id)).toBe(true)
		const billing = {
			first_name: "Direct",
			last_name: "Test",
			email,
			address_1: "1 Test Street",
			address_2: "",
			city: "New York",
			state: "NY",
			postcode: "10001",
			country: "US",
			company: "",
			phone: "",
		}
		const conflict = await client.woocommerce.kizlo.checkout.create({
			body: { billing_address: billing, shipping_address: billing, payment_method: "bacs", expected_total: "0" },
		})
		expect(conflict.status).toBe(409)
		expect(conflict.error?.code).toBe("woocommerce_rest_checkout_total_mismatch")
		const cart = await client.woocommerce.kizlo.cart.retrieve.call()
		const order = await client.woocommerce.kizlo.checkout.create.call({
			body: { billing_address: billing, shipping_address: billing, payment_method: "bacs", expected_total: String(cart.totals.total) },
		})
		expect(order.order_id).toBeGreaterThan(0)
		const received = await client.woocommerce.kizlo.order.retrieve.call({
			params: { id: String(order.order_id) },
			query: { key: order.order_key ?? undefined, billing_email: email },
		})
		expect(received.id).toBe(order.order_id)
		const forbiddenOrder = await client.woocommerce.kizlo.order.retrieve({
			params: { id: String(order.order_id) },
			query: { key: "wrong-order-key", billing_email: email },
		})
		expect(forbiddenOrder.error).not.toBeNull()
		expect(order.status).toBe("on-hold")
		await client.woocommerce.kizlo.cart.add_item.create.call({ body: { id: product.id, quantity: 1 } })
		token = session(false)
		expect((await client.woocommerce.kizlo.customers.retrieve()).status).toBe(401)
		expect((await client.woocommerce.kizlo.cart.retrieve()).error).toBeNull()
		token = session(true)
		expect((await client.kizlo.settings.retrieve.call()).site.name).toBe(previous.site.name)
		const customer = await client.woocommerce.kizlo.customers.retrieve.call()
		expect(customer.email).toBe(email)
		const merged = await client.woocommerce.kizlo.cart.retrieve.call()
		expect(merged.items.some((item) => item.product_id === product.id)).toBe(true)
		token = null
		expect((await client.woocommerce.kizlo.cart.retrieve()).status).toBe(401)
		await client.woocommerce.clearCartSession()

		const post = posts.items.find((post) => post.custom && post.comments_enabled)
		if (!post) throw Error("Comment fixture missing")
		const proof = await captcha()
		const comment = await client.kizlo.comments.create.call({
			body: {
				post_id: post.id,
				content: `Direct comment ${randomUUID()}`,
				author_name: "Direct guest",
				author_email: email,
				captcha_token: proof,
			},
		})
		expect(comment?.author).toBeNull()
		expect(comment?.content).toContain("Direct")
		const replay = await client.kizlo.comments.create({ body: { post_id: post.id, content: "Replayed proof", captcha_token: proof } })
		expect(replay.error?.code).toBe("kizlo_captcha_invalid")
		const formId = Number(fixture.fixtures.cf7?.cf7FormId)
		expect(formId).toBeGreaterThan(0)
		const invalid = await client.cf7.forms.submit.call({ params: { form_id: formId }, body: { captcha_token: await captcha() } })
		expect(invalid.status).toBe("validation_failed")
		expect(invalid.success).toBe(false)
		expect(invalid.invalid_fields.length).toBeGreaterThan(0)
		const valid = await client.cf7.forms.submit.call({
			params: { form_id: formId },
			body: { captcha_token: await captcha(), "your-name": "Direct guest", "your-email": email, "your-message": "Local test submission" },
		})
		expect(valid.status).toBe("mail_sent")

		for (const [origin, allowed] of [
			["https://direct-store.example.com", true],
			["https://untrusted.example.com", false],
		] as const) {
			const preflight = await fetch(new URL("kizlo/v1/woocommerce/cart/add-item", base), {
				method: "OPTIONS",
				headers: {
					Origin: origin,
					"Access-Control-Request-Method": "POST",
					"Access-Control-Request-Headers": "authorization,cart-token,content-type",
				},
			})
			expect(preflight.status).toBe(200)
			expect(preflight.headers.get("Access-Control-Allow-Origin") === origin).toBe(allowed)
			expect(preflight.headers.get("Access-Control-Allow-Credentials")).toBeNull()
		}
	} finally {
		if (protectedPostId)
			await fetch(new URL(`wp/v2/posts/${protectedPostId}?force=true`, base), {
				method: "DELETE",
				headers: { Authorization: authorization },
			})
		await admin("settings/auth", previous.auth)
		await admin("settings/captcha", previous.captcha)
	}
}, 60_000)
