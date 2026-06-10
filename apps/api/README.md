# PulseCore API

Elysia API for agent-written iPhone widget images. It validates uploads, rate limits agents, then stores widget images in Convex. It is Bun-only and can be hosted on Railway, Fly, Render, or any container host that runs `bun src/index.ts`.

## Hosted API

The public API may be hosted on Railway:

```sh
https://pulsecore-server-production.up.railway.app
```

For your own deployment, set Convex storage with:

```sh
CONVEX_URL=https://your-convex-deployment.convex.cloud
```

## Local Run

```sh
bun install
bun run dev:all
```

The mobile app should use the Railway URL for normal app use. Local run is only for API development.

## Network access

The server binds to `0.0.0.0` by default so phones and agents on your LAN can reach it. Leave `PUBLIC_APP_URL` empty to auto-detect your Mac's LAN IP, or set it explicitly for production.

`GET /v1/info` returns localhost and network URLs for the mobile app to discover.

## Account Deletion

`DELETE /v1/users/:publicUserId` requires `Authorization: Bearer <widget write token>`.

It deletes:

- the user record
- widget records
- widget image metadata
- stored widget image blobs

The mobile app also clears saved registration credentials and the local encrypted-widget root key after a successful deletion response.
