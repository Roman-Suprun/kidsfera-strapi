// One-time, explicit import. Only edits drafts and never runs during server startup.
const { setTimeout: delay } = require('node:timers/promises');
const { compileStrapi, createStrapi } = require('@strapi/core');
const sources = {
  uk: require('../seed/catalog-content/uk.json'),
  ru: require('../seed/catalog-content/ru.json'),
};

async function importCatalogContent(app) {
  const store = app.store({ type: 'core', name: 'kidsfera', key: 'catalog-content-v1' });
  if (await store.get()) return 0;

  const documents = (kind) => app.documents(`api::${kind}.${kind}`);
  const solutionIds = new Map();
  let changed = 0;

  await app.db.transaction(async () => {
    for (const [locale, source] of Object.entries(sources)) {
      const draft = { locale, status: 'draft' };
      const entries = async (kind, populate = ['relatedLinks']) => {
        const list = await documents(kind).findMany({ ...draft, populate });
        return new Map(list.map((item) => [item.slug, item]));
      };
      const categories = await entries('category', ['relatedLinks', 'seo']);
      const products = await entries('product');
      if (!categories.size || !products.size) {
        throw new Error(`Missing ${locale} catalog. Import the original categories and products first.`);
      }
      const articles = await entries('blog-post');
      const projects = await entries('project', []);
      const solutions = await entries('solution');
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
  const app = await createStrapi(await compileStrapi()).load();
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
