"""StructMint Apify REST API client and input validation utilities.

All outbound requests target the fixed first-party HTTPS host
``https://api.apify.com`` with explicit timeouts, bearer-header authentication,
automatic secret redaction on errors, and mandatory ``maxTotalChargeUsd`` spend
caps on Actor executions.
"""

from __future__ import annotations

import ipaddress
import json
import math
import re
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlparse

import httpx

API_BASE_URL = "https://api.apify.com"
ACTOR_NAMESPACE = "structmint"
USER_AGENT = "structmint-automation-dify-plugin/0.2.1"

VALIDATE_TIMEOUT = httpx.Timeout(connect=10.0, read=15.0, write=10.0, pool=10.0)
RUN_TIMEOUT = httpx.Timeout(connect=10.0, read=150.0, write=15.0, pool=10.0)
RECEIPT_TIMEOUT = httpx.Timeout(15.0)
STATUS_TIMEOUT = httpx.Timeout(connect=10.0, read=65.0, write=15.0, pool=10.0)
ACTIVE_RUN_STATUSES = frozenset({"READY", "RUNNING", "ABORTING", "TIMING-OUT"})
FAILED_RUN_STATUSES = frozenset({"FAILED", "TIMED-OUT", "ABORTED"})
RUN_ID_PATTERN = re.compile(r"[A-Za-z0-9_-]{1,128}")

MIN_SPEND_CAP_USD = 0.01
MAX_SPEND_CAP_USD = 100.0
DEFAULT_SPEND_CAP_USD = 0.25

ALLOWED_ACTOR_SLUGS = frozenset(
    {
        "bulk-file-media-downloader",
        "dataset-lead-dedupe-normalizer",
        "audio-podcast-transcriber",
        "pdf-structured-tables-watch",
        "google-sheets-dataset-sync",
        "pdf-image-ocr-text-extractor",
        "ai-image-upscaler-2x-4x-batch",
        "pagespeed-lighthouse-cwv-auditor",
    }
)

_SENSITIVE_PATTERNS = (
    re.compile(r"\bapify_api_[A-Za-z0-9_-]{8,}\b"),
    re.compile(r"\bBearer\s+[A-Za-z0-9._~+/=-]{8,}\b", re.IGNORECASE),
    re.compile(r"\b(?:sk|gsk)_[A-Za-z0-9_-]{12,}\b"),
    re.compile(r"\bsk-[A-Za-z0-9_-]{12,}\b"),
    re.compile(r"\bAIza[0-9A-Za-z_-]{20,}\b"),
)

_BLOCKED_HOST_SUFFIXES = (".localhost", ".local", ".internal")


