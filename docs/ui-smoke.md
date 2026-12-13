# UI smoke tests on official DSH

Install the candidate package in official DSH Desktop for UI and slot changes. Record checks performed with `dsh web` as Web checks. Verify Desktop-specific interactions in Desktop.

## Checks

| Area | What to verify |
| --- | --- |
| Startup and settings | Check host and plugin versions. Open each settings tab and check the affected languages for missing translations, overflow and incorrect state. Verify saved changes after restarting. |
| Sign-in and quota | Expired sign-in offers sign-in again on the saved account. A failed refresh offers retry guidance. Stale quota is marked as the last known reading even with forecasting off. A successful refresh restores the current state. Record any simulated responses. |
| Model picker | Preserve the active picker. On hosts with model-menu extension slots, check additive speed/detail rows, the existing Agent Teams control, and the fast-mode inline lightning icon. A third-party label must take precedence. Keep speed/detail usable in subscription settings even when the third-party menu does not render the extension. Compare extension on/off without changing third-party preferences. Legacy hosts retain the replacement fallback and Auto yielding. |
| Composer | Check the selected quota display and the voice button on an empty composer. For prediction changes, verify supported models, standard and custom composers, Tab insertion and reappearance after clearing an unsent draft. Tab should retain its normal behavior during IME input and when the suggestion is hidden. |
| Images and sketch | Check image navigation, pin persistence after reopening and the explicit add-to-composer action. See [sketch testing](sketch-maintenance.md). |
| Logs | Check load failures, plugin exceptions and mismatched slot names. Redact account and credential data. |

Verify affected model responses, audio capture and playback, or account validity through the corresponding live operation.

For API-key sign-in changes, start with an isolated profile with no subscription. Check that browser login and device code still appear next to **API Key**. Open the API form and cancel once without saving. Reject an invalid key before storage. Verify a test project key, reopen Settings and check that the account is signed in without exposing the key or showing a missing-login notice. Refresh API models, compare the supported project models with the host directory and test an API default in a new chat. Where available, select a newer release absent from the SDK (for example `gpt-6.3-astra`), verify that its exact ID reaches Responses, and check that image, speech and realtime models stay out of the chat picker. With both accounts present, use Switch in the same account list, not a second catalog selector. Verify that the new-chat default follows the switch after reopening Settings, with no change to existing chats. Check separate hidden lists (including all-hidden recovery), speed defaults, the native and classic menus and the shortcut. With a mock endpoint, check Standard, Fast and Ultrafast on supported models, no subscription tier leakage and no acceleration on unsupported models. Check that deleting an active key warns about the unavailable default instead of switching billing silently. Check that a failed replacement preserves the working account. Select the API provider in the host picker, then verify one streamed response and one harmless tool call. Confirm the billing route before making live requests. Remove the key and verify that another API call cannot start. Separately repeat with an existing subscription: saving or removing the API key must not sign it out, change the selection, or retry failed calls against the other billing source. Do not record keys or request headers in screenshots or test reports.

For an opt-in live 2.6 GIF check without installing the plugin, provide `OPENAI_API_KEY` in the test process environment and run `node scripts/verify-api-image.mjs --live` from the checkout. This makes one billable generation request through the plugin's image tool; it does not test Desktop rendering or saved credentials. Inspect the saved GIF and distinguish the requested model from any model identifier actually reported by the API. In a live DSH API-model session, separately verify that the existing image tool displays the animation.

With a subscription and a saved key, check **Create → Use the API for GPT Image 2.6**. It should be absent with either credential alone and off initially. Check the billing notice before enabling it. Reopen settings and verify persistence. In a subscription chat, confirm only 2.6 Flare and Sunburst image operations use the API, including when selected by default. Check that chat, 2.5 and the account selection are unchanged. Disable the switch, then verify that deleting or replacing a key while enabled resets the choice. Use simulated failures to rule out retries on the other billing route.

## Offline slot checks

`tests/ui-smoke-contract.test.mjs` compares source registrations with the slot definitions in `tests/fixtures/dsh-slots-<version>.json`. If the host adds or renames a slot, regenerate the snapshot with the target host packages and review the diff.

```sh
node scripts/refresh-slot-snapshot.mjs --modules <dir>/node_modules --dsh-version <version>
node --test tests/ui-smoke-contract.test.mjs
```

The [composer prediction fixture](../tests/browser/build-prediction-fixture.mjs) checks display, editor replacement and Tab behavior. Check live prediction requests and official Desktop behavior separately.

## Retired Web smoke script

`scripts/ui-smoke.mjs` prints migration guidance and exits with code **2**. Use the current checks above. The retired runner relied on `.codexModelSelectTrigger`, copied test credentials and could write settings to the host provided through `--url`.

When automating checks, record the host version, candidate commit and test profile. Use the host's supported picker and settings contracts. Report the surfaces actually exercised.
