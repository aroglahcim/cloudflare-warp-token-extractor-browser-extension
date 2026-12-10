# Test plan

Manual end-to-end check of the extension. There is no automated suite: the
extension only does something on a real Cloudflare Zero Trust enrollment success
page, behind a real SSO login, and the token it copies is single-use and lives
about a minute.

Use placeholders in your own run: `<team>` is the Zero Trust team name, and the
server is any Linux host that already ran `warp-cli --accept-tos registration new
<team>` and is waiting with `MissingRegistration`.

## Prerequisites

- A Chromium browser (Chrome, Edge, Brave or Chromium).
- The extension loaded unpacked from `extension/` (`chrome://extensions` →
  Developer mode → Load unpacked).
- A host with `warp-cli` installed, reachable over SSH, with `warp-svc` running.
- An account that the team's device enrollment policy allows.

## 1. Installation

1. Open `chrome://extensions`, enable **Developer mode**.
2. **Load unpacked** → select `extension/`.
3. Reload the page if the manifest was edited after the extension was loaded.

Expected: the card shows **WARP enrollment token to clipboard**, version 1.0.0,
with no errors and no additional permissions requested beyond `clipboardWrite`.

## 2. Token capture

1. Clear the clipboard and note its current content.
2. Open `https://<team>.cloudflareaccess.com/warp` and sign in through the IdP.
3. Keep the tab **active** (Chrome refuses clipboard writes from a background tab
   without a user gesture).
4. Wait for the success page with the **Open Cloudflare WARP** button.

Expected:

- A toast appears in the bottom-right corner: **Token WARP w schowku**.
- The clipboard now holds a single value matching
  `com.cloudflare.warp://<team>.cloudflareaccess.com/auth?token=…` — about 1.1 KB,
  with the JWT in the `token=` parameter.
- Nothing appears on the login page itself: no toast, no clipboard write.

Failure modes to check separately:

| Situation | Expected behaviour |
| --- | --- |
| Tab was in the background when the token rendered | toast reports a blocked clipboard and offers **Copy again** |
| Browser refuses both clipboard APIs | toast shows a text field for a manual `Ctrl+C` |
| Success page renders late (after a redirect) | polling covers 30 s, the toast still appears |
| Page has no token at all | no toast at all |

## 3. Enrollment on the headless host

1. Paste within the token's lifetime:

   ```bash
   warp-cli --accept-tos registration token "<paste>"
   warp-cli --accept-tos registration show
   warp-cli --accept-tos connect
   warp-cli --accept-tos -j status
   ```

Expected: `Success` for the token and for `connect`, `registration show` prints
`Account type: Team`, the team's organization name and a device ID, and `status`
reports `"status": "Connected"`.

An `401` from `registration token` means the token expired: reload the success
page and paste the fresh one. The token is single-use, so a second attempt with
the same value always fails.

## 4. Posture check

A Zero Trust application whose policy requires a WARP-enrolled device is the real
proof that enrollment took effect. Request it from the enrolled host and inspect
the response headers:

```bash
curl -s -D - -o /dev/null https://<protected-app>
```

Expected: the `CF_Authorization` cookie issuance carries `"warp_as_auth": true`
and a `device_id` claim. Before enrollment the same request returns a login
redirect with `"is_warp": false` and `"auth_status": "NONE"` in the Access meta
token — that is the failure this extension exists to fix.

## Result

Run of 2026-12-10, Chrome, unpacked extension:

| Step | Result |
| --- | --- |
| Load unpacked | pass, no console errors |
| Login → toast → clipboard | pass, clipboard held a 1142-character `com.cloudflare.warp://` URL |
| `warp-cli registration token` | pass, `Success`, team organization reported |
| `warp-cli connect` + `status` | pass, `Connected` / `NetworkHealthy` |
| Access application with WARP policy | pass, `CF_Authorization` issued with `warp_as_auth: true` |
