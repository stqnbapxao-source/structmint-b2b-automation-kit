"""Shared base class for StructMint Dify tool implementations."""

from __future__ import annotations

from collections.abc import Generator
from typing import Any

from dify_plugin import Tool
from dify_plugin.entities.tool import ToolInvokeMessage

from structmint_client import (
    DEFAULT_SPEND_CAP_USD,
    ActorRunResult,
    StructMintApifyClient,
)


class StructMintBaseTool(Tool):
    """Shared execution lifecycle for first-party StructMint Apify tools.

    Subclasses set ``actor_slug`` and implement ``build_actor_input`` and
    ``format_summary`` (plus optional ``build_extra_variables``).
    """

    actor_slug: str = ""
    default_spend_cap_usd: float = DEFAULT_SPEND_CAP_USD

    def build_actor_input(
        self,
        params: dict[str, Any],
    ) -> tuple[dict[str, Any], float, tuple[str, ...]]:
        """Build and validate the Apify Actor input payload from Dify parameters.

        Args:
            params: Raw Dify tool parameter mapping.

        Returns:
            Tuple of ``(actor_input_dict, max_spend_usd, extra_scrub_values)``.
        """
        raise NotImplementedError

    def build_extra_variables(self, result: ActorRunResult) -> dict[str, Any]:
        """Return optional tool-specific workflow output variables.

        Args:
            result: Completed Actor run result.

        Returns:
            Mapping of additional Dify output variable names to values.
        """
        return {}

    def format_summary(self, result: ActorRunResult) -> str:
        """Render a concise plain-text summary for Agent and Chatflow consumers.

        Args:
            result: Completed Actor run result.

        Returns:
            Human-readable summary string.
        """
        return (
            f"Completed {result.actor_slug}: returned {len(result.items)} item(s) "
            f"(spend cap ${result.max_spend_usd:.2f})."
        )

    def _create_client(self) -> StructMintApifyClient:
        """Instantiate a StructMintApifyClient from Dify runtime provider settings."""
        provider_settings = getattr(self.runtime, "credentials", None) or {}
        auth_val = str(provider_settings.get("apify_api_token") or "")
        return StructMintApifyClient(bearer_value=auth_val)

    def _invoke(
        self,
        tool_parameters: dict[str, Any],
    ) -> Generator[ToolInvokeMessage, None, None]:
        """Validate inputs, run the StructMint Actor, and yield Dify messages.

        Args:
            tool_parameters: Parameters passed by Dify Workflow or Agent runtime.

        Yields:
            Variable messages, JSON payload message, and text summary message.
        """
        result = self.execute_actor(tool_parameters)

        yield self.create_variable_message("items", result.items)
        yield self.create_variable_message("item_count", len(result.items))
        yield self.create_variable_message("actor_slug", result.actor_slug)
        if result.max_spend_usd is not None:
            yield self.create_variable_message("max_spend_usd", result.max_spend_usd)

        for var_name, var_value in self.build_extra_variables(result).items():
            yield self.create_variable_message(var_name, var_value)

        receipt = {}
        if result.run_id:
            receipt = {
                "run_id": result.run_id,
                "run_status": result.run_status,
                "run_url": f"https://console.apify.com/view/runs/{result.run_id}",
                "result_state": result.result_state,
            }
            for name, value in receipt.items():
                yield self.create_variable_message(name, value)

        yield self.create_json_message(
            {
                "actor_slug": result.actor_slug,
                "item_count": len(result.items),
                "max_spend_usd": result.max_spend_usd,
                "items": result.items,
                **receipt,
            }
        )
        yield self.create_text_message(self.format_summary(result))

    def execute_actor(self, params: dict[str, Any]) -> ActorRunResult:
        """Execute the configured Actor synchronously by default.

        Args:
            params: Tool inputs supplied by Dify.

        Returns:
            Completed Actor items.

        Raises:
            StructMintError: If validation, authentication, or execution fails.
        """
        actor_input, spend_cap, scrub_values = self.build_actor_input(params)
        client = self._create_client()
        return client.run_actor_sync(
            self.actor_slug, actor_input, max_spend_usd=spend_cap, extra_scrub_values=scrub_values,
        )
