# Security

PulseCore has two safety modes for widget images.

## Fast Mode

Fast mode stores normal image bytes on the hosted service. The server can resize/compress images and serve them directly to iOS widgets. The app also attempts to cache public-readable widget images into the iOS App Group shared container so the widget extension can read local `file://` images when available, with remote URLs as fallback.

Server visibility in Fast mode:

- image bytes
- MIME type
- upload size
- widget ID
- user public ID
- upload timing

## Encrypted Mode

Encrypted mode is the intended privacy path. The server stores encrypted bytes and metadata, and must not need the image key.

Encrypted upload metadata is required:

- `x-postcore-encrypted: 1`
- `x-postcore-encryption-scheme`
- `x-postcore-key-id`
- `x-postcore-nonce`
- `x-postcore-content-sha256`

`x-postcore-content-sha256` must be a 64-character hex SHA-256 digest of the encrypted bytes.

The app creates a per-user 32-byte device root key in Secure Store and exposes a non-secret local key ID in the dashboard. Widget-scoped encrypted prompts include the root key for the user's current agent session. The hosted server only receives ciphertext, nonce, key ID, and content hash.

Encrypted image display path:

- agent creates exact-size PNG/JPEG/WebP bytes
- agent encrypts those bytes with AES-256-GCM using a fresh 12-byte nonce
- agent uploads ciphertext with the 16-byte GCM tag appended
- server stores encrypted bytes without resizing or inspecting pixels
- app downloads from the PulseCore image endpoint
- app validates SHA-256 of ciphertext, decrypts locally, writes plaintext image bytes into the iOS App Group container, and passes only the local `file://` path to the widget extension

Remaining caveat: this path still needs real-device and TestFlight validation across widget sizes before encrypted mode should be called production-proven.

## Tokens

Widget write tokens are bearer credentials. Treat them as write access to a user's widgets.

The API returns a widget write token to the app during registration or credential refresh. Convex stores only the token hash for authorization checks; it does not store recoverable plaintext widget write tokens. Relinking an existing email or public user ID mints a fresh token rather than recovering an old plaintext token.

After deploying the hash-only token change over an older deployment, run the guarded maintenance cleanup once:

```sh
PULSECORE_MAINTENANCE_TOKEN=<same-token-set-on-convex> CONVEX_PROD=1 bun run maintenance:clear-plaintext-tokens
```

This clears legacy plaintext `writeToken` fields from existing Convex `widgetUsers` rows.

Rules:

- Never log bearer tokens.
- Never include tokens in screenshots.
- Rotate credentials from the app if an agent receives a 401 or a token is exposed. Rotation invalidates old copied agent prompts.
- Keep MCP service tokens separate from widget write tokens.

## Account Deletion

The dashboard can delete account data with the current widget write token. The server removes the user record, widget records, widget image metadata, and stored widget image blobs for that public user ID. The app removes saved registration credentials and the local encrypted-widget root key from Secure Store after the server confirms deletion.

## Cost And Abuse Controls

Current controls:

- per-widget upload rate limit
- MCP request rate limits
- max widget image bytes
- active widget cap per user
- hosted image generation disabled by default
- short-lived direct upload tickets

Hosted image generation should stay disabled for public usage until there is billing, durable quota enforcement, and monitoring. The MCP service has `HOSTED_IMAGE_GENERATION_MONTHLY_LIMIT` as a conservative Convex-backed cap for beta safety, but do not treat that as a complete billing system.
