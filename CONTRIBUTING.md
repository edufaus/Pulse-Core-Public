# Contributing to PulseCore

Thanks for your interest in PulseCore. This is a Bun-only monorepo for
agent-written iPhone home screen widgets.

## Requirements

- [Bun](https://bun.sh) `1.3.4+` (the only supported package manager — npm/yarn/pnpm are blocked)
- Xcode + an iOS Simulator for the mobile app
- A [Convex](https://convex.dev) project and a [Clerk](https://clerk.com) application for auth

## Setup

```sh
bun install
cp .env.example .env.local   # then fill in your own values (never commit .env.local)
```

Fill in `.env.local`:

- `CONVEX_URL` and `CONVEX_DEPLOYMENT` from your Convex project.
- `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, and `CLERK_JWT_ISSUER_DOMAIN` from Clerk.
- Set `CLERK_JWT_ISSUER_DOMAIN` in your Convex deployment env too (Convex dashboard → Settings → Environment Variables) so Convex trusts Clerk tokens.

The mobile app reads `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` from `apps/mobile/.env`.

## Running locally

```sh
bun run dev:mobile     # native iOS build (widgets do not work in Expo Go)
bun run dev:all        # local API + MCP services with a tunnel
bunx convex dev        # Convex functions in watch mode
```

The app talks to the hosted Railway API by default; you do not need to run the
server for normal app use.

## Before opening a pull request

Run the full verification suite — it must pass:

```sh
bun run verify
```

`verify` runs the secret scan, deploy/Docker/TestFlight config checks, preflight,
workspace + Convex typechecking, and the focused test suite.

For mobile widget behavior, unit tests are not enough — validate widget rendering
on a Simulator (and a physical iPhone for release-affecting changes).

## Repo shape

- `apps/mobile` — Expo app and iOS widget target
- `apps/api` — Elysia API for Convex-backed widget storage
- `apps/mcp` — hosted MCP server for agents
- `packages/contracts` — shared widget IDs, sizes, safety modes, upload rules
- `packages/agent-skill` — the agent skill and prompt assets
- `convex` — schema and functions

## Rules

- Do not commit secrets. Only `*.env.example` files with placeholders belong in git.
- Use Bun for everything; do not add npm/yarn/pnpm lockfiles.
- See [SECURITY.md](SECURITY.md) for reporting vulnerabilities.
