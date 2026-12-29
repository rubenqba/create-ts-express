# AGENTS.md

Guidance for coding agents working in this repository.

## What this is

`@rubenqba/create-ts-express` is a scaffolding CLI, published on npm, that
generates an Express + TypeScript API project. It has two separate parts:

- **The CLI**: `src/cli.ts` (options and prompts) and `src/scaffold.ts` (files,
  git, install), bundled by `tsup` into `dist/cli.js` (the `bin`).
- **The template**: `templates/default/`, copied into the user's new project.
  This is the real product; most changes belong here. `licenses/` holds the
  license texts the CLI offers.

The published package ships only `dist/`, `licenses/` and `templates/`.

## Commands

Use **pnpm** only. Never run `npm` or `npx`; use `pnpm exec` or `pnpm dlx`.
Run from the repository root:

```bash
pnpm install     # pnpm-lock.yaml is committed; CI uses --frozen-lockfile
pnpm test        # type-check, build and end-to-end check; needs network access
pnpm typecheck
pnpm build       # bundle src/cli.ts into dist/
pnpm dev         # same, in watch mode
```

## Verifying a change

Run `pnpm test` after any change. `scripts/smoke.mjs` packs the CLI, installs the
tarball in a temporary directory, generates a project and checks its files, lint,
build, production and development servers, and git hooks. A successful build alone
says nothing about the template. On failure it prints the directory it used;
`KEEP=1` keeps it on success too. The script does not cover the interactive
prompts: check those by hand.

Generated projects have no lockfile until they are installed, so `pnpm test` also
fails when a new dependency release breaks the template.

## CI

Woodpecker pipelines live in `.woodpecker/`:

- `check.yaml`: `pnpm test` on Node 24 and 26, for pull requests, `master`, tags
  and the `weekly` cron.
- `audit.yaml`: dependency audit of the CLI and the template, on the same cron.
- `publish.yaml`: on `v*` tags, stages the version on npm. A maintainer approves
  it with `pnpm stage approve`. The tag must match `version` in `package.json`.

## Template rules

- `src/scaffold.ts` replaces `{{name}}`, `{{description}}`, `{{license}}`,
  `{{contact}}` and `{{year}}`. Any other `{{word}}` is an error. Values are
  escaped in `.json` files.
- The template's ignore file is named `gitignore`, without the dot, because npm
  does not publish `.gitignore`. It becomes `.gitignore` on generation.
- `templates/default/package.json` is not valid until rendered. Do not run
  `pnpm install` inside `templates/`.
- Path aliases (`@config/*`, `@server/*`, `@module/*`, `@helper/*`) are declared
  in the template's `tsconfig.json`. `tsc-alias` rewrites them at build time and
  `tsconfig-paths` resolves them in development. Note the singular `@module` and
  `@helper` for `src/modules` and `src/helpers`.
- Environment variables are declared and validated in
  `src/config/environment.ts` (envalid). Do not read `process.env` elsewhere;
  document new variables in `.sample.env.local`.
- API routes hang off `src/modules/router.ts`, mounted at `/api/v1`.
- Template style (Prettier): double quotes, semicolons, 140 columns. The CLI and
  scripts use single quotes.

## Dependencies

- Keep runtime dependencies to a minimum: every user downloads them. Prefer what
  Node already provides.
- Install scripts are blocked by default. Allow one in `pnpm-workspace.yaml` only
  if something fails without it.
- TypeScript stays on 5.x in the template: 7 rejects its `moduleResolution` and
  `baseUrl`.
- Template scripts and hooks must not depend on a package manager: use
  `node --run <script>` and bare binary names.

## Conventions

- The default branch is `master`.
- Generated projects enforce Conventional Commits; this repository does not.
- Do not publish to npm or bump the version unless explicitly asked.
