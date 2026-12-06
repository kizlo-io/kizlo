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

<h3 align="center">Clerk Client Integration</h3>

<p align="center">
  Supply Clerk session tokens to direct WordPress clients
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@kizlo/clerk"><img src="https://img.shields.io/npm/v/@kizlo/clerk?style=flat-square&color=333" alt="npm version"></a>
  <a href="./LICENSE"><img src="https://img.shields.io/github/license/kizlo-io/kizlo?style=flat-square&color=333" alt="License"></a>
  <a href="https://www.npmjs.com/package/@kizlo/clerk"><img src="https://img.shields.io/npm/dt/@kizlo/clerk?style=flat-square&color=333" alt="npm downloads"></a>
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
pnpm add @kizlo/clerk
```

## Resolve the current session

Configure the Clerk preset under **Kizlo → Settings → Authentication** in WordPress. Set your issuer, public verification keys, permitted browser origins, and the claims required by your application. Include email and its verification state in the token when enabling customer lookup.

Mount the Clerk integration in your direct browser client:

```ts
import { clerk } from "@kizlo/clerk/browser"
import { createBrowserClient } from "kizlo/browser"
import { browserIntrospection } from "./generated/introspection"

const client = createBrowserClient({
    browserIntrospection,
    url: "https://cms.example.com",
    integrations: [clerk()]
})
```

The browser integration reads the initialized `window.Clerk` session and calls its `getToken()` for each WordPress request. Mount your normal Clerk SDK/provider and wait until Clerk has loaded before making calls. A signed-out session supplies no token; an unavailable SDK or token lookup failure stops the request. See [Clerk loading state](https://clerk.com/docs/reference/components/control/clerk-loaded).

During SSR, import `clerk` from `@kizlo/clerk/server`. With a framework/request adapter mounted in `createServerClient`, `clerk()` reads the current incoming Bearer header first, then `__session` through context cookies. Outside a visitor request, use an explicit `getToken` override, returning `null` for guest calls. Without an incoming Bearer header, the default requires a cookie adapter; missing adapters and lookup failures remain errors. Administrator routes skip shopper lookup and use configured WordPress credentials. The server integration forwards tokens for WordPress to verify; your Clerk SDK/middleware still owns session refresh and handshake.

## Override token acquisition

Use an override for custom Clerk instances, JWT templates, or explicitly supplied tokens:

```ts
clerk({ getToken: () => session.getToken() })
```

Here `session` is your current session. Overrides take precedence over defaults, including returning `null` for a guest. Neither runtime caches tokens in the integration. No Clerk backend dependency is required.

WordPress verifies the JWT and lazily resolves a WooCommerce customer by verified email. Unverified or missing email remains a guest identity. No WordPress user ID or provider mapping is required in the session.

## Documentation

See [authentication](https://kizlo.io/docs/concepts/authentication) for provider configuration and the [v1 migration](https://kizlo.io/docs/concepts/migration-v1) for replacing the old backend auth-adapter lifecycle.

## License

[Apache 2.0](./LICENSE) © Kizlo
