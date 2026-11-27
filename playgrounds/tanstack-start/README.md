# Kizlo playground

Try the workspace SDK with TanStack Start and React. All Kizlo dependencies use `workspace:*`; Vite resolves their entry points to source, so package edits reload without publishing or rebuilding. The app shares the repository's generated `introspection.ts`.

## Run

From the repository root:

```bash
pnpm install
pnpm playground
```

Open [localhost:3001](http://localhost:3001). The dev server listens on all interfaces so the local Docker WordPress can reach it. The WordPress URL comes from `.kizlo/test.json`, falling back to `http://localhost:8889`. If the test stack is missing, run `pnpm build` followed by `pnpm kizlo test`; see [local WordPress setup](../../CONTRIBUTING.md#local-wordpress-stacks).

In WordPress, add `http://localhost:3001` under **Auth > Allowed origins**. The browser calls WordPress directly and requires that exact origin. To use a different CMS, set `PLAYGROUND_WP_URL` in the root `.env` and regenerate the shared contract for that CMS. Restart the playground after changing environment variables or regenerating the contract.

## Try the features

- **Content:** compare browser and server calls and inspect the final snake_case response.
- **Server client:** call the administrator-only settings endpoint through the exported `server` constant with `serverIntrospection`. Credentials are read on the server from the seeded `.kizlo/test.json`; the settings demo returns only the public site name, URL, tagline, and title separator, preserving their response field names. Unconfigured values are `null`. The same client uses the request JWT for authenticated endpoints and service credentials only for admin endpoints. A CMS URL mismatch is rejected before credentials can be sent.
- **Cart:** load products, add an item, then read the cart from both runtimes. Both integrations use the same cookie. The exported server client resolves the token and cookie from the current request for each call.
- **Identity:** paste a current JWT from your configured WordPress identity provider. The token stays in page memory. Clear the cart cookie when switching accounts.
- **Webhooks:** send valid and invalid signed `post.updated` samples through the actual HTTP handler. Expect 204 and 422 respectively. Read the most recent 20 accepted events; this development log resets when the server reloads.

For real outgoing WordPress events, configure its frontend backend prefix to reach this app's `/api/kizlo` path and use the same signing secret. A Docker-based WordPress needs a host-reachable address such as `http://host.docker.internal:3001/api/kizlo`. Set `PLAYGROUND_WEBHOOK_SECRET` in the root `.env`; the local default is `kizlo-local-playground`. This is a local development app, not a deployment template.

## Edit

| File | Purpose |
| --- | --- |
| `src/lib/browser.ts` | Browser client and integrations |
| `src/lib/server.ts` | One server client for administrator, shopper, and public calls, plus typed webhook handlers |
| `src/lib/actions.ts` | TanStack server functions |
| `src/routes/api/kizlo/webhooks.ts` | Framework wrapper for `server.handler` |
| `src/routes/index.tsx` | Experiments and response inspector |

Run `pnpm kizlo generate --test` from the repository root after changing local plugin contracts. Check this app with `pnpm --filter @playgrounds/tanstack-start typecheck` and `pnpm --filter @playgrounds/tanstack-start build`.

With the app running, use `pnpm --filter @playgrounds/tanstack-start smoke` to check page loading, signed webhook delivery, payload validation, and signature rejection.

The server mounts `tanstackStart()` for shared request and cookie services. Both WooCommerce entries use `woocommerce()` without a cart adapter; the server integration reads and writes the same visitor cookie through context. Custom integrations read incoming headers with `await context.headers.get(name)` and call `await context.getConnInfo()` for connection information when available. Returned helper inputs and outputs remain inferred.

The server uses `clerk()` to read the incoming Bearer token or `__session` cookie through context. This playground does not initialize a real Clerk browser SDK: its optional JWT input deliberately uses a `getToken` override, and an empty input leaves browser calls anonymous. Applications with Clerk initialized can mount browser `clerk()` without an override.
