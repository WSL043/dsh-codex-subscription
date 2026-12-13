# Security policy

## Supported version

Security fixes are applied to the latest tagged release. DeepSeek Harness is a developer preview, so compatibility fixes may require upgrading both DSH and this bundle.

## Reporting a vulnerability

Use a private GitHub security advisory at:

https://github.com/WSL043/dsh-codex-subscription/security/advisories/new

Do not open a public issue containing access tokens, refresh tokens, account identifiers, callback URLs with authorization codes, raw DSH credential data, or private prompts. Include the affected version, operating system, DSH version, a minimal reproduction, and impact. Replace all credentials with unmistakably fake placeholders.

## Trust boundary

- The plugin runs with the privileges of the DSH host process.
- OAuth credentials remain in DSH's host credential service.
- The browser settings client uses redacted exact-route RPC handlers inside DSH's native `/api` bridge. On the current DSH host, the carrier authenticates browser/API Peers and checks Host/Origin before dispatch; exact routes require an owner Peer. Native audio endpoints additionally require a matching local Origin/Host. Loopback classification alone is not authentication.
- Login links are restricted to the HTTPS `auth.openai.com` origin before they are returned or opened.
- Usage requests are host-side, use a bounded timeout, refuse redirects, and return parsed quota projections rather than provider payloads.
- Cache telemetry stores no prompts, responses, session IDs, tokens, account IDs, or returned fingerprint hashes. Its per-session state is bounded and process-local.
- API sign-in verifies access to `https://api.openai.com/v1/models` before storing a new key. The host rejects redirects and exposes only supported model IDs, names and sanitized status. Listing models does not establish credit availability or inference permissions.
- API-key model requests use a separate, explicitly selected OpenAI API route. The optional GPT Image 2.6 switch sends only those image requests and selected references from Codex subscription chats to the separately billed OpenAI API. Never fall back between API billing and ChatGPT subscription billing. Keep the key in the host credential service; never expose it in status, diagnostics, or logs.

Installing any DSH plugin grants its host code access to the services named in its composition. Review the tag or commit you install. Prefer a tagged version or a full commit hash over a moving branch.

## Out of scope

- availability or policy changes in ChatGPT, Codex, OpenAI OAuth, or DeepSeek Harness
- compromised host machines or compromised DSH installations
- secrets deliberately pasted into prompts, logs, issues, or screenshots
- provider billing or quota disputes
