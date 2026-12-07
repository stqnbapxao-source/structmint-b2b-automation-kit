"""PageSpeed & Lighthouse CWV Auditor tool backed by structmint~pagespeed-lighthouse-cwv-auditor."""

from __future__ import annotations

from typing import Any

# Import module (not class) so Dify discovers exactly one Tool subclass here.
import tools.base as base
from structmint_client import (
    ActorRunResult,
    StructMintInputError,
    parse_bool,
    parse_choice,
    parse_csv_or_line_list,
    parse_int_in_range,
    parse_line_list,
    validate_http_urls,
    validate_spend_cap,
)

STRATEGIES = ("mobile", "desktop", "both")
ENGINES = ("lighthouse_local", "psi_api", "hybrid")
ALLOWED_CATEGORIES = ("performance", "accessibility", "best-practices", "seo")
DEFAULT_CATEGORIES = list(ALLOWED_CATEGORIES)


def _parse_categories(raw_value: Any) -> list[str]:
    """Validate comma/newline-separated Lighthouse category IDs."""
    entries = parse_csv_or_line_list(raw_value)
    if not entries:
        return list(DEFAULT_CATEGORIES)
    normalized: list[str] = []
    seen: set[str] = set()
    for entry in entries:
        lowered = entry.lower()
        if lowered not in ALLOWED_CATEGORIES:
            raise StructMintInputError(
                f"categories contains unsupported value '{entry}'; allowed: {', '.join(ALLOWED_CATEGORIES)}"
            )
        if lowered not in seen:
            seen.add(lowered)
            normalized.append(lowered)
    return normalized


def _fmt_metric(value: Any, suffix: str = "") -> str:
    """Format an optional numeric Lighthouse score or CWV metric cleanly."""
    if value is None:
        return "-"
    if isinstance(value, float):
        if suffix == "":
            return f"{value:.3f}" if abs(value) < 10 else f"{round(value)}"
        return f"{round(value)}{suffix}"
    return f"{value}{suffix}"


