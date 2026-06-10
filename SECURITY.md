# Security Policy

PulseCore handles widget write tokens, user identifiers, optional email addresses, and user-generated widget image content. Treat security reports as private until a fix is available.

## Reporting

Do not open a public issue for a vulnerability. Email the maintainer or use the private security advisory channel for this repository when available.

Include:

- affected package or service
- reproduction steps
- expected impact
- logs or screenshots with credentials removed

## Sensitive Data

Never include these in issues, pull requests, logs, screenshots, or committed fixtures:

- `CONVEX_URL` values for private deployments
- `FETCH_MCP_TOKEN`
- `WIDGET_MCP_TOKEN`
- widget write tokens
- OpenAI API keys
- App Store Connect keys
- signing certificates, provisioning profiles, or `.p8`, `.p12`, `.mobileprovision` files
- encrypted widget root keys copied from the app

## Supported Security Modes

Fast mode stores readable image bytes on the server. Use it only when that tradeoff is acceptable.

Encrypted mode stores ciphertext on the server and decrypts on device before writing local widget files. The server must not receive plaintext for encrypted targets.

## Preflight

Run this before sharing builds or publishing the repo:

```sh
bun run verify
```

The preflight step checks for unsafe production app config, wrong package-manager state, missing release docs, and default cost controls.
