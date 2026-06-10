# Agent Instructions

PulseCore is a Bun-only monorepo. Use Bun for installs, scripts, tests, and local service commands.

## Current Docs

Use the `ctx7` CLI to fetch current documentation whenever working with a library, framework, SDK, API, CLI tool, or cloud service. This includes Expo, React Native, EAS, Convex, Elysia, Railway, MCP SDKs, and package configuration.

1. Resolve the library:

   ```sh
   npx ctx7@latest library <name> "<question>"
   ```

2. Fetch the relevant docs:

   ```sh
   npx ctx7@latest docs <libraryId> "<question>"
   ```

Do not use `ctx7` for plain refactors, business logic debugging, code review, or general programming concepts.

## Repo Shape

- `apps/mobile`: Expo app and iOS widgets.
- `apps/api`: public API service.
- `apps/mcp`: hosted MCP service.
- `convex`: Convex schema and functions.
- `packages/contracts`: shared widget contracts.
- `packages/agent-skill`: public agent skill and prompt assets.

## Verification

Run `bun run verify` before claiming a production or release-readiness change is complete. For mobile widget behavior, unit tests are not enough; validate on a physical iPhone or TestFlight build before marking that path fully shipped.
