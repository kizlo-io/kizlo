import type { Product } from "@kizlo/woocommerce"
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react"
import {
	createSample,
	readAuthSetup,
	readCartOnServer,
	readCustomerOnServer,
	readEvents,
	readPostsOnServer,
	readServiceSettings,
} from "../lib/actions"
import { type PlaygroundAuth, sessionHeaders } from "../lib/auth"
import { getBrowserClient } from "../lib/browser"
import { wordpressUrl } from "../lib/contract"
import { AuthPanel } from "./auth-panel"
import { ProviderLinks } from "./provider-links"
import { useCartIdentity } from "./use-cart-identity"

export function Playground({ auth, controls }: { auth?: PlaygroundAuth; controls?: ReactNode }) {
	const [products, setProducts] = useState<Product[]>([])
	const [productId, setProductId] = useState(0)
	const [quantity, setQuantity] = useState(1)
	const [calling, setPending] = useState(false)
	const tokenSource = useRef(auth?.getToken)
	tokenSource.current = auth?.getToken
	const browser = useMemo(
		() =>
			typeof window === "undefined"
				? null
				: getBrowserClient(async () => (tokenSource.current ? tokenSource.current() : null), auth?.provider),
		[auth?.provider],
	)
	const identity = useCartIdentity(auth, browser)
	const pending = calling || Boolean(auth?.loading) || !identity.ready || !browser
	const [result, setResult] = useState<{ call: string; data: unknown; error: boolean } | null>(null)
	const client = () => {
		if (!browser) throw new Error("The browser client is not ready")
		return browser
	}
	useEffect(() => {
		setResult(null)
	}, [auth?.provider, auth?.user?.id, auth?.identityKey])

	async function run(call: string, action: () => Promise<unknown>) {
		setPending(true)
		try {
			setResult({ call, data: await action(), error: false })
		} catch (error) {
			setResult({ call, data: error instanceof Error ? { name: error.name, message: error.message } : String(error), error: true })
		} finally {
			setPending(false)
		}
	}

	async function loadProducts() {
		const page = await client().woocommerce.kizlo.products.list.call({ query: { per_page: 10 } })
		setProducts(page.items)
		setProductId(
			page.items.find((product) => product.type === "simple" && product.is_purchasable && !product.is_password_protected)?.id ?? 0,
		)
		return page
	}

	async function addItem() {
		const store = client()
		await store.woocommerce.kizlo.cart.retrieve.call()
		return store.woocommerce.kizlo.cart.add_item.create.call({ body: { id: productId, quantity } })
	}

	async function sendEvent(valid: boolean) {
		const sample = await createSample({ data: { valid } })
		const response = await fetch("/api/kizlo/webhooks", { method: "POST", headers: sample.headers, body: sample.payload })
		return { status: response.status, expected_status: valid ? 204 : 422, received: await readEvents() }
	}

	return (
		<main className="shell">
			<header className="topbar">
				<a className="brand" href="/">
					kizlo<span>playground</span>
				</a>
				<span className="badge">TanStack Start · React</span>
			</header>
			<ProviderLinks />
			<div className="intro">
				<p className="eyebrow">WORKSPACE EDITION</p>
				<h1>
					Make a call.
					<br />
					<span className="headline-emphasis">See what comes back.</span>
				</h1>
				<p>Explore direct APIs, shared cart cookies, and generated webhook contracts.</p>
				<a className="connection" href={`${wordpressUrl}/wp-admin/admin.php?page=kizlo`} target="_blank" rel="noreferrer">
					WordPress <code>{wordpressUrl}</code> ↗
				</a>
			</div>
			<div className="layout">
				<div className="experiments">
					{auth ? (
						<AuthPanel auth={auth}>
							{controls}
							{identity.error ? <p role="alert">{identity.error}</p> : null}
						</AuthPanel>
					) : (
						<section className="card">
							<h2>Test auth providers</h2>
							<p>Open a provider page to log in or out. Each provider keeps its own session and cart.</p>
						</section>
					)}
					<section className="card" id="authenticated-route">
						<div className="card-title">
							<span className="step">02</span>
							<h2>Test an authenticated route</h2>
						</div>
						<p>Send your current session to WordPress, directly from the browser or through the server client.</p>
						<code className="endpoint">GET /wp-json/kizlo/v1/woocommerce/customers</code>
						<p>
							A successful response shows your WordPress customer in the response panel. Sign out and repeat to check that access is
							rejected with 401.
						</p>
						<p className="hint">
							This route needs a verified email claim and the matching identity provider configured in WordPress. The first successful call
							creates a customer if one does not exist. A missing verified email can fail even when provider sign-in succeeds.
						</p>
						<div className="buttons">
							<button
								type="button"
								className="secondary"
								disabled={pending}
								onClick={() => run("Browser · customers.retrieve", () => client().woocommerce.kizlo.customers.retrieve.call())}
							>
								Test in browser
							</button>
							<button
								type="button"
								className="secondary"
								disabled={pending}
								onClick={() =>
									run("Server · customers.retrieve", async () =>
										readCustomerOnServer({ headers: await sessionHeaders(auth?.getToken ?? (async () => null), auth?.provider) }),
									)
								}
							>
								Test on server
							</button>
						</div>
						<button
							type="button"
							className="secondary"
							disabled={pending}
							onClick={() => run("Server · WordPress auth setup", () => readAuthSetup())}
						>
							Check WordPress auth setup
						</button>
					</section>
					<section className="card">
						<div className="card-title">
							<span className="step">03</span>
							<h2>Read content</h2>
						</div>
						<p>Call the same generated post endpoint from either runtime. Inspect rendered fields, custom values, and pagination.</p>
						<code className="endpoint">kizlo.content.post.list</code>
						<div className="buttons">
							<button
								type="button"
								disabled={pending}
								onClick={() => run("Browser · posts.list", () => client().kizlo.content.post.list.call({ query: { per_page: 5 } }))}
							>
								Read in browser ↗
							</button>
							<button
								type="button"
								className="secondary"
								disabled={pending}
								onClick={() => run("Server · posts.list", () => readPostsOnServer())}
							>
								Read on server
							</button>
						</div>
					</section>
					<section className="card">
						<div className="card-title">
							<span className="step">04</span>
							<h2>Use the server client</h2>
						</div>
						<p>
							Read an administrator-only endpoint using the server map and local test credentials. Only public display values return to this
							page.
						</p>
						<code className="endpoint">server.kizlo.settings.retrieve</code>
						<button type="button" disabled={pending} onClick={() => run("Server · settings.retrieve", () => readServiceSettings())}>
							Read server settings
						</button>
					</section>
					<section className="card">
						<div className="card-title">
							<span className="step">05</span>
							<h2>Try a cart</h2>
						</div>
						<p>Browser and server integrations read the same visitor cookie. Prices and totals arrive as numeric minor-unit amounts.</p>
						<div className="buttons">
							<button type="button" className="secondary" disabled={pending} onClick={() => run("Browser · products.list", loadProducts)}>
								Load products
							</button>
							<button
								type="button"
								className="secondary"
								disabled={pending}
								onClick={() => run("Browser · cart.retrieve", () => client().woocommerce.kizlo.cart.retrieve.call())}
							>
								Read browser cart
							</button>
							<button
								type="button"
								className="secondary"
								disabled={pending}
								onClick={() =>
									run("Server · cart.retrieve", async () =>
										readCartOnServer({ headers: await sessionHeaders(auth?.getToken ?? (async () => null), auth?.provider) }),
									)
								}
							>
								Read server cart
							</button>
						</div>
						<div className="fields">
							<label>
								Product
								<select value={productId} onChange={(event) => setProductId(Number(event.target.value))}>
									<option value={0}>Load products to choose one</option>
									{products.map((product) => (
										<option key={product.id} value={product.id}>
											{product.name} · #{product.id}
										</option>
									))}
								</select>
							</label>
							<label className="quantity">
								Quantity
								<input type="number" min={1} step={1} value={quantity} onChange={(event) => setQuantity(event.target.valueAsNumber)} />
							</label>
						</div>
						<div className="buttons">
							<button
								type="button"
								disabled={pending || !productId || !Number.isInteger(quantity) || quantity < 1}
								onClick={() => run("Browser · cart.add_item.create", addItem)}
							>
								Add to cart
							</button>
							<button
								type="button"
								className="quiet"
								disabled={pending}
								onClick={() =>
									run("Browser · clearCartSession", async () => {
										await client().woocommerce.clearCartSession()
										return { cleared: true }
									})
								}
							>
								Clear cart cookie
							</button>
						</div>
					</section>
					<section className="card">
						<div className="card-title">
							<span className="step">06</span>
							<h2>Receive a typed webhook</h2>
						</div>
						<p>
							Send a signed <code>post.updated</code> event through the real handler. A payload with the wrong field type should return 422.
						</p>
						<code className="endpoint">POST /api/kizlo/webhooks</code>
						<div className="buttons">
							<button type="button" disabled={pending} onClick={() => run("Webhook · valid payload", () => sendEvent(true))}>
								Send valid event
							</button>
							<button
								type="button"
								className="secondary"
								disabled={pending}
								onClick={() => run("Webhook · invalid payload", () => sendEvent(false))}
							>
								Send invalid event
							</button>
							<button
								type="button"
								className="quiet"
								disabled={pending}
								onClick={() => run("Webhook · received events", () => readEvents())}
							>
								Read events
							</button>
						</div>
					</section>
				</div>
				<aside className="inspector" aria-busy={pending}>
					<div className="inspector-title">
						<h2>Response</h2>
						<span className={`status ${result?.error ? "error" : ""}`} role="status">
							{pending ? "Calling…" : result?.error ? "Failed" : result ? "Complete" : "Ready"}
						</span>
					</div>
					{result ? (
						<>
							<p className="call-name">{result.call}</p>
							<pre>{JSON.stringify(result.data, null, 2)}</pre>
						</>
					) : (
						<div className="empty">
							<span>{"{ }"}</span>
							<p>
								Pick an experiment.
								<br />
								The full response appears here.
							</p>
						</div>
					)}
				</aside>
			</div>
			<footer>
				Edit <code>playgrounds/tanstack-start/src</code> or a workspace package. Changes reload here.
			</footer>
		</main>
	)
}
