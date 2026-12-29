# AGENTS.md

Guidance for coding agents working in this repository.

## What this is

`@rubenqba/create-ts-express` is an npm scaffolding CLI, built on
[`create-create-app`](https://github.com/uetchy/create-create-app), that
generates an Express + TypeScript API project. It has two separate parts:

- **The CLI**: `src/cli.ts`, bundled by `tsup` into `dist/cli.js` (the `bin`).
- **The template**: `templates/default/`, copied into the user's new project.
  This is the real product; most changes belong here.

The npm package ships only `dist/` and `templates/`.

## Commands

Use **pnpm** only. Never run `npm` or `npx`; use `pnpm exec` or `pnpm dlx`.
Run from the repository root:

```bash
pnpm install     # pnpm-lock.yaml is committed; CI should use --frozen-lockfile
pnpm build       # bundle src/cli.ts into dist/
pnpm dev         # same, in watch mode
pnpm audit
pnpm pack --dry-run   # list what would be published
```

There are no tests and no lint script at the root. A plain `pnpm exec tsc --noEmit`
fails because the root `tsconfig.json` also picks up `templates/`; `tsup` does
not type-check. To type-check the CLI:

```bash
pnpm exec tsc --noEmit --esModuleInterop --skipLibCheck src/cli.ts
```

## Verifying a change

A successful root build says nothing about the template. After changing the
template or `src/cli.ts`, generate a project **outside this repository** and
check it:

```bash
pnpm build
REPO=$PWD
cd "$(mktemp -d)"
node "$REPO/dist/cli.js" demo-app --interactive false \
  --description demo --author Test --email test@example.com \
  --template default --license MIT --node-pm pnpm
cd demo-app
pnpm lint
pnpm build
pnpm audit
PORT=3999 node dist/index.js   # then: curl localhost:3999/
```

Always pass `--node-pm pnpm`: without it the CLI may fall back to npm. Omitting
`--skip-git` also installs the git hooks, so you can check them with a commit.

The CLI options come from `create-create-app`. `src/cli.ts` adds none; if you add
one through `extra`, add it to this command.

## Template rules

- Files are rendered with Handlebars: `{{name}}`, `{{description}}`,
  `{{contact}}`, `{{license}}`, etc. Escape any literal `{{`.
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
- Template style (Prettier): double quotes, semicolons, 140 columns. `src/cli.ts`
  uses single quotes.

## Dependencies

- `create-create-app` is unmaintained. The overrides in `pnpm-workspace.yaml`
  patch its vulnerable `uuid` and `tmp`, but only in this repository: people who
  install the published CLI still get the original versions.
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
