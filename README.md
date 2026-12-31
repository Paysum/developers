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

Use both OpenAPI files from the same release. The [public reference](https://api.paysum.io/openapi.json) describes v1, including checkout, licensing, the public catalog and webhook examples. Download the [Store API registry](https://api.paysum.io/v1/openapi.json) without a key. An authenticated download only contains the operations available to that key. When the registry changes, run `node scripts/sync-store-reference.mjs /path/to/store-openapi.json` from the Web repository before exporting the public reference. Append `--check` to validate the saved snapshot. Run the owner reference, directory and preview builds before generating translated Markdown. The owner reference uses `x-owner-only` and `x-store-operation`. It refreshes the generated endpoint pages, permission index and both navigation trees. Keep longer examples and dashboard workflow notes in `api/dashboard.mdx` and its Web copy. Run the owner build with a final `--check` argument to detect drift without changing files.

```sh
npm run build:owner -- /path/to/openapi.json ../web/apps/web
npm run build:directory -- /path/to/store-openapi.json /path/to/openapi.json ../web/apps/web/content/docs
npm run build:previews -- /path/to/openapi.json
node --test scripts/preview-format.test.mjs scripts/check-openapi.test.mjs
```

Each operation needs a unique page listed in `docs.json` and linked through OpenAPI `externalDocs`. Start the page with its HTTP method and path in inline code. The build checks page coverage and updates Mintlify’s cURL, JavaScript, Python and JSON examples, the quickstart, webhook payloads and the browser editor. Keep explanatory copy outside the generated blocks. The editor uses sample data locally. Store deletion, stock item access and requests with write-only values have no editor. Only the checkout demo opens an iframe.

The [Store API directory](api/operations.mdx) covers all scoped operations. Only operations with `x-mcp-tool` belong in [the tool table](mcp/tools.mdx). Keep owner permissions in the HTTP reference and [the dashboard guide](api/dashboard.mdx). The directory build validates both OpenAPI documents offline. It checks the examples against their JSON schemas, compares the shared requests and responses with the API registry and checks the group and category schemas for agreement. It verifies the tool table before writing any Markdown. Omit the final Web content path when generating only the Mintlify directory.

The [product groups walkthrough](api/group-quickstart.mdx) includes a [Node 24 TypeScript example](examples/product-groups.zip). When refreshing the zip, replace its `paysum-openapi.json` with the full export and run `npx openapi-typescript@7.13.0 paysum-openapi.json -o paysum-api.d.ts`. Check the example with `npm ci` and `npm run check`. Include just the README, manifests, tsconfig, client, declarations and OpenAPI file.

To create a single file for an API client, append an output filename such as `../paysum-openapi.json` after the Web content path in `build:directory`. Use `""` for the Web path to skip the Web copy. This export includes scoped store operations, payments, licensing and webhook examples. Published operation IDs stay stable. The `x-mcp-tool` field identifies the corresponding seller tool where one exists.
