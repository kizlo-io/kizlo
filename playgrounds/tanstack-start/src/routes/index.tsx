import type { Product } from "@kizlo/woocommerce"
import { createFileRoute } from "@tanstack/react-router"
import { useState } from "react"
import { createSample, readCartOnServer, readCustomerOnServer, readEvents, readPostsOnServer, readServiceSettings } from "../lib/actions"
import { getBrowserClient } from "../lib/browser"
import { wordpressUrl } from "../lib/contract"

export const Route = createFileRoute("/")({ component: Playground })

function Playground() {
	const [token, setToken] = useState("")
	const [products, setProducts] = useState<Product[]>([])
	const [productId, setProductId] = useState(0)
	const [quantity, setQuantity] = useState(1)
	const [pending, setPending] = useState(false)
	const [result, setResult] = useState<{ call: string; data: unknown; error: boolean } | null>(null)
	const client = () => getBrowserClient(token.trim() || null)
	const sessionHeaders = () => new Headers(token.trim() ? { Authorization: `Bearer ${token.trim()}` } : undefined)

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
					<section className="card">
						<div className="card-title">
							<span className="step">01</span>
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
							<span className="step">02</span>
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
							<span className="step">03</span>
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
								onClick={() => run("Server · cart.retrieve", () => readCartOnServer({ headers: sessionHeaders() }))}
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
						<details>
							<summary>Use a signed-in session</summary>
							<label>
								Session JWT
								<input
									type="password"
									autoComplete="off"
									value={token}
									placeholder="Paste a token from your configured identity provider"
									onChange={(event) => setToken(event.target.value)}
								/>
							</label>
							<button
								type="button"
								className="secondary"
								disabled={pending}
								onClick={() => run("Server · customers.retrieve", () => readCustomerOnServer({ headers: sessionHeaders() }))}
							>
								Read customer on server
							</button>
							<p className="hint">
								Kept in this page only. Clear the cart cookie when switching identity. Configure the matching provider in WordPress first.
							</p>
						</details>
					</section>
					<section className="card">
						<div className="card-title">
							<span className="step">04</span>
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
