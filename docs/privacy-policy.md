# PulseCore Privacy Policy Draft

Last updated: June 9, 2026

This draft is for TestFlight and early beta usage. Review it with counsel before public App Store release.

## What PulseCore Does

PulseCore lets a user create iPhone widget targets and ask an agent to generate images for those widgets. The service stores widget records and the latest uploaded widget image for each target. Using the app requires signing in.

## Authentication

PulseCore uses [Clerk](https://clerk.com) as its authentication provider. To use the app you create an account or sign in with an email address and password, which are collected and processed by Clerk. Your PulseCore account and widgets are tied to your verified Clerk identity — the server derives who you are only from a cryptographically verified Clerk session, never from a client-supplied email. Deleting your account in the app deletes your Clerk user as well.

## Data We Collect

Account and device setup:

- email address and password, handled by Clerk for authentication
- Clerk user ID and PulseCore-generated public user ID
- widget write token shown during setup or credential refresh, plus server-side token hash
- server URL selected in the app
- timestamps for account and widget updates

Widget configuration:

- widget ID
- display name
- widget family: small, medium, or large
- safety mode: Encrypted or Fast mode
- generation preference
- archive/update timestamps

Widget image data:

- Fast mode: readable PNG/JPEG/WebP image bytes
- Encrypted mode: encrypted image bytes, encryption scheme, key ID, nonce, ciphertext hash, byte size, MIME type, and version

Local-only device data:

- per-user encrypted-widget root key stored in iOS SecureStore
- decrypted widget image files written into the app's iOS App Group container so the widget extension can render them

## How We Use Data

We use this data to:

- link the app with widget upload credentials
- let agents upload images to the correct widget target
- serve the latest widget image to the app and widget extension
- enforce upload size, rate-limit, and active-widget caps
- troubleshoot service health and abuse

## Safety Modes

Fast mode stores normal readable image bytes on the server. Use Fast mode only when you are comfortable with the hosted service being able to process and serve the image.

Encrypted mode stores ciphertext on the server. The app decrypts the image on device and writes a local file for the widget extension. The server does not need the plaintext image or device root key for encrypted targets.

Encrypted mode has been validated decrypting and rendering on a real device.

## Agents And Tokens

Widget write tokens let an agent update a user's widgets. Treat copied setup prompts and widget-scoped prompts as sensitive. Anyone with a valid write token can upload or modify widget images for that user until the token is rotated.

The server stores widget write-token hashes for authorization checks, not recoverable plaintext write tokens. The app resumes saved local credentials without contacting the server. Relinking the app or rotating credentials mints a fresh token and invalidates old copied setup prompts.

Do not paste widget write tokens, MCP tokens, API keys, App Store credentials, or encrypted-widget root keys into public chats, issues, logs, or screenshots.

## Sharing

PulseCore does not sell personal data.

PulseCore may send data to service providers needed to run the product, such as:

- Clerk for account authentication (email, password, session management)
- hosting and API infrastructure
- Convex database/storage
- agent/MCP hosting infrastructure
- optional AI providers if hosted generation is explicitly enabled

Hosted AI image generation is disabled by default for public beta usage.

## Retention And Deletion

The service stores the latest widget image and widget records needed to keep widgets working. Uploading a replacement image deletes older stored image blobs for that widget target. Archived widgets are hidden from normal use.

Users can delete account data from the app dashboard. Deletion removes the hosted user record, widget records, widget image metadata, and stored widget image blobs for that public user ID. The app also removes saved registration credentials and the local encrypted-widget root key from SecureStore.

Backups, logs, and provider retention windows may keep limited operational records for a period of time.

## Security

PulseCore uses bearer tokens for widget writes and stores encrypted-widget root keys locally on device. See `SECURITY.md` for vulnerability reporting and sensitive-data handling.

## Children

PulseCore is not intended for children under 13.

## Contact

For TestFlight and early beta access, use TestFlight feedback or the support channel that provided the invite. Security reports should follow `SECURITY.md`.

Before public App Store release, configure the App Store Connect support URL and privacy contact to point at the maintained public support channel for that release.
