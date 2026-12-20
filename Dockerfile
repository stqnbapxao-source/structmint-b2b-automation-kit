FROM node:22-slim AS builder

WORKDIR /app/packages/mcp-server

COPY packages/mcp-server/package.json packages/mcp-server/package-lock.json ./
RUN npm ci

COPY packages/mcp-server/tsconfig.json ./
COPY packages/mcp-server/src ./src
RUN npm run build

FROM node:22-slim AS runtime

LABEL org.opencontainers.image.source="https://github.com/stqnbapxao-source/structmint-b2b-automation-kit" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.title="StructMint MCP Server" \
      org.opencontainers.image.description="MIT open-source stdio MCP server exposing 16 StructMint tools (14 live Apify Actors + local catalog preview + read-run) with maxTotalChargeUsd spend caps." \
      io.modelcontextprotocol.server.name="io.github.stqnbapxao-source/structmint-media-pdf-mcp"

WORKDIR /app
ENV NODE_ENV=production

COPY packages/mcp-server/package.json packages/mcp-server/package-lock.json ./packages/mcp-server/
RUN npm --prefix /app/packages/mcp-server ci --omit=dev && npm cache clean --force

COPY --from=builder /app/packages/mcp-server/dist ./packages/mcp-server/dist
RUN chown -R node:node /app

USER node

CMD ["node", "packages/mcp-server/dist/index.js"]
