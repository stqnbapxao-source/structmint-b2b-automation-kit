# Security Policy

## Supported Versions

| Component | Supported Versions |
| --- | --- |
| CLI & Skill Kit (`structmint-b2b-automation-kit`) | `1.2.x` (`main` branch, pinned ref `#mcp-v1.2.0`+) |
| Remote Streamable HTTP MCP Server | Latest deployed Worker release |

## Security Practices

- **No credential persistence:** Both the stdio CLI and remote MCP server accept an Apify API token strictly at runtime (`APIFY_TOKEN` environment variable or request `Authorization: Bearer <token>` header) and never write tokens to disk or logs.
- **Error token redaction:** Upstream HTTP error bodies are sanitized before being returned to MCP clients so bearer/token strings are redacted (`[REDACTED]` / `[REDACTED_TOKEN]`).
- **Spend caps:** Every hosted Actor invocation enforces `maxTotalChargeUsd` (default capped per tool) so runaway loops cannot trigger unexpected charges.
- **Zero-PII default policy:** Document and OCR Actors operate on user-supplied URLs and do not transmit files to third-party analytics endpoints.

## Reporting a Vulnerability

If you discover a security vulnerability, secret leakage vector, or SSRF/injection issue in this repository or any StructMint Apify Actor:

1. **Do not** open a public GitHub issue with exploit details.
2. Email **stqn.bapxao@gmail.com** or use GitHub Private Vulnerability Reporting on `stqnbapxao-source/structmint-b2b-automation-kit`.
3. Include steps to reproduce and affected file/endpoint. We aim to acknowledge reports within 48 hours and ship fixes within 7 days.