class PageSpeedCwvAuditorTool(base.StructMintBaseTool):
    """Run bulk Google Lighthouse & Core Web Vitals audits via StructMint on Apify."""

    actor_slug = "pagespeed-lighthouse-cwv-auditor"
    default_spend_cap_usd = 0.25

    def build_actor_input(
        self,
        params: dict[str, Any],
    ) -> tuple[dict[str, Any], float, tuple[str, ...]]:
        """Validate Dify parameters and build the pagespeed-lighthouse-cwv-auditor payload.

        Args:
            params: Tool input parameters from Dify.

        Returns:
            Tuple of ``(actor_input, max_spend_usd, extra_scrub_values)``.

        Raises:
            StructMintInputError: If no URL/sitemap/dataset source is provided or
                any URL, enum, or numeric bound is invalid.
        """
        urls = parse_line_list(params.get("urls_text"))
        if urls:
            validate_http_urls(urls, "urls_text")
        dataset_id = str(params.get("source_dataset_id") or "").strip()
        url_field = str(params.get("url_field") or "").strip()
        sitemap_url = str(params.get("sitemap_url") or "").strip()
        if sitemap_url:
            validate_http_urls([sitemap_url], "sitemap_url")

        if not urls and not dataset_id and not sitemap_url:
            raise StructMintInputError(
                "Provide at least one target source: urls_text, sitemap_url, or source_dataset_id."
            )

        spend_cap = validate_spend_cap(
            params.get("max_spend_usd"),
            default_cap=self.default_spend_cap_usd,
        )
        discover_from_sitemap = parse_bool(params.get("discover_from_sitemap"), default=False)
        max_urls = parse_int_in_range(params.get("max_urls"), "max_urls", 1, 200, default=25)
        strategy = parse_choice(params.get("strategy"), "strategy", STRATEGIES, default="mobile")
        engine = parse_choice(params.get("engine"), "engine", ENGINES, default="lighthouse_local")
        categories = _parse_categories(params.get("categories"))
        locale = str(params.get("locale") or "en").strip() or "en"
        timeout_secs = parse_int_in_range(
            params.get("timeout_secs"),
            "timeout_secs",
            15,
            180,
            default=60,
        )
        watch_mode = parse_bool(params.get("watch_mode"), default=False)
        watch_state_key = (
            str(params.get("watch_state_key") or "default-cwv-watch").strip()
            or "default-cwv-watch"
        )
        regression_threshold = parse_int_in_range(
            params.get("regression_threshold_points"),
            "regression_threshold_points",
            1,
            50,
            default=5,
        )
        export_csv = parse_bool(params.get("export_csv"), default=True)
        include_raw_opportunities = parse_bool(params.get("include_raw_opportunities"), default=True)

        payload: dict[str, Any] = {
            "discoverFromSitemap": discover_from_sitemap,
            "maxUrls": max_urls,
            "strategy": strategy,
            "engine": engine,
            "categories": categories,
            "locale": locale,
            "timeoutSecs": timeout_secs,
            "watchMode": watch_mode,
            "watchStateKey": watch_state_key,
            "regressionThresholdPoints": regression_threshold,
            "exportCsv": export_csv,
            "includeRawOpportunities": include_raw_opportunities,
            "maxTotalChargeUsd": spend_cap,
        }
        if urls:
            payload["urlsText"] = "\n".join(urls)
        if dataset_id:
            payload["sourceDatasetId"] = dataset_id
        if url_field:
            payload["urlField"] = url_field
        if sitemap_url:
            payload["sitemapUrl"] = sitemap_url

        extra_scrub: list[str] = []
        psi_val = str(params.get("psi_api_key") or "").strip()
        if psi_val:
            payload["psiApiKey"] = psi_val
            extra_scrub.append(psi_val)

        return payload, spend_cap, tuple(extra_scrub)

    def build_extra_variables(self, result: ActorRunResult) -> dict[str, Any]:
        """Render a Markdown scoreboard table of audited URLs and Core Web Vitals."""
        if not result.items:
            return {"audit_summary_markdown": ""}
        rows = [
            "| URL | Strategy | Status | Perf | A11y | Best | SEO | LCP | CLS | TBT | Regression |",
            "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
        ]
        for item in result.items:
            url = str(item.get("url") or "-").replace("|", "\\|")
            strat = str(item.get("strategy") or "-")
            status = str(item.get("status") or "-")
            perf = _fmt_metric(item.get("performanceScore"))
            a11y = _fmt_metric(item.get("accessibilityScore"))
            best = _fmt_metric(item.get("bestPracticesScore"))
            seo = _fmt_metric(item.get("seoScore"))
            lcp = _fmt_metric(item.get("lcpMs"), "ms")
            cls_val = _fmt_metric(item.get("cls"))
            tbt = _fmt_metric(item.get("tbtMs"), "ms")
            delta = item.get("scoreDelta")
            reg = "YES" if isinstance(delta, dict) and delta.get("regressionDetected") else "no"
            rows.append(
                f"| {url} | {strat} | {status} | {perf} | {a11y} | {best} | {seo} | {lcp} | {cls_val} | {tbt} | {reg} |"
            )
        return {"audit_summary_markdown": "\n".join(rows)}

    def format_summary(self, result: ActorRunResult) -> str:
        """Summarize Lighthouse audit scores, Core Web Vitals, and any regressions."""
        total = len(result.items)
        audited = sum(
            1 for item in result.items if str(item.get("status") or "").lower() == "audited"
        )
        regressions = sum(
            1
            for item in result.items
            if isinstance(item.get("scoreDelta"), dict)
            and item["scoreDelta"].get("regressionDetected") is True
        )
        lines = [
            f"PageSpeed & Lighthouse CWV Auditor returned {total} audit record(s) "
            f"({audited} audited, {regressions} regression(s)) "
            f"under ${result.max_spend_usd:.2f} spend cap."
        ]
        for item in result.items[:5]:
            url = item.get("url") or "page"
            strat = item.get("strategy") or "mobile"
            status = item.get("status") or "unknown"
            perf = _fmt_metric(item.get("performanceScore"))
            seo = _fmt_metric(item.get("seoScore"))
            lcp = _fmt_metric(item.get("lcpMs"), "ms")
            cls_val = _fmt_metric(item.get("cls"))
            lines.append(
                f"- {url} [{strat}/{status}]: Perf={perf}, SEO={seo}, LCP={lcp}, CLS={cls_val}"
            )
        if total > 5:
            lines.append(f"... and {total - 5} more audit record(s) in the JSON/items output.")
        return "\n".join(lines)
