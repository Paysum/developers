# Paysum docs

MDX source for the Paysum guides and API reference. The same files render in the product docs.

## Update translated docs

When adding or changing guides, update the matching language catalogues in the storefront repository. Run these commands from this repository with storefront checked out beside it.

```sh
npm ci
npm run build:markdown -- ../storefront/edge/i18n/docs
(cd ../storefront && node --test edge/language-markdown.test.mjs)
```

The build follows the published navigation in `docs.json`. It generates `articles.json` for search and `markdown.json` for translated copy, Markdown downloads and text indexes. Missing phrases stop the build. Keep code, parameter names and examples literal. Review both generated files in the storefront change and publish them alongside the matching Docs changes.

Run `npm run build:search` when you change the search client and `npm run build:icons` when you change the provider icon set.

## Refresh API previews

Use both OpenAPI files from the same revision. The public reference comes from `/openapi.json`. Download the full Store API registry from `/v1/openapi.json` without a key. An authenticated download only contains the operations available to that key. Run both builds before generating translated Markdown.

```sh
npm run build:directory -- /path/to/store-openapi.json /path/to/openapi.json ../web/apps/web/content/docs
npm run build:previews -- /path/to/openapi.json
node --test scripts/preview-format.test.mjs scripts/check-openapi.test.mjs
```

Each operation needs a page listed in `docs.json`. Start the page with its HTTP method and path in inline code. The build updates Mintlify’s `RequestExample` and `ResponseExample` blocks, the quickstart, the webhook payloads and the browser editor. Keep explanatory copy outside the generated blocks. The editor uses sample data locally. Only the checkout demo opens an iframe.

The [Store API directory](api/operations.mdx) covers all scoped operations. Edit the purpose and the optional reference link in [the tool table](mcp/tools.mdx). The directory build validates both OpenAPI documents offline. It checks the examples against their JSON schemas, compares the shared requests and responses with the API registry and checks the group and category schemas for agreement. It verifies the tool table before writing any Markdown. Omit the final Web content path when generating only the Mintlify directory.

To create a single file for an API client, append an output filename such as `../paysum-openapi.json` after the Web content path in `build:directory`. Use `""` for the Web path to skip the Web copy. This export includes scoped store operations, payments, licensing and webhook examples. Published operation IDs stay stable. The `x-mcp-tool` field identifies the corresponding seller tool where one exists.