class StructMintError(Exception):
    """Safe user-facing exception whose message never exposes sensitive values.

    Args:
        message: Redacted, human-readable error message.
        status_code: Optional HTTP status code from Apify.
        retryable: Whether retrying later may succeed.
    """

    def __init__(
        self,
        message: str,
        status_code: int | None = None,
        retryable: bool = False,
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.retryable = retryable


class StructMintAuthError(StructMintError):
    """Raised when Apify rejects or lacks valid authentication."""


class StructMintInputError(StructMintError):
    """Raised when tool parameters fail local or remote input validation."""


def redact_sensitive_text(raw_text: str, extra_values: tuple[str, ...] = ()) -> str:
    """Remove bearer strings and common key patterns from diagnostic text.

    Args:
        raw_text: Unsanitized error or response snippet.
        extra_values: Optional exact string values to scrub if present.

    Returns:
        Sanitized string safe to display in Dify workflow errors.
    """
    cleaned = raw_text or ""
    for literal in extra_values:
        candidate = (literal or "").strip()
        if candidate and len(candidate) >= 4:
            cleaned = cleaned.replace(candidate, "[REDACTED]")
    for pattern in _SENSITIVE_PATTERNS:
        cleaned = pattern.sub("[REDACTED]", cleaned)
    return cleaned


def parse_line_list(raw_value: Any) -> list[str]:
    """Split newline-delimited text into trimmed non-empty lines ignoring comments.

    Args:
        raw_value: Raw string or list value from Dify tool parameters.

    Returns:
        List of trimmed non-empty entries.
    """
    if isinstance(raw_value, list):
        return [str(item).strip() for item in raw_value if str(item).strip()]
    text = str(raw_value or "")
    items: list[str] = []
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        items.append(line)
    return items


def parse_csv_or_line_list(raw_value: Any) -> list[str]:
    """Split comma- or newline-separated identifiers into clean unique strings.

    Args:
        raw_value: Raw string or list from Dify tool parameters.

    Returns:
        Ordered list of trimmed non-empty entries.
    """
    if isinstance(raw_value, list):
        raw_items = [str(item) for item in raw_value]
    else:
        raw_items = re.split(r"[\r\n,]+", str(raw_value or ""))
    entries: list[str] = []
    for item in raw_items:
        stripped = item.strip()
        if stripped:
            entries.append(stripped)
    return entries


def _is_disallowed_ssrf_host(hostname: str) -> bool:
    """Return True if a hostname targets localhost, internal domains, or non-global IPs."""
    host = hostname.strip().lower().rstrip(".")
    if not host or host == "localhost" or host.endswith(_BLOCKED_HOST_SUFFIXES):
        return True
    try:
        ip_obj = ipaddress.ip_address(host)
    except ValueError:
        return False
    return (
        ip_obj.is_private
        or ip_obj.is_loopback
        or ip_obj.is_link_local
        or ip_obj.is_multicast
        or ip_obj.is_reserved
        or ip_obj.is_unspecified
    )


def validate_http_urls(
    urls: list[str],
    field_name: str,
    *,
    require_https: bool = False,
) -> list[str]:
    """Ensure every URL uses public http:// or https:// with SSRF host filtering.

    Args:
        urls: Candidate URL strings.
        field_name: Parameter name used in validation errors.
        require_https: When True, reject plain ``http://`` URLs.

    Returns:
        Validated list of URL strings.

    Raises:
        StructMintInputError: If any URL is malformed, uses a disallowed scheme,
            or targets a private, loopback, link-local, or metadata host.
    """
    allowed_schemes = {"https"} if require_https else {"http", "https"}
    scheme_label = "HTTPS" if require_https else "HTTP/HTTPS"
    validated: list[str] = []
    for url in urls:
        parsed = urlparse(url)
        if parsed.scheme.lower() not in allowed_schemes or not parsed.netloc or not parsed.hostname:
            raise StructMintInputError(
                f"{field_name} contains an invalid {scheme_label} URL: {url[:120]}"
            )
        if _is_disallowed_ssrf_host(parsed.hostname):
            raise StructMintInputError(
                f"{field_name} cannot target private, loopback, or metadata hosts: {url[:120]}"
            )
        validated.append(url)
    return validated


def validate_spend_cap(
    raw_value: Any,
    default_cap: float = DEFAULT_SPEND_CAP_USD,
) -> float:
    """Validate and clamp the per-run USD spend cap sent as maxTotalChargeUsd.

    Args:
        raw_value: Optional numeric spend cap parameter from Dify.
        default_cap: Fallback spend cap when omitted or empty.

    Returns:
        Validated float spend cap between ``MIN_SPEND_CAP_USD`` and ``MAX_SPEND_CAP_USD``.

    Raises:
        StructMintInputError: If the supplied value is not a valid number or out of range.
    """
    if raw_value is None or str(raw_value).strip() == "":
        return default_cap
    try:
        cap = float(raw_value)
    except (TypeError, ValueError):
        raise StructMintInputError("max_spend_usd must be a numeric USD amount") from None
    if not MIN_SPEND_CAP_USD <= cap <= MAX_SPEND_CAP_USD:
        raise StructMintInputError(
            f"max_spend_usd must be between {MIN_SPEND_CAP_USD:.2f} and {MAX_SPEND_CAP_USD:.2f} USD"
        )
    return round(cap, 4)


def parse_bool(raw_value: Any, default: bool) -> bool:
    """Coerce Dify parameter values into a Python boolean.

    Args:
        raw_value: Incoming parameter value (bool, str, int, or None).
        default: Default boolean when input is None or empty.

    Returns:
        Normalized boolean value.
    """
    if raw_value is None or raw_value == "":
        return default
    if isinstance(raw_value, bool):
        return raw_value
    lowered = str(raw_value).strip().lower()
    if lowered in {"true", "1", "yes", "on"}:
        return True
    if lowered in {"false", "0", "no", "off"}:
        return False
    return default


def parse_int_in_range(
    raw_value: Any,
    field_name: str,
    minimum: int,
    maximum: int,
    default: int | None = None,
) -> int | None:
    """Parse an integer parameter and enforce inclusive bounds.

    Args:
        raw_value: Incoming parameter value.
        field_name: Parameter name for clear error reporting.
        minimum: Minimum allowed integer value.
        maximum: Maximum allowed integer value.
        default: Value returned when raw_value is None or blank.

    Returns:
        Validated integer or ``default`` when omitted.

    Raises:
        StructMintInputError: If non-integer or outside ``[minimum, maximum]``.
    """
    if raw_value is None or str(raw_value).strip() == "":
        return default
    try:
        parsed_float = float(raw_value)
        if not parsed_float.is_integer():
            raise ValueError("not an integer")
        value = int(parsed_float)
    except (TypeError, ValueError):
        raise StructMintInputError(f"{field_name} must be an integer") from None
    if value < minimum or value > maximum:
        raise StructMintInputError(
            f"{field_name} must be between {minimum} and {maximum}"
        )
    return value


def parse_float_in_range(
    raw_value: Any,
    field_name: str,
    minimum: float,
    maximum: float,
    default: float | None = None,
) -> float | None:
    """Parse a floating-point parameter and enforce inclusive bounds.

    Args:
        raw_value: Incoming parameter value.
        field_name: Parameter name for clear error reporting.
        minimum: Minimum allowed numeric value.
        maximum: Maximum allowed numeric value.
        default: Value returned when raw_value is None or blank.

    Returns:
        Validated float or ``default`` when omitted.

    Raises:
        StructMintInputError: If non-numeric or outside ``[minimum, maximum]``.
    """
    if raw_value is None or str(raw_value).strip() == "":
        return default
    try:
        value = float(raw_value)
    except (TypeError, ValueError):
        raise StructMintInputError(f"{field_name} must be a number") from None
    if value != value or value < minimum or value > maximum:
        raise StructMintInputError(
            f"{field_name} must be between {minimum} and {maximum}"
        )
    return value


def parse_choice(
    raw_value: Any,
    field_name: str,
    allowed: tuple[str, ...],
    default: str,
) -> str:
    """Validate an enumerated string option and return its canonical casing.

    Args:
        raw_value: Incoming string value.
        field_name: Parameter name for error reporting.
        allowed: Tuple of accepted canonical option strings.
        default: Default value when input is empty.

    Returns:
        Validated canonical choice string from ``allowed``.

    Raises:
        StructMintInputError: If value is not in ``allowed`` (case-insensitive).
    """
    raw_text = str(raw_value or "").strip()
    if not raw_text:
        return default
    lookup = {option.lower(): option for option in allowed}
    matched = lookup.get(raw_text.lower())
    if matched is None:
        raise StructMintInputError(
            f"{field_name} must be one of: {', '.join(allowed)}"
        )
    return matched


def parse_json_object_list(raw_value: Any, field_name: str) -> list[dict[str, Any]]:
    """Parse a JSON array of plain objects from a string or pre-parsed list.

    Args:
        raw_value: JSON string or pre-parsed list of dictionaries.
        field_name: Parameter name used in error reporting.

    Returns:
        List of dictionary objects.

    Raises:
        StructMintInputError: If JSON cannot be parsed or is not a list of objects.
    """
    if isinstance(raw_value, list):
        data: Any = raw_value
    else:
        text = str(raw_value or "").strip()
        if not text:
            return []
        try:
            data = json.loads(text)
        except json.JSONDecodeError as exc:
            raise StructMintInputError(
                f"{field_name} is not valid JSON: {exc.msg}"
            ) from None
    if not isinstance(data, list) or not all(isinstance(row, dict) for row in data):
        raise StructMintInputError(f"{field_name} must be a JSON array of objects")
    return data


def parse_records_json(raw_value: Any) -> list[dict[str, Any]]:
    """Parse a JSON array of record objects for dataset or spreadsheet tools.

    Args:
        raw_value: JSON string or pre-parsed list of dictionaries.

    Returns:
        List of dictionary records.

    Raises:
        StructMintInputError: If JSON cannot be parsed or is not a list of objects.
    """
    return parse_json_object_list(raw_value, "records_json")


def format_spend_param(amount: float) -> str:
    """Format a USD spend cap cleanly without trailing zeros.

    Args:
        amount: Positive USD float amount.

    Returns:
        Clean decimal string such as ``"0.25"`` or ``"1"``.
    """
    formatted = f"{amount:.4f}".rstrip("0").rstrip(".")
    return formatted


@dataclass(frozen=True)
class ActorRunResult:
    """Structured result or recovery receipt from a StructMint Apify Actor.

    Attributes:
        actor_slug: Full ``structmint~<slug>`` Actor identifier.
        items: Dataset items returned by the Actor run.
        max_spend_usd: Spend cap reported for the Apify run, or None if unavailable.
        run_id: Confirmed Apify run ID for receipt-capable calls.
        run_status: Last known status from Apify.
        result_state: Whether the result is ready, in progress, failed, or unavailable.
    """

    actor_slug: str
    items: list[dict[str, Any]]
    max_spend_usd: float | None
    run_id: str = ""
    run_status: str = ""
    result_state: str = "COMPLETE"


class StructMintApifyClient:
    """HTTPS client restricted strictly to first-party StructMint Actors on Apify.

    Args:
        bearer_value: Apify personal/organization bearer value for authentication.
        transport: Optional ``httpx.BaseTransport`` injected during unit tests.
        validate_timeout: Explicit timeout used for ``GET /v2/users/me``.
        run_timeout: Explicit timeout used for synchronous Actor runs.
    """

    def __init__(
        self,
        bearer_value: str,
        *,
        transport: httpx.BaseTransport | None = None,
        validate_timeout: httpx.Timeout = VALIDATE_TIMEOUT,
        run_timeout: httpx.Timeout = RUN_TIMEOUT,
    ) -> None:
        cleaned = (bearer_value or "").strip()
        if not cleaned:
            raise StructMintAuthError(
                "Enter your Apify API key in the StructMint Automation plugin settings."
            )
        self._bearer_value = cleaned
        self._transport = transport
        self._validate_timeout = validate_timeout
        self._run_timeout = run_timeout

    def _headers(self) -> dict[str, str]:
        """Build default HTTPS headers using Bearer authentication."""
        headers = {
            "Authorization": f"Bearer {self._bearer_value}",
            "Accept": "application/json",
            "Content-Type": "application/json",
            "User-Agent": USER_AGENT,
        }
        return headers

    def _build_http_error(
        self,
        response: httpx.Response,
        extra_scrub: tuple[str, ...] = (),
    ) -> StructMintError:
        """Map an Apify HTTP error status into a safe, redacted exception."""
        status = response.status_code
        detail = ""
        try:
            body = response.json()
            if isinstance(body, dict):
                err_obj = body.get("error")
                if isinstance(err_obj, dict):
                    detail = str(err_obj.get("message") or err_obj.get("type") or "")
                elif isinstance(err_obj, str):
                    detail = err_obj
                else:
                    detail = str(body.get("message") or "")
        except ValueError:
            detail = (response.text or "")[:240]

        scrub_values = (self._bearer_value, *extra_scrub)
        safe_detail = redact_sensitive_text(detail.strip(), scrub_values)[:240]

        if status == 401:
            return StructMintAuthError(
                "Apify rejected the configured authentication value (HTTP 401). "
                "Verify it in Apify Console -> Settings -> Integrations.",
                status_code=status,
            )
        if status == 403:
            return StructMintAuthError(
                "The configured Apify account lacks permission for this action (HTTP 403).",
                status_code=status,
            )
        if status == 400:
            msg = f"Apify rejected the Actor input (HTTP 400): {safe_detail or 'invalid input'}"
            return StructMintInputError(msg, status_code=status)
        if status == 402:
            msg = (
                "Apify account usage limit or spend cap exceeded (HTTP 402): "
                f"{safe_detail or 'check account credits or max_spend_usd'}"
            )
            return StructMintError(msg, status_code=status)
        if status == 408:
            return StructMintError(
                "The synchronous Apify Actor run timed out before completion (HTTP 408). "
                "Try reducing batch size or max_files.",
                status_code=status,
                retryable=True,
            )
        if status == 429:
            return StructMintError(
                "Apify rate limit reached (HTTP 429). Retry shortly.",
                status_code=status,
                retryable=True,
            )
        if status >= 500:
            return StructMintError(
                f"Apify API is temporarily unavailable (HTTP {status}).",
                status_code=status,
                retryable=True,
            )
        fallback = f"Apify API returned HTTP {status}: {safe_detail or 'request failed'}"
        return StructMintError(fallback, status_code=status)

    def validate_account(self) -> dict[str, Any]:
        """Verify authentication via free ``GET https://api.apify.com/v2/users/me``.

        Returns:
            Account profile dictionary from Apify's ``data`` envelope.

        Raises:
            StructMintAuthError: If authentication fails.
            StructMintError: On timeout, transport error, or invalid JSON.
        """
        try:
            with httpx.Client(
                base_url=API_BASE_URL,
                timeout=self._validate_timeout,
                transport=self._transport,
            ) as client:
                response = client.get("/v2/users/me", headers=self._headers())
        except httpx.TimeoutException:
            raise StructMintError(
                "Timed out while verifying Apify account connectivity.",
                retryable=True,
            ) from None
        except httpx.HTTPError as exc:
            err_msg = f"Unable to reach Apify API ({type(exc).__name__})."
            raise StructMintError(err_msg, retryable=True) from None

        if response.status_code != 200:
            http_err = self._build_http_error(response)
            raise http_err

        try:
            payload = response.json()
        except ValueError:
            raise StructMintError(
                "Apify account verification returned invalid JSON.",
                status_code=200,
            ) from None

        data = payload.get("data") if isinstance(payload, dict) else None
        if not isinstance(data, dict) or not (data.get("id") or data.get("username")):
            raise StructMintAuthError(
                "Apify account verification returned an unexpected profile response.",
                status_code=200,
            )
        return data

    def run_actor_sync(
        self,
        actor_slug: str,
        actor_input: dict[str, Any],
        *,
        max_spend_usd: float = DEFAULT_SPEND_CAP_USD,
        extra_scrub_values: tuple[str, ...] = (),
    ) -> ActorRunResult:
        """Execute a whitelisted StructMint Actor synchronously and return dataset items.

        Args:
            actor_slug: Whitelisted StructMint slug (without ``structmint~`` prefix).
            actor_input: JSON-serializable input payload matching the Actor's schema.
            max_spend_usd: Upper USD spend cap passed via ``maxTotalChargeUsd``.
            extra_scrub_values: Optional user-supplied values to redact from any errors.

        Returns:
            ``ActorRunResult`` containing the canonical Actor ID, dataset items, and spend cap.

        Raises:
            StructMintInputError: If ``actor_slug`` is not whitelisted or spend cap is invalid.
            StructMintAuthError: If Apify rejects authentication.
            StructMintError: On HTTP failure, timeout, or non-JSON response.
        """
        if actor_slug not in ALLOWED_ACTOR_SLUGS:
            raise StructMintInputError(f"Unsupported StructMint Actor slug: {actor_slug}")

        validated_cap = validate_spend_cap(max_spend_usd)
        canonical_actor = f"{ACTOR_NAMESPACE}~{actor_slug}"
        path = f"/v2/acts/{canonical_actor}/run-sync-get-dataset-items"
        query = {"maxTotalChargeUsd": format_spend_param(validated_cap)}

        try:
            with httpx.Client(
                base_url=API_BASE_URL,
                timeout=self._run_timeout,
                transport=self._transport,
            ) as client:
                response = client.post(
                    path,
                    params=query,
                    json=actor_input,
                    headers=self._headers(),
                )
        except httpx.TimeoutException:
            raise StructMintError(
                f"Timed out waiting for {canonical_actor} to finish. "
                "Try processing fewer inputs per call.",
                retryable=True,
            ) from None
        except httpx.HTTPError as exc:
            err_msg = f"Network error calling Apify API ({type(exc).__name__})."
            raise StructMintError(err_msg, retryable=True) from None

        if response.status_code not in {200, 201}:
            http_err = self._build_http_error(response, extra_scrub=extra_scrub_values)
            raise http_err

        try:
            payload = response.json()
        except ValueError:
            raise StructMintError(
                f"Apify returned non-JSON output for {canonical_actor}.",
                status_code=response.status_code,
            ) from None

        if isinstance(payload, list):
            items = [item if isinstance(item, dict) else {"value": item} for item in payload]
        elif isinstance(payload, dict):
            items = [payload]
        else:
            items = [{"value": payload}]

        return ActorRunResult(
            actor_slug=canonical_actor,
            items=items,
            max_spend_usd=validated_cap,
        )

    def _request_json(
        self,
        client: httpx.Client,
        method: str,
        path: str,
        *,
        params: dict[str, str] | None = None,
        payload: dict[str, Any] | None = None,
        timeout: httpx.Timeout = RECEIPT_TIMEOUT,
        extra_scrub: tuple[str, ...] = (),
    ) -> Any:
        """Read a JSON API response through an authenticated Apify client.

        Args:
            client: HTTP client bound to the Apify API origin.
            method: HTTP method for this request.
            path: Apify API path on the bound origin.
            params: Optional query parameters.
            payload: Optional Actor input for a launch.
            timeout: Maximum HTTP wait for this operation.
            extra_scrub: Caller-provided secrets to exclude from errors.

        Returns:
            Parsed JSON from a successful response.

        Raises:
            StructMintError: If the request, status, or JSON response is invalid.
        """
        try:
            response = client.request(
                method, path, headers=self._headers(), params=params, json=payload, timeout=timeout,
            )
        except httpx.HTTPError as exc:
            raise StructMintError(f"Network error calling Apify ({type(exc).__name__}).") from None
        if response.status_code not in {200, 201}:
            raise self._build_http_error(response, extra_scrub=extra_scrub)
        try:
            return response.json()
        except ValueError:
            raise StructMintError("Apify returned unexpected JSON output.") from None

    @staticmethod
    def _response_data(payload: Any) -> dict[str, Any]:
        """Extract an Apify data envelope.

        Args:
            payload: Parsed JSON response.

        Returns:
            The object under data.

        Raises:
            StructMintError: If the envelope has no data object.
        """
        data = payload.get("data") if isinstance(payload, dict) else None
        if not isinstance(data, dict):
            raise StructMintError("Apify returned an unexpected data envelope.")
        return data

    def _run_result(
        self,
        client: httpx.Client,
        actor: str,
        run_id: str,
        status: str,
        cap: float | None,
        *,
        wait_seconds: int = 0,
    ) -> ActorRunResult:
        """Collect a receipt or dataset for the same known Apify run.

        Args:
            client: HTTP client bound to Apify.
            actor: Canonical StructMint Actor identifier.
            run_id: Confirmed run ID returned by Apify.
            status: Last known status of this run.
            cap: Reported spend cap of this run in USD, if available.
            wait_seconds: Optional bounded delay when the run is active.

        Returns:
            Completed items or a receipt that permits recovery by the same ID.
        """
        path = f"/v2/actor-runs/{run_id}"
        try:
            if wait_seconds and (status in ACTIVE_RUN_STATUSES or status == "UNKNOWN"):
                data = self._response_data(self._request_json(
                    client, "GET", path, params={"waitForFinish": str(wait_seconds)}, timeout=STATUS_TIMEOUT,
                ))
                if data.get("id") != run_id or not isinstance(data.get("status"), str):
                    raise StructMintError("Apify returned an unexpected run status.")
                status = data["status"]
            if status in ACTIVE_RUN_STATUSES:
                return ActorRunResult(actor, [], cap, run_id, status, "PENDING")
            if status in FAILED_RUN_STATUSES:
                return ActorRunResult(actor, [], cap, run_id, status, "FAILED")
            if status != "SUCCEEDED":
                return ActorRunResult(actor, [], cap, run_id, status, "RESULT_UNAVAILABLE")
            items = self._request_json(client, "GET", f"{path}/dataset/items")
            if not isinstance(items, list):
                raise StructMintError("Apify returned an unexpected dataset.")
            rows = [item if isinstance(item, dict) else {"value": item} for item in items]
            return ActorRunResult(actor, rows, cap, run_id, status)
        except StructMintError:
            return ActorRunResult(actor, [], cap, run_id, status, "RESULT_UNAVAILABLE")

    def start_audio_run(
        self,
        actor_input: dict[str, Any],
        *,
        max_spend_usd: float,
        extra_scrub_values: tuple[str, ...] = (),
    ) -> ActorRunResult:
        """Start a capped Audio run once and wait at most one status check.

        Args:
            actor_input: Validated Audio Actor input.
            max_spend_usd: Maximum charge for this run.
            extra_scrub_values: Provider keys excluded from launch errors.

        Returns:
            The transcript or a receipt with the ID of the confirmed run.

        Raises:
            StructMintError: If Apify rejects or cannot confirm the launch.
        """
        actor = f"{ACTOR_NAMESPACE}~audio-podcast-transcriber"
        cap = validate_spend_cap(max_spend_usd)
        with httpx.Client(base_url=API_BASE_URL, transport=self._transport) as client:
            try:
                data = self._response_data(self._request_json(
                    client, "POST", f"/v2/actors/{actor}/runs",
                    params={"waitForFinish": "0", "maxTotalChargeUsd": format_spend_param(cap)},
                    payload=actor_input, extra_scrub=extra_scrub_values,
                ))
                run_id = data.get("id")
                if not isinstance(run_id, str) or not RUN_ID_PATTERN.fullmatch(run_id):
                    raise StructMintError("Apify did not return a valid run ID.")
            except StructMintError as exc:
                if exc.status_code in {400, 401, 402, 403}:
                    raise
                raise StructMintError(
                    "Apify did not confirm the Audio launch. Check the Actor's runs in Apify Console before submitting it again."
                ) from None
            status = data.get("status") if isinstance(data.get("status"), str) else "UNKNOWN"
            return self._run_result(client, actor, run_id, status, cap, wait_seconds=60)

    def read_audio_run(self, run_id: str) -> ActorRunResult:
        """Read an existing run of the StructMint Audio Actor using only GET requests.

        Args:
            run_id: Apify run ID from a prior invocation or the Audio run history.

        Returns:
            Available transcript or status receipt.

        Raises:
            StructMintInputError: If the run ID is invalid or belongs to another Actor.
            StructMintError: If Apify cannot provide or verify the run status.
        """
        if not RUN_ID_PATTERN.fullmatch(run_id):
            raise StructMintInputError("existing_run_id must be a valid Apify run ID.")
        actor = f"{ACTOR_NAMESPACE}~audio-podcast-transcriber"
        with httpx.Client(base_url=API_BASE_URL, transport=self._transport) as client:
            actor_data = self._response_data(self._request_json(client, "GET", f"/v2/actors/{actor}"))
            data = self._response_data(self._request_json(client, "GET", f"/v2/actor-runs/{run_id}"))
            if not actor_data.get("id") or data.get("id") != run_id or data.get("actId") != actor_data["id"]:
                raise StructMintInputError("existing_run_id must belong to StructMint Audio & Podcast Transcriber.")
            status = data.get("status")
            if not isinstance(status, str) or not status:
                raise StructMintError("Apify did not report the existing Audio run's status.")
            options = data.get("options")
            raw_cap = options.get("maxTotalChargeUsd") if isinstance(options, dict) else None
            cap = None
            if type(raw_cap) in (int, float) and 0 < raw_cap < math.inf:
                cap = raw_cap
            return self._run_result(client, actor, run_id, status, cap)
