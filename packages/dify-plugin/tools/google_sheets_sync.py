"""Google Sheets Dataset Sync tool backed by structmint~google-sheets-dataset-sync."""

from __future__ import annotations

import json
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
    parse_records_json,
    validate_http_urls,
    validate_spend_cap,
)

OPERATION_MODES = (
    "import_public",
    "export_service_account",
    "import_service_account",
    "export_apps_script",
)
WRITE_MODES = ("append", "replace", "upsert")
VALUE_INPUT_OPTIONS = ("USER_ENTERED", "RAW")


class GoogleSheetsSyncTool(base.StructMintBaseTool):
    """Import from or export/upsert to Google Sheets via StructMint on Apify."""

    actor_slug = "google-sheets-dataset-sync"
    default_spend_cap_usd = 0.15

    def build_actor_input(
        self,
        params: dict[str, Any],
    ) -> tuple[dict[str, Any], float, tuple[str, ...]]:
        """Validate Dify parameters and build the google-sheets-dataset-sync payload.

        Args:
            params: Tool input parameters from Dify.

        Returns:
            Tuple of ``(actor_input, max_spend_usd, extra_scrub_values)``.

        Raises:
            StructMintInputError: If required mode fields, URLs, credentials, or
                bounds are invalid.
        """
        operation_mode = parse_choice(
            params.get("operation_mode"),
            "operation_mode",
            OPERATION_MODES,
            default="import_public",
        )
        write_mode = parse_choice(
            params.get("write_mode"),
            "write_mode",
            WRITE_MODES,
            default="append",
        )
        dry_run = parse_bool(params.get("dry_run"), default=False)

        spreadsheet_ref = str(params.get("spreadsheet_url_or_id") or "").strip()
        if spreadsheet_ref.lower().startswith(("http://", "https://")):
            validate_http_urls([spreadsheet_ref], "spreadsheet_url_or_id")

        is_export_mode = operation_mode in {"export_service_account", "export_apps_script"}
        is_sa_mode = operation_mode in {"export_service_account", "import_service_account"}
        needs_spreadsheet = (
            operation_mode in {"import_public", "import_service_account"}
            or (operation_mode == "export_service_account" and not dry_run)
        )
        if needs_spreadsheet and not spreadsheet_ref:
            raise StructMintInputError(
                f"spreadsheet_url_or_id is required when operation_mode is '{operation_mode}'."
            )

        sheet_name = str(params.get("sheet_name") or "").strip()
        gid = str(params.get("gid") or "").strip()
        if gid and not gid.isdigit():
            raise StructMintInputError("gid must be a numeric worksheet ID (for example '0').")

        dataset_id = str(params.get("source_dataset_id") or "").strip()
        records = parse_records_json(params.get("records_json"))
        source_url = str(params.get("source_url") or "").strip()
        if source_url:
            validate_http_urls([source_url], "source_url")

        if is_export_mode and not dataset_id and not records and not source_url:
            raise StructMintInputError(
                "Export modes require at least one source: source_dataset_id, records_json, or source_url."
            )

        primary_key_column = str(params.get("primary_key_column") or "").strip()
        if is_export_mode and write_mode == "upsert" and not primary_key_column:
            raise StructMintInputError(
                "primary_key_column is required when write_mode is 'upsert'."
            )

        spend_cap = validate_spend_cap(
            params.get("max_spend_usd"),
            default_cap=self.default_spend_cap_usd,
        )
        max_rows = parse_int_in_range(params.get("max_rows"), "max_rows", 1, 250000, default=50000)
        deduplicate_by_column = str(params.get("deduplicate_by_column") or "").strip()
        flatten_nested_objects = parse_bool(params.get("flatten_nested_objects"), default=True)
        raw_delimiter = params.get("array_join_delimiter")
        array_join_delimiter = ", " if raw_delimiter is None else str(raw_delimiter)
        columns = parse_csv_or_line_list(params.get("columns"))
        exclude_columns = parse_csv_or_line_list(params.get("exclude_columns"))
        value_input_option = parse_choice(
            params.get("value_input_option"),
            "value_input_option",
            VALUE_INPUT_OPTIONS,
            default="USER_ENTERED",
        )
        infer_types = parse_bool(params.get("infer_types"), default=True)
        chunk_size = parse_int_in_range(params.get("chunk_size"), "chunk_size", 50, 5000, default=5000)
        max_retries = parse_int_in_range(params.get("max_retries"), "max_retries", 0, 8, default=4)
        watch_mode = parse_bool(params.get("watch_mode"), default=False)
        only_new = parse_bool(params.get("only_new"), default=True)
        watch_state_key = (
            str(params.get("watch_state_key") or "default-gsheets-watch").strip()
            or "default-gsheets-watch"
        )

        payload: dict[str, Any] = {
            "operationMode": operation_mode,
            "sheetName": sheet_name,
            "gid": gid,
            "writeMode": write_mode,
            "dryRun": dry_run,
            "maxRows": max_rows,
            "primaryKeyColumn": primary_key_column,
            "deduplicateByColumn": deduplicate_by_column,
            "flattenNestedObjects": flatten_nested_objects,
            "arrayJoinDelimiter": array_join_delimiter,
            "columns": columns,
            "excludeColumns": exclude_columns,
            "valueInputOption": value_input_option,
            "inferTypes": infer_types,
            "chunkSize": chunk_size,
            "maxRetries": max_retries,
            "watchMode": watch_mode,
            "onlyNew": only_new,
            "watchStateKey": watch_state_key,
            "maxTotalChargeUsd": spend_cap,
        }
        if spreadsheet_ref:
            payload["spreadsheetUrlOrId"] = spreadsheet_ref
        if dataset_id:
            payload["sourceDatasetId"] = dataset_id
        if records:
            payload["records"] = records
        if source_url:
            payload["sourceUrl"] = source_url

        extra_scrub: list[str] = []
        sa_raw = str(params.get("service_account_json") or "").strip()
        if is_sa_mode and not (operation_mode == "export_service_account" and dry_run) and not sa_raw:
            raise StructMintInputError(
                f"service_account_json is required when operation_mode is '{operation_mode}'."
            )
        if sa_raw:
            try:
                parsed_sa = json.loads(sa_raw)
            except json.JSONDecodeError:
                raise StructMintInputError("service_account_json must be valid JSON.") from None
            if not isinstance(parsed_sa, dict):
                raise StructMintInputError("service_account_json must be a JSON object.")
            payload["serviceAccountJson"] = sa_raw
            extra_scrub.append(sa_raw)
            inner_material = parsed_sa.get("private_key")
            if isinstance(inner_material, str) and inner_material.strip():
                extra_scrub.append(inner_material.strip())

        apps_script_url = str(params.get("apps_script_url") or "").strip()
        if operation_mode == "export_apps_script" and not dry_run and not apps_script_url:
            raise StructMintInputError(
                "apps_script_url is required when operation_mode is 'export_apps_script'."
            )
        if apps_script_url:
            validate_http_urls([apps_script_url], "apps_script_url", require_https=True)
            payload["appsScriptUrl"] = apps_script_url

        hook_val = str(params.get("webhook_secret") or "").strip()
        if hook_val:
            payload["webhookSecret"] = hook_val
            extra_scrub.append(hook_val)

        return payload, spend_cap, tuple(extra_scrub)

    def format_summary(self, result: ActorRunResult) -> str:
        """Render a concise summary for either imported rows or export sync receipts."""
        count = len(result.items)
        if count == 1 and isinstance(result.items[0], dict) and "rowsSynced" in result.items[0]:
            receipt = result.items[0]
            mode = receipt.get("operationMode") or "export"
            status = receipt.get("status") or "SUCCEEDED"
            synced = receipt.get("rowsSynced", 0)
            inserted = receipt.get("rowsInserted", 0)
            updated = receipt.get("rowsUpdated", 0)
            return (
                f"Google Sheets Sync [{mode}] finished with status {status}: "
                f"{synced} row(s) synced ({inserted} inserted, {updated} updated) "
                f"under ${result.max_spend_usd:.2f} spend cap."
            )
        sample_cols: list[str] = []
        if result.items and isinstance(result.items[0], dict):
            sample_cols = list(result.items[0].keys())[:8]
        cols_note = f" Columns: {', '.join(sample_cols)}." if sample_cols else ""
        return (
            f"Google Sheets Sync returned {count} row(s) "
            f"(spend cap ${result.max_spend_usd:.2f}).{cols_note}"
        )
