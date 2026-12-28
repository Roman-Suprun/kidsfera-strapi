# 🚀 Getting started with Strapi

Strapi comes with a full featured [Command Line Interface](https://docs.strapi.io/dev-docs/cli) (CLI) which lets you scaffold and manage your project in seconds.

## Catalog content

The localized `Category` fields are `pageHeading` (H1), `description` (intro) and
`seoContent` (Markdown below the first page of products). Use `##` for the
question, followed by a blank line and the paragraphs. The optional `seo`
component controls search metadata independently.

Use `relatedLinks` on each category, product, blog post or solution to edit the
heading and reorder the links. The home and categories pages use the same
field for popular collections. Each item takes a label and an internal path
such as `/categories/jump-zones`. Next.js adds the active locale. Update the
link if its target slug changes. Removing the group hides it.

### One-time import for the existing Ukrainian and Russian catalog

Build the current revision with `npm run build` in the build environment.
The import reuses the compiled server in `dist`. It stops before connecting to
the database if the build is missing or the catalog schemas are out of date.

Check the selected database and run `npm run import:catalog-content` once
from the Strapi repository. On a memory-constrained service, run the command
in a separate pre-deploy process or before starting the server. Avoid running
a second Strapi process in the same container as the live server.

After the import, use `npm run start` as the Render Start Command.
Leaving the import in that command loads Strapi twice on every restart,
even when the completion marker already exists.

The command logs progress for each locale and reports the draft count after
the transaction commits. If the process was interrupted, retry the same command.
An existing completion marker causes the import to skip with a count of zero.

The import prepares
drafts for review, including the four Solution pages. It skips existing link
groups and custom category text, and replaces only the known old descriptions
and generic metadata. The JSON files are only used by this command.

Review other pending edits before publishing these drafts. Publish the
solutions before the pages linking to them. Next.js reads published records
and requires the updated Strapi API. Each solution has an ordered selection
of products and its own localized text, links and SEO component.

## Liveness probe

Use `GET /healthz` (or `HEAD /healthz`) for uptime monitoring:

```sh
curl -i https://your-strapi-domain/healthz
```

It returns `204 No Content` as soon as the Strapi HTTP server is alive. The
middleware is first in the application stack and does not continue to Strapi's
routes, authentication, or database layer. It is intentionally a liveness
probe, not a database-readiness check.

### `develop`

Start your Strapi application with autoReload enabled. [Learn more](https://docs.strapi.io/dev-docs/cli#strapi-develop)

```
npm run develop
# or
yarn develop
```

### `start`

Start your Strapi application with autoReload disabled. [Learn more](https://docs.strapi.io/dev-docs/cli#strapi-start)

```
npm run start
# or
yarn start
```

### `build`

Build your admin panel. [Learn more](https://docs.strapi.io/dev-docs/cli#strapi-build)

```
npm run build
# or
yarn build
```

## ⚙️ Deployment

Strapi gives you many possible deployment options for your project including [Strapi Cloud](https://cloud.strapi.io). Browse the [deployment section of the documentation](https://docs.strapi.io/dev-docs/deployment) to find the best solution for your use case.

```
yarn strapi deploy
```

## 📚 Learn more

- [Resource center](https://strapi.io/resource-center) - Strapi resource center.
- [Strapi documentation](https://docs.strapi.io) - Official Strapi documentation.
- [Strapi tutorials](https://strapi.io/tutorials) - List of tutorials made by the core team and the community.
- [Strapi blog](https://strapi.io/blog) - Official Strapi blog containing articles made by the Strapi team and the community.
- [Changelog](https://strapi.io/changelog) - Find out about the Strapi product updates, new features and general improvements.

Feel free to check out the [Strapi GitHub repository](https://github.com/strapi/strapi). Your feedback and contributions are welcome!

## ✨ Community

- [Discord](https://discord.strapi.io) - Come chat with the Strapi community including the core team.
- [Forum](https://forum.strapi.io/) - Place to discuss, ask questions and find answers, show your Strapi project and get feedback or just talk with other Community members.
- [Awesome Strapi](https://github.com/strapi/awesome-strapi) - A curated list of awesome things related to Strapi.

---

<sub>🤫 Psst! [Strapi is hiring](https://strapi.io/careers).</sub>
