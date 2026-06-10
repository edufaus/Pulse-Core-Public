FROM oven/bun:1.3.4-alpine

WORKDIR /app

COPY package.json bun.lock bunfig.toml ./
COPY apps/api/package.json apps/api/package.json
COPY apps/mcp/package.json apps/mcp/package.json
COPY packages/contracts/package.json packages/contracts/package.json
COPY packages/agent-skill/package.json packages/agent-skill/package.json
COPY apps/mobile/package.json apps/mobile/package.json
COPY apps/mobile/scripts apps/mobile/scripts
COPY scripts scripts

RUN bun install --frozen-lockfile

COPY . .

ENV NODE_ENV=production

CMD ["sh", "-c", "if [ \"$MCP_SERVICE\" = \"1\" ]; then bun apps/mcp/src/index.ts; else bun apps/api/src/index.ts; fi"]
