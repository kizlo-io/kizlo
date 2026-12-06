<br>

<p align="center">
  <a name="readme-top"></a>
  <a href="https://kizlo.io">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://cdn.kizlo.io/logo/icon-light.svg">
      <source media="(prefers-color-scheme: light)" srcset="https://cdn.kizlo.io/logo/icon-dark.svg">
      <img alt="Kizlo" src="https://cdn.kizlo.io/logo/icon-dark.svg" height="100">
    </picture>
  </a>
</p>

<h3 align="center">WooCommerce Integration</h3>

<p align="center">
  Type-safe storefront using the WooCommerce WordPress plugin
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@kizlo/woocommerce"><img src="https://img.shields.io/npm/v/@kizlo/woocommerce?style=flat-square&color=333" alt="npm version"></a>
  <a href="./LICENSE"><img src="https://img.shields.io/github/license/kizlo-io/kizlo?style=flat-square&color=333" alt="License"></a>
  <a href="https://www.npmjs.com/package/@kizlo/woocommerce"><img src="https://img.shields.io/npm/dt/@kizlo/woocommerce?style=flat-square&color=333" alt="npm downloads"></a>
</p>

<p align="center">
  <a href="https://kizlo.io"><strong>Website</strong></a> ·
  <a href="https://kizlo.io/docs"><strong>Docs</strong></a> ·
  <a href="https://discord.com/invite/MjAUZamx5g"><strong>Discord</strong></a> ·
  <a href="https://x.com/kizlo_io"><strong>Twitter</strong></a>
</p>

---

## Install

```bash
pnpm add @kizlo/woocommerce
```

## Call WordPress directly

Install the matching Kizlo WooCommerce plugin, configure authentication in WordPress, and run `kizlo generate`. Browser calls use the generated public projection. The final APIs live under `/wp-json/kizlo/v1/woocommerce` and retain WooCommerce wire inputs:

```ts
import { createBrowserClient } from "kizlo/browser"
import { woocommerce } from "@kizlo/woocommerce/browser"
import { browserIntrospection } from "./generated/introspection"

const client = createBrowserClient({
    browserIntrospection,
    url: "https://cms.example.com",
    integrations: [woocommerce()]
})

const cart = await client.woocommerce.kizlo.cart.retrieve.call()
```

The `woocommerce()` integration persists signed cart proof in a cookie on your frontend origin. Server-rendered requests use `createServerClient` with `serverIntrospection` and `woocommerce` from `@kizlo/woocommerce/server`, which uses shared context cookies by default. For React TanStack Start, mount `tanstackStart()` from `kizlo/tanstack-start/react/server` alongside `woocommerce()`. Other runtimes can provide `adapters.cookies`. An optional `cartSession` override accepts async `get` and `set` callbacks in either runtime; there is no server memory fallback. Call `await client.woocommerce.clearCartSession()` on logout or account switches. Mount an auth-provider integration for signed-in requests. See [direct clients](https://kizlo.io/docs/concepts/client) for cookie configuration and [authentication](https://kizlo.io/docs/concepts/authentication) for user sessions.

## Use final responses

The WordPress plugin returns the final snake_case models. Read `cart.item_count`, `cart.billing_address.first_name`, and `cart.totals.total` directly. Product and order lists return `{ items, meta }`. The SDK exports generated response types and form utilities; response deserializers and application procedures are removed.

Checkout accepts `billing_address`, `payment_method`, `additional_fields`, `expected_total`, and relative `success_path`/`cancel_path` values. Address inputs accept nested `additional_fields` and billing-only `tax_id`. WordPress translates these before WooCommerce validation. Failures preserve native codes, status, and evidence through `{ data, error, status, headers }`.

## Authenticate shoppers

WordPress verifies the user token and lazily finds or creates a customer by verified email. Missing or unverified email remains a guest identity and cannot acquire an existing customer. Customer and order-history endpoints enforce ownership in WordPress; service credentials do not select a shopper.

WooCommerce's guest-checkout setting controls anonymous checkout. Replace the former `allowGuest` application option with backend policy. Existing frontend guest cookies cannot establish a signed Store API session; see the [v1 migration](https://kizlo.io/docs/concepts/migration-v1) before cutover.

## Submit checkout fields

Send native checkout fields, including `expected_total` when protecting a shopper-reviewed amount. WooCommerce validates addresses, registered fields, payment, and the current total. Handle a 409 conflict by asking the shopper to review the returned evidence before resubmitting.

Use `billing_address.tax_id` in final API inputs and responses. WordPress maps it to the registered `kizlo/tax-id` address field and preserves omission versus an explicit empty value. Shipping has no Tax ID. See [additional checkout fields](https://kizlo.io/docs/concepts/additional-checkout-fields) for registered inputs and [validation bindings](./docs/checkout-validation.md) for presentation models.

## Read storefront settings

`client.woocommerce.kizlo.storefront.retrieve()` returns public store settings and field definitions. Read its fields directly, including address rules, currency formatting, guest-checkout policy, and local-pickup method metadata.

See [checkout condition data](./docs/checkout-conditions.md) for field-document mapping. WordPress caches these public settings per locale and invalidates them when store settings or plugins change.

## License

[Apache 2.0](./LICENSE) © Kizlo
