# PulseCore MCP Server

Hosted MCP endpoints:

```text
https://pulsecore-mcp-production.up.railway.app/fetch/mcp
https://pulsecore-mcp-production.up.railway.app/widget/mcp
```

Environment variables:

```sh
MCP_SERVICE=1
PULSECORE_API_URL=https://pulsecore-server-production.up.railway.app
FETCH_MCP_TOKEN=<secret>
WIDGET_MCP_TOKEN=<secret>
MAX_WIDGET_IMAGE_BYTES=2097152
ENABLE_HOSTED_IMAGE_GENERATION=0
```

The fetch MCP is a bearer-authenticated generic HTTP proxy.

The widget MCP is constrained to PulseCore widget operations.

Dynamic widget targets are the preferred model:

- `list_widgets`
- `create_widget`
- `update_widget_settings`
- `delete_widget`
- `upload_widget_image_v2`
- `create_widget_upload_v2`
- `upload_widget_image_from_url_v2`
- `verify_widget_image_v2`
- `render_template_widget`
- `render_and_upload_template_widget`

Agents should call `list_widgets`, choose a `widgetId`, generate the exact size for that widget's family, upload to the V2 endpoint, then verify. For simple headline, timeline, metric, or briefing-list widgets, prefer `render_and_upload_template_widget`; it avoids hosted image generation cost and returns exact-size PNGs quickly.

Legacy Glance/Briefing tools remain available for compatibility:

- `get_widget_sizes`
- `get_widget_status`
- `get_widget_urls`
- `upload_widget_image`
- `create_widget_upload`
- `upload_widget_image_from_url`
- `verify_widget_image`

Hosted OpenAI image generation is disabled by default. `generate_widget_image` and `generate_and_upload_widget_image` return a coming-soon response unless `ENABLE_HOSTED_IMAGE_GENERATION=1` is set.

Set the OpenAI key in the repo root `.env.local` for local runs:

```sh
OPENAI_API_KEY=sk-...
ENABLE_HOSTED_IMAGE_GENERATION=1
```

For Railway, set `OPENAI_API_KEY` on the MCP service (`MCP_SERVICE=1`). Optional model overrides are `OPENAI_RESPONSES_MODEL` and `OPENAI_IMAGE_MODEL`.

Efficient upload order:

1. `upload_widget_image_from_url_v2` fetches a hosted image server-side and forwards it to a `widgetId`.
2. `create_widget_upload_v2` returns a one-use raw-byte upload URL valid for 10 minutes.
3. `upload_widget_image_v2` accepts base64 and should be treated as fallback only.

For structured content, `render_and_upload_template_widget` is usually fastest and cheapest.

Encrypted uploads must include metadata:

- `encrypted: true`
- `encryptionScheme: aes-256-gcm`
- `keyId`
- `nonce` as a base64url 12-byte AES-GCM nonce
- `contentSha256` as a 64-character hex SHA-256 digest of the encrypted bytes

For encrypted widgets, upload ciphertext with the 16-byte GCM auth tag appended and use `application/octet-stream`. The PulseCore API stores encrypted bytes without image fitting, then the app decrypts and caches plaintext into its iOS App Group container.

Raw upload example:

```sh
curl -X POST "<uploadUrl>" \
  -H "Content-Type: image/png" \
  --data-binary "@glance-medium.png"
```
