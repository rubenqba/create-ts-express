#!/usr/bin/env node

import { cancel, group, intro, log, note, outro, select, text } from '@clack/prompts';
import { readFileSync } from 'node:fs';
import { basename, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { gitConfig, initGit, install, isEmptyDirectory, LICENSES, PACKAGE_MANAGERS, writeProject } from './scaffold.js';

const HELP = `Usage: create-ts-express <name> [options]

Creates an Express + TypeScript project in <name>. Use "." for the current directory.

Options:
  --description <text>  Project description
  --author <name>       Author name (default: git user.name)
  --email <email>       Author email (default: git user.email)
  --license <license>   ${LICENSES.join(', ')} (default: ${LICENSES[0]})
  --node-pm <manager>   ${PACKAGE_MANAGERS.join(', ')} (default: the one running this command, or pnpm)
  --skip-git            Do not initialize a git repository
  --skip-install        Do not install dependencies
  -y, --yes             Use defaults instead of asking
  -v, --version         Show the version
  -h, --help            Show this help
`;

function fail(message: string): never {
  log.error(message);
  process.exit(1);
}

function parse() {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        description: { type: 'string' },
        author: { type: 'string' },
        email: { type: 'string' },
        license: { type: 'string' },
        'node-pm': { type: 'string' },
        'skip-git': { type: 'boolean', default: false },
        'skip-install': { type: 'boolean', default: false },
        yes: { type: 'boolean', short: 'y', default: false },
        version: { type: 'boolean', short: 'v', default: false },
        help: { type: 'boolean', short: 'h', default: false },
      },
    });
  } catch (error) {
    fail(`${(error as Error).message}\nRun with --help to see the available options.`);
  }
}

function oneOf<T extends string>(option: string, value: string, choices: readonly T[]): T {
  return choices.find((choice) => choice === value) ?? fail(`Invalid ${option} "${value}". Choose one of: ${choices.join(', ')}.`);
}

function nameProblem(target: string): string | undefined {
  const name = basename(resolve(target));
  if (!/^[a-z0-9][a-z0-9._-]{0,213}$/.test(name)) {
    return `"${name}" is not a valid package name: use lowercase letters, digits, ".", "_" and "-".`;
  }
  if (!isEmptyDirectory(resolve(target))) return `${resolve(target)} is not empty.`;
}

async function main(): Promise<void> {
  const { values, positionals } = parse();
  if (values.help) return void process.stdout.write(HELP);
  if (values.version) {
    const manifest = JSON.parse(readFileSync(resolve(import.meta.dirname, '..', 'package.json'), 'utf8')) as { version: string };
    return console.log(manifest.version);
  }
  if (positionals.length > 1) fail(`Expected one project name, got: ${positionals.join(' ')}`);

  const interactive = !values.yes && process.stdin.isTTY && process.stdout.isTTY;
  const invokedBy = process.env.npm_config_user_agent?.split('/')[0];
  const packageManager = oneOf('--node-pm', values['node-pm'] ?? PACKAGE_MANAGERS.find((pm) => pm === invokedBy) ?? PACKAGE_MANAGERS[0], PACKAGE_MANAGERS);
  if (values.license !== undefined) oneOf('--license', values.license, LICENSES);
  if (positionals[0] !== undefined) {
    const problem = nameProblem(positionals[0]);
    if (problem) fail(problem);
  } else if (!interactive) {
    fail('Missing project name. Run with --help to see the usage.');
  }

  // Asks only for what was not given as an option.
  const ask = (message: string, given: string | undefined, fallback: string) => async () =>
    given ?? (interactive ? text({ message, initialValue: fallback }) : fallback);

  intro('create-ts-express');
  const answers = await group(
    {
      target: async () => positionals[0] ?? text({ message: 'Project name', validate: (value) => nameProblem(value || '.') }),
      description: ask('Description', values.description, 'Express API with TypeScript'),
      author: ask('Author name', values.author, gitConfig('user.name')),
      email: ask('Author email', values.email, gitConfig('user.email')),
      license: async () =>
        values.license ?? (interactive ? select({ message: 'License', options: LICENSES.map((value) => ({ value, label: value })) }) : LICENSES[0]),
    },
    {
      onCancel: () => {
        cancel('Cancelled. Nothing was created.');
        process.exit(1);
      },
    }
  );

  const directory = resolve(answers.target || '.');
  writeProject(directory, {
    name: basename(directory),
    description: answers.description ?? '',
    author: answers.author ?? '',
    email: answers.email ?? '',
    license: oneOf('--license', answers.license, LICENSES),
  });
  log.success(`Created ${directory}`);

  // Before installing: the "prepare" script sets up the git hooks and needs a repository.
  if (!values['skip-git'] && !initGit(directory)) log.warn('Could not initialize a git repository. Run "git init" yourself.');

  const installed = !values['skip-install'] && install(directory, packageManager);
  if (!installed && !values['skip-install']) {
    log.error(`"${packageManager} install" failed. The project was created, but its dependencies are missing.`);
    process.exitCode = 1;
  }

  const path = relative(process.cwd(), directory);
  const steps = [
    ...(path ? [`cd ${path}`] : []),
    ...(installed ? [] : [`${packageManager} install`]),
    'cp .sample.env.local .env',
    `${packageManager} run dev`,
  ];
  note(steps.join('\n'), 'Next steps');
  outro('Done');
}

main().catch((error: unknown) => fail(error instanceof Error ? error.message : String(error)));
