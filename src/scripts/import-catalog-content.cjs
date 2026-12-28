// One-time, explicit import. Only edits drafts and never runs during server startup.
const { existsSync } = require('node:fs');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { isDeepStrictEqual } = require('node:util');
const sources = {
  uk: require('../seed/catalog-content/uk.json'),
  ru: require('../seed/catalog-content/ru.json'),
};

function getBuild() {
  // Use the same compiled server as "strapi start". Loading the TypeScript compiler
  // in this process can exhaust the heap before the first database query.
  const appDir = path.resolve(__dirname, '../..');
  const distDir = path.join(appDir, 'dist');
  const schemas = ['category', 'solution', 'product', 'blog-post', 'home-page', 'categories-page'];
  const ready = existsSync(path.join(distDir, 'config/database.js')) &&
    existsSync(path.join(distDir, 'src/index.js')) &&
    schemas.every((name) => {
      const file = `src/api/${name}/content-types/${name}/schema.json`;
      const compiled = path.join(distDir, file);
      return existsSync(compiled) && isDeepStrictEqual(require(compiled), require(path.join(appDir, file)));
    });
  if (!ready) {
    throw new Error('Missing or outdated Strapi build. Run "npm run build" in the build step before importing.');
  }
  return { appDir, distDir };
}

async function importCatalogContent(app) {
  const store = app.store({ type: 'core', name: 'kidsfera', key: 'catalog-content-v1' });
  if (await store.get()) {
    console.log('Catalog import already completed for this database. Skipping.');
    return 0;
  }

  const documents = (kind) => app.documents(`api::${kind}.${kind}`);
  const solutionIds = new Map();
  let changed = 0;

  await app.db.transaction(async () => {
    for (const [locale, source] of Object.entries(sources)) {
      const draft = { locale, status: 'draft' };
      const entries = async (kind, fields, populate = ['relatedLinks'], slugs) => {
        const list = await documents(kind).findMany({
          ...draft, fields: ['slug', ...fields], populate,
          ...(slugs ? { filters: { slug: { $in: slugs } } } : {}),
        });
        return new Map(list.map((item) => [item.slug, item]));
      };
      const categories = await entries('category', ['name', 'pageHeading', 'description', 'seoContent'],
        ['relatedLinks', 'seo']);
      const productSlugs = new Set([
        ...Object.keys(source.products),
        ...Object.values(source.solutions).flatMap((solution) => solution.products),
      ]);
      const products = await entries('product', [], ['relatedLinks'], [...productSlugs]);
      if (!categories.size || !products.size) {
        throw new Error(`Missing ${locale} catalog. Import the original categories and products first.`);
      }
      const articles = await entries('blog-post', [], ['relatedLinks'], Object.keys(source.articles));
      const projects = await entries('project', ['title', 'location'], []);
      const solutions = await entries('solution', ['heading'], []);
      console.log(`Preparing catalog drafts for ${locale}...`);
      const labels = new Map();
      for (const [slug, item] of categories) {
        if (!item.seo?.noIndex) labels.set('/categories/' + slug, item.name);
      }
      for (const [slug, item] of projects) {
        labels.set('/projects/' + slug, [item.title, item.location].filter(Boolean).join(' · '));
      }
      for (const [slug, item] of Object.entries(source.solutions)) {
        labels.set('/solutions/' + slug, solutions.get(slug)?.heading || item.heading);
      }

      function group(paths, title = source.relatedTitle) {
        const items = paths.filter((href) => labels.has(href)).map((href) => ({
          label: labels.get(href), href,
        }));
        return items.length ? { title, items } : null;
      }

      async function patch(kind, item, data, links, title) {
        if (!item) return;
        if (!item.relatedLinks) {
          const block = group(links, title);
          if (block) data.relatedLinks = block;
        }
        if (!Object.keys(data).length) return;
        await documents(kind).update({ ...draft, documentId: item.documentId, data });
        changed++;
      }

      for (const [slug, { links, products: slugs, ...fields }] of Object.entries(source.solutions)) {
        const existing = solutions.get(slug);
        if (existing) {
          solutionIds.set(slug, existing.documentId);
          continue;
        }
        const data = {
          ...fields, slug, relatedLinks: group(links),
          products: slugs.filter((key) => products.has(key)).map((key) => ({
            documentId: products.get(key).documentId, locale,
          })),
        };
        const service = documents('solution');
        const result = solutionIds.has(slug)
          ? await service.update({ ...draft, documentId: solutionIds.get(slug), data })
          : await service.create({ ...draft, data });
        solutionIds.set(slug, result.documentId);
        changed++;
      }

      for (const [slug, copy] of Object.entries(source.categories)) {
        const category = categories.get(slug);
        if (!category) continue;
        const data = {};
        if (!category.pageHeading) data.pageHeading = copy.pageHeading;
        if (!category.seoContent) data.seoContent = copy.seoContent;
        if (category.description === copy.previousDescription) data.description = copy.description;

        // Keep custom metadata, social images and index settings intact.
        const seo = category.seo;
        if (seo) {
          const edits = {};
          if (seo.metaTitle === category.name + ' | Kidsfera' ||
              (copy.previousMetaTitle && seo.metaTitle === copy.previousMetaTitle)) {
            edits.metaTitle = (category.pageHeading || copy.pageHeading) + ' | Kidsfera';
            if (seo.ogTitle === seo.metaTitle) edits.ogTitle = edits.metaTitle;
          }
          if (seo.metaDescription === copy.previousDescription) {
            edits.metaDescription = data.description || category.description;
            if (seo.ogDescription === seo.metaDescription) edits.ogDescription = edits.metaDescription;
          }
          if (Object.keys(edits).length) data.seo = { id: seo.id, ...edits };
        }
        await patch('category', category, data, copy.links);
      }

      for (const [slug, paths] of Object.entries(source.products)) {
        await patch('product', products.get(slug), {}, paths);
      }
      for (const [slug, paths] of Object.entries(source.articles)) {
        await patch('blog-post', articles.get(slug), {}, paths);
      }
      const popular = Object.keys(source.solutions).map((slug) => '/solutions/' + slug);
      for (const kind of ['home-page', 'categories-page']) {
        const page = await documents(kind).findFirst({ ...draft, populate: ['relatedLinks'] });
        await patch(kind, page, {}, popular, source.popularTitle);
      }
    }
    await store.set({ value: true });
  });
  return changed;
}

async function main() {
  process.env.STRAPI_SEED_DEMO_CONTENT = 'false';
  const build = getBuild();
  console.log('Loading prebuilt Strapi server from dist...');
  const { createStrapi } = require('@strapi/core');
  const app = await createStrapi(build).load();
  try {
    console.log('Catalog drafts updated:', await importCatalogContent(app));
  } finally {
    // Strapi queues document event reads after commit. Let those finish before closing Knex.
    const pool = app.db.connection.client.pool;
    do {
      await delay(25);
    } while (pool.numUsed() || pool.numPendingAcquires());
    await app.destroy();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

module.exports = { importCatalogContent };
