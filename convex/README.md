# Convex Backend

Run from the repository root:

```sh
bunx convex dev
```

The Elysia server uses Convex for user records, widget upload metadata, and image storage. Elysia remains the public upload endpoint so it can enforce file size, MIME type, exact image dimensions, and agent rate limits before anything reaches Convex storage.
