// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Copies the Cloudflare WARP enrollment token to the clipboard.
//
// Cloudflare hands the token to the browser only as a com.cloudflare.warp:// URL
// (the "Open Cloudflare WARP" button on the Zero Trust success page). On a
// headless server that button is useless; the URL has to reach `warp-cli
// registration token` within about 60 seconds. This script grabs it from the
// page and puts it on the clipboard, so the only manual step is one paste.

(() => {
  "use strict";

  const TOKEN_PATTERN = /com\.cloudflare\.warp:\/\/[^\s"'<>`]+/;
  const HINT_PATTERN = /auth\?token=|[?&]token=/;
  const MAX_ATTEMPTS = 60; // 60 x 500 ms = 30 s of polling
  const TOAST_ID = "warp-token-toast";

  let finished = false;
  let attempts = 0;
  let poll = null;

  const decode = (value) =>
    value
      .replace(/&amp;/g, "&")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">");

  // The success page has rendered the callback in different shapes over the
  // years: an onclick on #redirect-button, an href, a meta tag, or plain text.
  function findToken() {
    const sources = [];

    const button = document.getElementById("redirect-button");
    if (button) {
      for (const attribute of ["onclick", "href", "data-href", "data-url", "data-token", "value"]) {
        const value = button.getAttribute(attribute);
        if (value) sources.push(value);
      }
    }

    for (const anchor of document.querySelectorAll("a[href^='com.cloudflare.warp'], a[href*='cloudflare.warp']")) {
      sources.push(anchor.getAttribute("href") || "");
    }

    for (const meta of document.querySelectorAll("meta")) {
      const content = meta.getAttribute("content");
      if (content) sources.push(content);
    }

    const clones = document.querySelectorAll("[onclick]");
    for (const element of clones) {
      const value = element.getAttribute("onclick");
      if (value) sources.push(value);
    }

    sources.push(document.documentElement.innerHTML);

    for (const source of sources) {
      const match = source.match(TOKEN_PATTERN);
      if (match && HINT_PATTERN.test(match[0])) {
        return decode(match[0]).replace(/[)\],.;]+$/, "");
      }
    }
    return null;
  }

  function toast(message, tone, token) {
    const existing = document.getElementById(TOAST_ID);
    if (existing) existing.remove();

    const box = document.createElement("div");
    box.id = TOAST_ID;
    box.style.cssText = [
      "position:fixed",
      "right:20px",
      "bottom:20px",
      "z-index:2147483647",
      "max-width:420px",
      "padding:14px 16px",
      "border-radius:10px",
      "font:13px/1.45 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif",
      "color:#fff",
      "box-shadow:0 8px 28px rgba(0,0,0,.28)",
      `background:${tone === "error" ? "#b4232c" : "#0d1b2e"}`,
    ].join(";");

    const text = document.createElement("div");
    text.textContent = message;
    box.appendChild(text);

    if (token) {
      const field = document.createElement("input");
      field.value = token;
      field.readOnly = true;
      field.style.cssText = [
        "margin-top:10px",
        "width:100%",
        "box-sizing:border-box",
        "padding:8px",
        "border-radius:6px",
        "border:1px solid rgba(255,255,255,.25)",
        "background:rgba(255,255,255,.08)",
        "color:#fff",
        "font:11px/1.3 ui-monospace,SFMono-Regular,Menlo,monospace",
      ].join(";");
      field.addEventListener("focus", () => field.select());
      box.appendChild(field);

      const again = document.createElement("button");
      again.textContent = "Kopiuj ponownie";
      again.style.cssText = [
        "margin-top:10px",
        "padding:7px 12px",
        "border:0",
        "border-radius:6px",
        "background:#fff",
        "color:#0d1b2e",
        "font:600 12px/1 inherit",
        "cursor:pointer",
      ].join(";");
      again.addEventListener("click", async () => {
        const ok = await writeClipboard(token);
        toast(ok ? "Skopiowane — wklej na serwerze" : "Schowek zablokowany: zaznacz pole i Ctrl+C", ok ? "ok" : "error", token);
      });
      box.appendChild(again);

      const close = document.createElement("button");
      close.textContent = "×";
      close.setAttribute("aria-label", "Zamknij");
      close.style.cssText = [
        "position:absolute",
        "top:6px",
        "right:8px",
        "border:0",
        "background:transparent",
        "color:rgba(255,255,255,.7)",
        "font:16px/1 inherit",
        "cursor:pointer",
      ].join(";");
      close.addEventListener("click", () => box.remove());
      box.style.position = "fixed";
      box.appendChild(close);
    }

    document.documentElement.appendChild(box);
    if (!token) setTimeout(() => box.remove(), 6000);
  }

  async function writeClipboard(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (error) {
      /* fall through: the page may not be focused, or the API is blocked */
    }
    try {
      const helper = document.createElement("textarea");
      helper.value = text;
      helper.setAttribute("readonly", "");
      helper.style.cssText = "position:fixed;top:-1000px;left:-1000px;opacity:0";
      document.body.appendChild(helper);
      helper.select();
      helper.setSelectionRange(0, text.length);
      const ok = document.execCommand("copy");
      helper.remove();
      return ok;
    } catch (error) {
      return false;
    }
  }

  async function attempt() {
    if (finished) return;
    attempts += 1;

    const token = findToken();
    if (!token) {
      if (attempts >= MAX_ATTEMPTS) {
        clearInterval(poll);
      }
      return;
    }

    finished = true;
    clearInterval(poll);
    const ok = await writeClipboard(token);
    toast(
      ok
        ? "Token WARP w schowku. Wklej go na serwerze w ciągu ~60 s: warp-cli --accept-tos registration token \"…\""
        : "Token znaleziony, ale przeglądarka zablokowała schowek — kliknij „Kopiuj ponownie”.",
      ok ? "ok" : "error",
      token,
    );
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", attempt, { once: true });
  } else {
    attempt();
  }

  poll = setInterval(attempt, 500);
  window.addEventListener("focus", attempt);
})();
