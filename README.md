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
