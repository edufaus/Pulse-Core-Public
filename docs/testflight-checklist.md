# TestFlight Checklist

## Build

- Confirm final app display name.
- Confirm bundle identifier and App Group identifier. The current provisioned TestFlight identifiers are `com.pulsecore.widgetsample`, `com.pulsecore.widgetsample.ExpoWidgetsTarget`, and `group.com.pulsecore.widgetsample`; they must match `apps/mobile/app.json`, native iOS entitlements, and App Store Connect.
- Confirm widget display names and supported families.
- Run `bun run preflight`.
- Run `bun run release:ready:external` on the maintainer machine and resolve missing CLI/auth/env inputs before hosted deploy or EAS build commands.
- Build with production API URL.
- Run `bun run testflight:check` from the repo root.
- Run `cd apps/mobile && bun run build:testflight`.
- Submit with `cd apps/mobile && bun run submit:testflight`.
- Confirm broad local networking exceptions are absent from the production app config.

## Backend

- API `/health` passes.
- MCP `/health` passes.
- API and MCP `/ready` report the expected release before debugging dependency health.
- Convex production deployment is live.
- `ENABLE_HOSTED_IMAGE_GENERATION=0` unless billing is ready; if temporarily enabled for a private beta, set a low `HOSTED_IMAGE_GENERATION_MONTHLY_LIMIT`.
- `MAX_ACTIVE_WIDGETS_PER_USER` is set.
- `MAX_WIDGET_IMAGE_BYTES` is set.
- Dynamic widget storage keeps only the latest image blob per widget target.
- MCP tokens are set and not shared publicly.
- Run `PUBLIC_APP_URL=https://... PUBLIC_MCP_URL=https://... EXPECTED_PULSECORE_RELEASE=<release> bun run smoke:deploy`.

## Product Smoke Test

- Install app on a physical iPhone.
- Link phone.
- Create a medium Fast mode widget.
- Copy widget-scoped prompt.
- Use MCP template rendering to upload an image.
- Add the matching iOS widget to the home screen.
- Tap refresh and confirm the widget updates. Fast-mode targets should prefer the App Group cached local file when available and fall back to the remote URL if caching fails.
- Create an encrypted medium widget, upload AES-256-GCM ciphertext with metadata, refresh, and confirm the widget renders from a local decrypted App Group file.
- Create a large widget and confirm the large family maps to Briefing.
- Rotate credentials and confirm old token writes fail.
- Tap delete account data, cancel the confirmation, and confirm data remains.
- Delete account data from the dashboard confirmation, then confirm widgets reset and old token writes fail.
- After the physical iPhone pass, run `PHYSICAL_IPHONE_WIDGET_VALIDATED=1 ENCRYPTED_WIDGET_DEVICE_VALIDATED=1 bun run release:status` and confirm those gates show as passed.

## Privacy

- Review `docs/privacy-policy.md` and confirm the TestFlight support channel, App Store support URL, and privacy contact are correct for the build.
- Privacy policy explains Fast mode, encrypted mode, agent tokens, local keys, retention, and deletion caveats.
- Review `docs/app-store-privacy-labels.md` and copy final answers into App Store Connect.
- App Store privacy labels include identifiers and user-provided content if applicable.
- Docs state encrypted mode is implemented but still needs real-device validation before production claims.
