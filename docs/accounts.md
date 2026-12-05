# ServerLab accounts
The frontend remains on GitHub Pages. The account API runs on the **accounts.terrich.dev** Worker, with a private Cloudflare D1 database. Guest labs are independent of the API. The existing public leaderboard and anonymous Google feedback form are unchanged.

## What gets stored
D1 stores an opaque account ID, a provider-specific subject ID, the provider-supplied display name, account creation time, and timestamps for started/completed incidents. The API never stores provider access tokens, email, badge customizations, guest VM files, or terminal history. OAuth attempts expire after 10 minutes; hashed sessions expire after seven days. Google and GitHub sign-ins are separate records; the app does not merge accounts by name or email. A signed-in learner can import guest progress by choosing to do so, or delete synced progress and their account.

A previously solved lab remains solved across devices, but the check runs in the browser. This progress is learner practice data, not evidence for a public leaderboard or a professional certification.

## Production setup
1. In the Cloudflare account for terrich.dev, create a D1 database named **serverlab-accounts**. Replace the all-zero D1 database ID in `accounts/wrangler.toml` (the ID is not a secret). Apply the migration and deploy the Worker:

   ```sh
   npx wrangler d1 create serverlab-accounts --config accounts/wrangler.toml
   npx wrangler d1 migrations apply DB --remote --config accounts/wrangler.toml
   npx wrangler deploy --config accounts/wrangler.toml
   ```

   The Worker binds the new `accounts.terrich.dev` custom domain. Do not change the existing `lab.terrich.dev` Pages record or the apex. Enable neither previews nor a separate workers.dev hostname. Do not log request headers or OAuth callback query strings.
2. Register a [Google web OAuth client](https://developers.google.com/identity/openid-connect/openid-connect) for ServerLab. Use `https://lab.terrich.dev/` as the homepage, `https://lab.terrich.dev/privacy.html` as the privacy policy, and `https://accounts.terrich.dev/oauth/google/callback` as the exact redirect URI. Request only `openid profile`. Configure your support contact and External audience; test with an approved tester before publishing the app for everyone. Follow any Google ownership or verification prompts. Host the privacy policy before giving Google its URL.
3. [Register a GitHub OAuth App](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app) with homepage `https://lab.terrich.dev/` and callback `https://accounts.terrich.dev/oauth/github/callback`. Leave Device Flow off. ServerLab does not request private repository or email access.
4. Set these values with Cloudflare Worker secrets. The commands prompt for values interactively; don't put them in source, frontend files, shell commands, or chat:

   ```sh
   npx wrangler secret put GOOGLE_CLIENT_ID --config accounts/wrangler.toml
   npx wrangler secret put GOOGLE_CLIENT_SECRET --config accounts/wrangler.toml
   npx wrangler secret put GITHUB_CLIENT_ID --config accounts/wrangler.toml
   npx wrangler secret put GITHUB_CLIENT_SECRET --config accounts/wrangler.toml
   ```
5. Publish the Pages frontend from the reviewed feature branch. The frontend only displays providers the Worker has configured. Real-provider smoke test: use a test account on each provider; repair one incident; sign in with the same provider on a separate browser and confirm the same badge is unlocked. Confirm a separate account cannot see that progress, then test sign-out and account deletion on the test account. Verify guest mode without credentials. Google may require its own publishing or verification before its login can be made public.

## Tests
`node --test accounts/worker.test.mjs` (Node 24) uses the actual Worker handlers and D1 migration SQL with in-memory SQLite and mock provider exchanges. It tests OAuth browser binding, single use, expiry, session cookies, cross-account isolation, repeated repairs, cross-session persistence, and deletion. These checks don't replace a real-provider smoke test.
