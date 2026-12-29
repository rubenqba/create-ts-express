#!/usr/bin/env node

import { AfterHookOptions, create } from 'create-create-app';
import { resolve } from 'path';

const templateRoot = resolve(__dirname, '..', 'templates');

// Same resolution create-create-app uses to install: --node-pm, then the invoking package manager.
function caveat({ name, answers }: AfterHookOptions): string {
  const pm = String(answers['node-pm'] || process.env.npm_config_user_agent?.split('/')[0] || 'npm');
  const steps = [
    ...(process.argv[2] === '.' ? [] : [`cd ${name}`]),
    ...(answers['skip-install'] ? [`${pm} install`] : []),
    'cp .sample.env.local .env',
    pm === 'npm' ? 'npm run dev' : `${pm} dev`,
  ];

  return `\nNext steps:\n\n${steps.map((step) => `  ${step}`).join('\n')}\n`;
}

// See https://github.com/uetchy/create-create-app/blob/master/README.md for other options.

create('create-ts-express', {
  templateRoot,
  caveat,
});
