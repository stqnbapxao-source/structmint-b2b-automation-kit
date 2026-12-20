# Multilingual Webfont Fallback Audit Guide (`font-fallback-audit` -> Chromium CDP)

Silent webfont fallback happens when a primary font (`Inter`, `Geist`, `Plus Jakarta Sans`, custom `@font-face`) loads for ASCII characters, while extended Latin/diacritic or CJK glyphs (`ă, ơ, ư, ₫, ł, ś, ş/ș, ğ`) silently drop back to mismatched system fonts (`Arial`, `Times New Roman`, `PingFang`).

## Why Static CSS Inspection Isn't Enough (`Gate 1` Boundary)

1. **Local `$0` static scan first (`uvx font-fallback-audit`):** Inspects local `.css`, `.html`, and `.woff2`/`.ttf` font files using `fontTools` to flag missing `unicode-range` blocks and unsupported codepoints before deployment.
2. **Why production breaks anyway:** Deployed Next.js/Vite apps combine CDN CSS subsets, third-party Google Fonts/Typekit rewrites, runtime locale switching (`/vi`, `/pl`, `/tr`), and CSS inheritance overrides that only resolve inside a real browser layout tree.
3. **Cloud Chromium CDP verification (`structmint_localized_font_fallback_map`):** Launches headless Chromium via Apify (`structmint/localized-font-fallback-map`), walks rendered DOM nodes across locales, queries Chrome DevTools Protocol `CSS.getPlatformFontsForNode` + `uharfbuzz`/`fontTools` glyph checks, and when `verifyRepair: true`, injects its generated `@font-face` CSS patch in Chromium to verify fallback count drops to `0`.

## Local vs Cloud Decision Table

| Check Type | Tool | Cost | What It Catches |
|---|---|---:|---|
| Local static CSS + `.woff2` glyph coverage | `uvx font-fallback-audit` ([GitHub](https://github.com/stqnbapxao-source/font-fallback-audit)) | `$0.00` | Missing glyph codepoints in local fonts and incomplete `unicode-range` declarations |
| Offline MCP contract / schema check | `structmint_localized_font_fallback_map` (`demoMode: true`) | `$0.00` | Reproduces multi-locale fallback findings and `@font-face` repair verification offline |
| Live production URL CDP audit | `structmint_localized_font_fallback_map` (`demoMode: false`) | `$0.75 / page-locale` | Exact rendered font family per DOM node (`CSS.getPlatformFontsForNode`) + verified CSS patch |

## Reproducible MCP Usage

Always test with `demoMode: true` (`$0.00`) first, then confirm target URLs and `maxTotalChargeUsd` with the user before auditing live pages:

```json
{
  "demoMode": true,
  "verifyRepair": true,
  "maxPages": 4,
  "maxTotalChargeUsd": 2.5
}
```
