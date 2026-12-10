# WARP enrollment token to clipboard

Chrome extension (Manifest V3) that copies the Cloudflare WARP enrollment token
from the Zero Trust enrollment success page to the clipboard, so the only manual
step left is one paste into `warp-cli` on a headless server.

Licensed under the [MIT License](./LICENSE).

## Why this exists

To enroll a headless Linux box into a Cloudflare Zero Trust organisation you need
a token that Cloudflare only delivers to a browser: the **Open Cloudflare WARP**
button on the enrollment success page carries it as a
`com.cloudflare.warp://<team>/auth?token=…` URL. The browser hands that URL to the
OS-registered protocol handler (the desktop WARP client) and never to a local HTTP
callback, so there is nothing to script on the server side. The token is also
short-lived — around 60 seconds from the moment the page renders.

That leaves one slow, error-prone step: dig the URL out of page source, copy it,
and paste it into `warp-cli --accept-tos registration token "…"` before it
expires. This extension removes the digging: the URL is on the clipboard as soon
as the success page has it.

```mermaid
sequenceDiagram
  participant User
  participant Page as Cloudflare Access success page
  participant Ext as content.js
  participant Clip as Clipboard
  participant Srv as headless server

  User->>Page: sign in through the IdP
  Page->>Page: render "Open Cloudflare WARP"
  Ext->>Page: poll for com.cloudflare.warp:// token
  Ext->>Clip: write token
  Ext->>User: toast "Token WARP w schowku"
  User->>Clip: paste
  User->>Srv: warp-cli --accept-tos registration token "…"
```

## Install

The extension is unpacked (not published to the Chrome Web Store):

1. Open `chrome://extensions`.
2. Enable **Developer mode** (top right).
3. Click **Load unpacked** and select the [`extension/`](./extension) directory of
   this repository — the folder that holds `manifest.json`.
4. Optional: pin the extension so it is easy to see.

Works in any Chromium browser (Chrome, Edge, Brave, Chromium).

## Use

1. On the machine with a browser, open the organisation's enrollment page, for
   example `https://<team>.cloudflareaccess.com/warp`, and sign in.
2. The success page renders; a dark toast in the bottom-right corner says
   **Token WARP w schowku**. Nothing to click, no DevTools needed.
3. On the headless server:

   ```bash
   warp-cli --accept-tos registration token "<paste>"
   warp-cli --accept-tos registration show    # organisation + device id
   warp-cli connect
   warp-cli -j status                         # expect "Connected"
   ```

If `warp-cli` answers `401`, the token expired — reload the success page and paste
the fresh one.

## How it finds the token

`content.js` polls the page for up to 30 seconds (60 × 500 ms), because the
success page sometimes renders the redirect button after the initial load. It
checks, in order:

| Source | What is read |
| --- | --- |
| `#redirect-button` | `onclick`, `href`, `data-href`, `data-url`, `data-token`, `value` |
| anchors | `a[href*="cloudflare.warp"]` |
| meta tags | every `content` attribute |
| arbitrary elements | any `onclick` attribute |
| page HTML | last-resort scan of `document.documentElement.innerHTML` |

A candidate is accepted only when it matches `com.cloudflare.warp://…` **and**
contains `token=`. The clipboard write goes through `navigator.clipboard`, falls
back to `document.execCommand("copy")`, and if the browser blocks both the toast
offers a **Copy again** button plus a text field for a manual `Ctrl+C`.

The content script is injected into `https://*.cloudflareaccess.com/*` only, in
all frames, at `document_idle`. The only permission requested is
`clipboardWrite`.

## Limitations

- Chrome requires the tab that copies to be **active** or focused for a clipboard
  write; if it was in the background the toast reports a blocked clipboard and
  offers the retry button.
- The token expires in about a minute, so paste it before doing anything else.
- A login page produces no toast — there is no token to find there.

## Alternatives

Cloudflare's supported headless path is a **service token** written to
`/var/lib/cloudflare-warp/mdm.xml` together with `organization` and
`auto_connect: 1`, with a **Service Auth** policy attached to device enrollment.
That needs no browser at all, but requires root on the host, a writable
`/var/lib/cloudflare-warp/`, and a policy that accepts a service identity. When
that is not available, this extension is the shorter road.

## Status

Local only, not published yet. The intended home is
`aroglahcim/cloudflare-warp-token-extractor-browser-extension` on GitHub;
nothing has been pushed, and the extension is not on the Chrome Web Store.

## Repository layout

```
extension/
  manifest.json   MV3 manifest, content script on *.cloudflareaccess.com
  content.js      token discovery, clipboard write, toast UI (messages in Polish)
```

Package it for manual distribution with:

```bash
cd extension && zip -r ../cloudflare-warp-token-extractor.zip . -x '.*'
```
