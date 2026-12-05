# ServerLab accounts
The frontend remains on GitHub Pages. The account API runs on the **accounts.terrich.dev** Worker, with a private Cloudflare D1 database. Guest labs are independent of the API. The existing public leaderboard and anonymous Google feedback form are unchanged.

## What gets stored
D1 stores an opaque account ID, a provider-specific subject ID, the provider-supplied display name, account creation time, and timestamps for started/completed incidents. The API never stores provider access tokens, email, badge customizations, guest VM files, or terminal history. OAuth attempts expire after 10 minutes; hashed sessions expire after seven days. Google and GitHub sign-ins are separate records; the app does not merge accounts by name or email. A signed-in learner can import guest progress by choosing to do so, or delete synced progress and their account.

A previously solved lab remains solved across devices, but the check runs in the browser. This progress is learner practice data, not evidence for a public leaderboard or a professional certification.

## Production setup
1. Use the existing **serverlab-accounts** D1 database in the Cloudflare account for terrich.dev. The binding is configured in `accounts/wrangler.toml`. Apply or register the idempotent migration and deploy the Worker:

   ```sh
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

## Email and username accounts
Email sign-up and sign-in are passwordless. Sign-up reserves the email/username only after the learner clicks a short-lived, one-time link and confirms **Finish signing in** in the same browser. Returning learners can request that link using either identifier. No phone number is stored or accepted as a credential, and no paid SMS plan is required.

1. Choose a Resend **Free** sender project and verify only the dedicated subdomain `notify.terrich.dev` in its domain settings. Add the exact DNS records Resend presents for that subdomain; do not replace the apex MX, SPF, or existing email records. Disable click tracking on this domain so sign-in links are not rewritten or disclosed to a tracking redirect.
2. Apply the email D1 migrations with the Wrangler command above before deploying the new Worker. Migration 0002 preserves existing OAuth users, sessions, and progress; 0003 records only the latest email provider status, not user information. Check the migration succeeded and take a D1 Time Travel bookmark before any production schema change.
3. Deploy the new Worker with the existing D1 binding, logging disabled, and the existing 03:15 UTC cleanup schedule. Store these values in Cloudflare, without putting them in Git or chat:
   - `RESEND_API_KEY`: a Resend send-only API key restricted to the verified sender domain.
   - `EMAIL_FROM`: `ServerLab <signin@notify.terrich.dev>`.
   - `EMAIL_RATE_KEY`: a fresh random secret of at least 32 characters, used to hash rate-limit keys.
4. Confirm the sender has no paid plan or overage. ServerLab allows at most 80 send attempts per UTC day, plus per-address and per-network limits. Test sign-up and sign-in using a designated mailbox before merging the frontend. Verify a link is single-use, sign-in by username restores progress, account deletion removes the verified email from the active database, and guest and OAuth flows still work.
