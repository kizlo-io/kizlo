# Kizlo playground

Try the workspace SDK with TanStack Start and React. All Kizlo dependencies use `workspace:*`; Vite resolves their entry points to source, so package edits reload without publishing or rebuilding. The app shares the repository's generated `introspection.ts`.

## Run

From the repository root:

```bash
pnpm install
cp playgrounds/tanstack-start/.env.example playgrounds/tanstack-start/.env
pnpm playground
```

Open [localhost:3001](http://localhost:3001). The dev server listens on all interfaces so the local Docker WordPress can reach it. The WordPress URL comes from `.kizlo/test.json`, falling back to `http://localhost:8889`. If the test stack is missing, run `pnpm build` followed by `pnpm kizlo test`; see [local WordPress setup](../../CONTRIBUTING.md#local-wordpress-stacks).

In WordPress, add `http://localhost:3001` under **Auth > Allowed origins**. The browser calls WordPress directly and requires that exact origin. To use a different CMS, set `PLAYGROUND_WP_URL` in `playgrounds/tanstack-start/.env` and regenerate the shared contract for that CMS. Restart the playground after changing environment variables or regenerating the contract.

## Try the features

- **Content:** compare browser and server calls and inspect the final snake_case response.
- **Server client:** call the administrator-only settings endpoint through the exported `server` constant with `serverIntrospection`. Credentials are read on the server from the seeded `.kizlo/test.json`; the settings demo returns only the public site name, URL, tagline, and title separator, preserving their response field names. Unconfigured values are `null`. The same client uses the request JWT for authenticated endpoints and service credentials only for admin endpoints. A CMS URL mismatch is rejected before credentials can be sent.
- **Cart:** load products, add an item, then read the cart from both runtimes. Both integrations use the same cookie. The exported server client resolves the token and cookie from the current request for each call.
- **Identity:** sign in through Clerk, Kinde, Auth0, or Supabase, then compare customer reads in both runtimes. JWT accepts a current token from a manually configured issuer. Each provider has a separate cart cookie.
- **Webhooks:** send valid and invalid signed `post.updated` samples through the actual HTTP handler. Expect 204 and 422 respectively. Read the most recent 20 accepted events; this development log resets when the server reloads.

For real outgoing WordPress events, configure its frontend backend prefix to reach this app's `/api/kizlo` path and use the same signing secret. A Docker-based WordPress needs a host-reachable address such as `http://host.docker.internal:3001/api/kizlo`. Set `PLAYGROUND_WEBHOOK_SECRET` in `playgrounds/tanstack-start/.env`; the local default is `kizlo-local-playground`. This is a local development app, not a deployment template.

## Edit

| File | Purpose |
| --- | --- |
| `src/lib/browser.ts` | Browser client and integrations |
| `src/lib/server.ts` | One server client for administrator, shopper, and public calls, plus typed webhook handlers |
| `src/lib/actions.ts` | TanStack server functions |
| `src/routes/api/kizlo/webhooks.ts` | Framework wrapper for `server.handler` |
| `src/components/playground.tsx` | Shared experiments and response inspector |

Run `pnpm kizlo generate --test` from the repository root after changing local plugin contracts. Check this app with `pnpm --filter @playgrounds/tanstack-start typecheck` and `pnpm --filter @playgrounds/tanstack-start build`.

With the app running, use `pnpm --filter @playgrounds/tanstack-start smoke` to check page loading, signed webhook delivery, payload validation, and signature rejection.

The server mounts `tanstackStart()` for shared request and cookie services. Both WooCommerce entries use `woocommerce()` without a cart adapter; the server integration reads and writes the same visitor cookie through context. Custom integrations read incoming headers with `await context.headers.get(name)` and call `await context.getConnInfo()` for connection information when available. Returned helper inputs and outputs remain inferred.

Clerk uses `@kizlo/clerk/browser` and its server integration with the native framework session. Other providers forward a current SDK token through the playground integration. Server functions tag the selected provider and forward its Bearer token through `context.headers`. WordPress verifies the token and resolves the customer.

## Test providers in parallel

Open these routes in separate tabs or use the navigation links. Every route mounts its own SDK layout. Navigating away unmounts its UI without signing out. Signing out affects only that provider. The home page runs anonymous API experiments without initializing an auth SDK.

| Page | Official integration | Session persistence |
| --- | --- | --- |
| `/auth/clerk` | `@clerk/tanstack-react-start`: ClerkProvider, middleware, SignInButton, SignUpButton, UserButton | Clerk's own session cookies |
| `/auth/kinde` | `@kinde/tsr`: KindeTanstackProvider and auth route handler | Kinde's own server session cookies |
| `/auth/auth0` | `@auth0/auth0-react`: Auth0Provider and useAuth0 | SDK-managed local storage with rotating refresh tokens, independent of the other SDKs |
| `/auth/supabase` | `@supabase/ssr`: browser/server clients, cookie adapter, PKCE callback | Supabase's own session cookies |
| `/auth/jwt` | Manual JWT for a custom WordPress verifier | This tab's session storage until cleared or the tab closes |

Auth0 uses its documented React SPA flow on a client-only route because this playground tests access-token requests directly from the browser. Its TanStack server SDK deliberately keeps access tokens server-only. SDK-managed local storage is enabled for this local test application so moving between provider layouts retains the Auth0 session. This is a development playground, not a production auth template.

Each provider also has its own WooCommerce cart cookie through Kizlo's cookie adapter. Native auth cookies retain their SDK names. Logging out of one provider must not clear another provider's auth cookies or cart.

## Configure this app's environment

Edit `playgrounds/tanstack-start/.env`. The dev, build, and smoke commands load this file; the repository root `.env` is not used by the playground. Copy `.env.example` once if it is missing, fill the chosen provider's fields, and restart `pnpm playground`. The example includes every required name. Only `VITE_` fields reach the browser; keep Clerk and Kinde secret keys in their unprefixed fields.

| Provider | Dashboard application and fields |
| --- | --- |
| Clerk | Development application. Set `VITE_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY`. |
| Kinde | **Back-end web** application. Set `VITE_KINDE_CLIENT_ID`, `KINDE_CLIENT_SECRET`, `VITE_KINDE_ISSUER_URL`, and `VITE_KINDE_AUDIENCE`. Keep the example site URL and auth path settings for local testing. |
| Auth0 | **Single Page Application** plus an RS256 API. Set `VITE_AUTH0_DOMAIN` without `https://`, `VITE_AUTH0_CLIENT_ID`, and the API identifier as `VITE_AUTH0_AUDIENCE`. Add `http://localhost:3001` to Allowed Web Origins and Allowed Origins (CORS). Enable Refresh Token Rotation on the application and Allow Offline Access on the API. |
| Supabase | Project with Email and Confirm Email enabled. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`; never use a service-role or secret key. |

An unconfigured provider shows its missing variable names without initializing its SDK or preventing another provider from loading. Native SDK login, callback verification, refresh, and logout remain provider-owned. Kinde's cached access token is checked for expiration only to schedule SDK refresh; WordPress performs signature and identity verification.

## Register callbacks

Use these exact development URLs in the provider dashboard. Keep `localhost` consistent throughout a flow.

| Provider | Callback | After logout |
| --- | --- | --- |
| Clerk | `/auth/clerk` uses Clerk's modal flow and native middleware | `http://localhost:3001/auth/clerk` |
| Kinde | `http://localhost:3001/api/auth/kinde/callback` | `http://localhost:3001/auth/kinde` |
| Auth0 | `http://localhost:3001/auth/auth0` | `http://localhost:3001/auth/auth0` |
| Supabase | `http://localhost:3001/auth/supabase/callback` | Remains on `/auth/supabase` |

Supabase's emailed magic link must open in the browser that requested it, so the PKCE verifier cookie is available. The callback exchanges the code through its server client and saves response cookies before redirecting to the test page.

Official setup references: [Clerk TanStack Start](https://clerk.com/docs/tanstack-react-start/getting-started/quickstart), [Kinde TanStack Start](https://docs.kinde.com/developer-tools/sdks/backend/tsr-sdk/), [Auth0 React](https://auth0.com/docs/quickstart/spa/react), and [Supabase TanStack Start](https://supabase.com/docs/guides/getting-started/quickstarts/tanstack).

## Match WordPress before customer API tests

Provider login sessions can coexist. WordPress still accepts one configured issuer at a time, so select the matching preset under **Auth > Identity provider** before testing that provider's customer APIs. Add `http://localhost:3001` to Allowed origins. **Check WordPress auth setup** displays public configuration details without changing settings or revealing secrets.

| Provider | Additional WordPress and token setup |
| --- | --- |
| Clerk | Instance issuer and playground origin in Authorized parties. Customize the session token with `email: "{{user.primary_email_address}}"` and `email_verified: "{{user.email_verified}}"`, retaining the session's `sid`. |
| Kinde | Same HTTPS issuer and API audience as the app. Include email and verification claims in user access tokens. |
| Auth0 | `https://YOUR_DOMAIN/` issuer and the same API audience. Add namespaced email/verification claims through a post-login Action and map those exact keys in WordPress. |
| Supabase | `https://PROJECT.supabase.co/auth/v1` issuer and the matching ES256 or RS256 signing key. Add a trusted boolean verification claim through a Custom Access Token Hook using confirmed account data, not editable `user_metadata`. |
| JWT | Configure WordPress's manual JWT verifier and paste a real session/access token. You can reproduce a preset manually to test parity. |

See the [authentication guide](<../../web/src/app/(docs)/content/docs/concepts/authentication.mdx>) for claim mappings and required provider webhook verification. Real provider webhooks need a publicly reachable HTTPS WordPress endpoint; providers cannot deliver to `localhost`. Provider identity events terminate at WordPress. The playground's typed webhook experiment receives WordPress content events separately.

## Verify a live session

1. Fill a provider's environment values, restart the app, and log in on its page.
2. Open another provider page in a second tab and log in there. Return to the first page and confirm its session remains.
3. Log out of the second provider. Confirm the first provider remains signed in.
4. Match the WordPress preset, compare browser/server customer IDs, and compare cart reads. Switch accounts within the same provider and confirm the previous cart does not return.
5. Leave the session beyond the access-token lifetime and repeat calls to exercise refresh. Invalid or expired tokens must fail without falling back to administrator credentials.

Run `pnpm --filter @playgrounds/tanstack-start test` for SDK wiring, provider routing, token handling, and cookie-isolation tests. These tests do not log in to live provider accounts; real login and webhook delivery require configured test applications.
