"""Dify ToolProvider implementation for StructMint Automation."""

from __future__ import annotations

from typing import Any

from dify_plugin import ToolProvider
from dify_plugin.errors.tool import ToolProviderCredentialValidationError

from structmint_client import StructMintApifyClient, StructMintError


class StructMintAutomationProvider(ToolProvider):
    """Validates Apify account access via read-only GET /v2/users/me."""

    def _validate_credentials(self, credentials: dict[str, Any]) -> None:
        """Validate the configured Apify API token against https://api.apify.com/v2/users/me.

        Args:
            credentials: Provider credential dictionary supplied by Dify.

        Raises:
            ToolProviderCredentialValidationError: When authentication fails or
                Apify cannot be reached.
        """
        raw_value = str(credentials.get("apify_api_token") or "").strip()
        try:
            client = StructMintApifyClient(bearer_value=raw_value)
            client.validate_account()
        except StructMintError as exc:
            err_msg = str(exc)
            raise ToolProviderCredentialValidationError(err_msg) from None
        except Exception as exc:  # noqa: BLE001
            err_msg = f"Unexpected validation error ({type(exc).__name__})."
            raise ToolProviderCredentialValidationError(err_msg) from None
