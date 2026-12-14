# Proofpress discovery and landing-page design

## Intent

Prepare Proofpress for a stronger public launch by making its existing website and
project documentation easier to understand, trust, find, and use. The site should
explain what the engine does within seconds, demonstrate the quality of its real
output, and make the showcase book the primary next step.

## Product and audience

Proofpress is an open-source, local-first book engine. Authors structure a book as
editable source files and one-concept pages; the engine builds the cover, contents,
part dividers, index, page numbering, and export. The same CSS drives screen and
print. A command-line workflow is primary, with an optional browser cockpit and
desktop/Android apps. AI drafting and image generation are optional; the author
reviews and decides what enters the book. There is no hosted account or sync service.

The primary audience is independent nonfiction authors, educators, consultants,
and technical communicators producing structured guides, workbooks, and reference
books. Developers and AI-assisted writers are a secondary audience. This follows
the repository's authoring model, starter material, templates, output examples, and
the tool's detailed page-fit and print workflow; it is not a claim about search
volume or market share.

The homepage's primary action is **Read the real showcase book**. Its secondary
actions are downloading the apps and exploring the GitHub repository. The agreed
visual direction is editorial and author-first: warm paper, ink-like typography,
restrained indigo, and the actual generated pages as the central product image.

## Goals

- Explain the product, intended audience, core workflow, and local-first nature in
  plain language with accurate, entity-rich copy.
- Use genuine product output to show the page system, book assembly, and available
  apps without fabricated reviews, claims, metrics, or integrations.
- Improve crawlability and sharing for the GitHub Pages site and its real public
  sample books.
- Make the README a clear entry point for prospective users and contributors while
  retaining the repository's valuable technical documentation.
- Improve mobile usability, keyboard access, semantic structure, visual hierarchy,
  and real-page loading performance without adding unnecessary JavaScript.

## Non-goals

- Replacing the book engine, cockpit, Electron/Capacitor architecture, or GitHub
  Pages deployment model.
- Building a hosted product, account system, analytics funnel, blog, or keyword
  landing-page farm.
- Promising search rankings, search-volume wins, AI citations, or Lighthouse scores.
- Adding testimonials, ratings, download numbers, adoption statistics, or claims
  that are not verifiable from the project.
- Indexing template material as a finished public book.

## Scope and implementation direction

### Landing page

Redesign `landing/index.html` as a polished, responsive, static product page. Keep
the established warm-paper editorial direction, with the showcase image as the
hero proof. Explain the simple workflow (author pages, build and inspect, export)
and distinguish the engine, optional cockpit, and desktop/phone apps. Include
verified features, representative use cases, practical FAQs, clear calls to action,
and useful links to the guide, showcase, downloads, and repository. Use semantic
landmarks, one descriptive H1, ordered headings, visible keyboard focus, sufficient
contrast, descriptive image alternatives, intrinsic image dimensions, and reduced
motion behavior for any animation. Prefer CSS interactions and progressive
enhancement over new client-side dependencies.

### Search and sharing

- Add a unique title, useful description, canonical URL, robots directive, Open
  Graph metadata, and X/Twitter card metadata to the landing page. Use the actual
  GitHub Pages project URL and verify all image and page URLs against the workflow's
  assembled `_site` paths.
- Add `robots.txt` and `sitemap.xml` to the published Pages artifact. Include the
  homepage, `showcase`, and `life-is-not-fair`, which the existing landing page
  presents as readable book examples; do not include the starter template. The
  latter's author field is still a placeholder, so the site must not imply
  authorship or publication details that are absent from its source. Because this
  is a GitHub Pages project site at `/BookWriter/`, its project-scoped
  `robots.txt` cannot control the host-wide `/robots.txt`; document that external
  limitation and rely on page-level robots metadata until the host root is
  configurable.
- Add supported JSON-LD for the actual website and downloadable application. Use
  only facts already verified in package metadata, README, release configuration,
  and repository contents. Do not add review/rating markup or FAQ markup merely to
  seek a rich result.
- Give each finished sample book a unique descriptive title, description,
  canonical URL, and crawl directive in its source HTML head, then rebuild the
  committed generated `book.html` files. Mark the generic starter example
  `noindex,follow`; it remains available to people but is not presented as finished
  editorial content. Do not alter sheet sizing or print styles for SEO.
- Keep any public search terms in natural copy: open-source book-making software,
  local book publishing workflow, print-ready book layout, and one-concept-per-page
  authoring are candidate semantic themes, not claims about measured keyword demand.

### README

Improve `README.md` in place rather than replacing its extensive, useful guidance.
Bring the opening promise and audience into alignment with the website, add an
easy-to-scan contents/feature summary and contributor path where useful, and verify
badges, links, platform notes, prerequisites, and every command against the actual
scripts and docs. Keep detailed instructions in their existing canonical docs and
link to them instead of duplicating conflicting setup guidance.

### Deployment and tests

Update `.github/workflows/pages.yml` so all SEO files and the required book/source
assets are included in the deployed artifact. Add focused automated checks for
metadata, JSON-LD validity, sitemap/robots content, and internal site links using
the repository's existing Node test setup. Exercise the assembled site and
representative desktop/mobile layouts in a browser; check console errors, broken
assets, keyboard navigation, and reduced-motion behavior.

## Constraints

- `landing/index.html` is the published website source. Root `index.html` is the
  Vite cockpit shell and must not be repurposed as the marketing site.
- GitHub Pages publishes a project site at
  `https://harshitjoc.github.io/BookWriter/`; deployment assembles files in
  `.github/workflows/pages.yml`.
- `books/<slug>/book.html` is generated. Change book source HTML and `book.json`
  only where needed, then rebuild with `src/engine/tools/build-book.mjs`.
- The existing strict page/print geometry must remain unchanged. After modifying
  any book sources, check their built pages for overflow and inspect rendered
  output. If generated book hashes change, review and update regression baselines
  deliberately.
- Do not overwrite or revert the pre-existing uncommitted Android, font, and image
  asset changes discovered during reconnaissance.
- Avoid new runtime or build dependencies unless an existing tool cannot meet a
  specific requirement.

## Decisions left to the builder

- Choose exact copy, section order, card/layout details, and CSS implementation
  within the approved editorial direction.
- Treat `showcase` and `life-is-not-fair` as the two finished public book examples
  because the current site already presents them that way; exclude `starter`
  because it is explicitly a template. This is a scope call based on repository
  evidence, not an assertion that the life-is-not-fair author placeholder is real.
- Choose appropriate image handling based on existing assets and available
  repository tooling; do not introduce a large new dependency solely for a
  marginal asset-size win.
- Add structured-data properties only when their values can be verified; omit
  unsupported properties rather than inventing placeholders.
- Keep SEO validation focused and deterministic; do not attempt to simulate
  third-party search ranking or AI-answer inclusion.

## External work not possible from this repository

Search Console/Bing Webmaster Tools verification, indexing requests, the
host-wide robots file for `harshitjoc.github.io`, domain/DNS or redirect
configuration outside GitHub Pages, analytics/privacy decisions, and earned
backlinks require account or publisher access and are not part of this
implementation.
