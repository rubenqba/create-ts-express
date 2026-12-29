import { execFileSync, spawnSync } from 'node:child_process';
import { isUtf8 } from 'node:buffer';
import { cpSync, existsSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const LICENSES = ['MIT', 'Apache-2.0', 'ISC', 'UNLICENSED'] as const;
export const PACKAGE_MANAGERS = ['pnpm', 'npm', 'yarn'] as const;

export type License = (typeof LICENSES)[number];
export type PackageManager = (typeof PACKAGE_MANAGERS)[number];

export interface Project {
  name: string;
  description: string;
  author: string;
  email: string;
  license: License;
}

// dist/cli.js lives one level below the package root.
const packageRoot = resolve(import.meta.dirname, '..');

export function isEmptyDirectory(directory: string): boolean {
  return !existsSync(directory) || readdirSync(directory).every((entry) => entry === '.git');
}

export function writeProject(directory: string, project: Project): void {
  const values: Record<string, string> = {
    name: project.name,
    description: project.description,
    license: project.license,
    contact: project.email ? `${project.author} <${project.email}>`.trim() : project.author,
    year: String(new Date().getFullYear()),
  };

  cpSync(join(packageRoot, 'templates', 'default'), directory, { recursive: true });
  // npm never publishes .gitignore files, so the template carries it without the dot.
  renameSync(join(directory, 'gitignore'), join(directory, '.gitignore'));
  if (project.license !== 'UNLICENSED') {
    cpSync(join(packageRoot, 'licenses', `${project.license}.txt`), join(directory, 'LICENSE'));
  }

  for (const entry of readdirSync(directory, { recursive: true, withFileTypes: true })) {
    const file = join(entry.parentPath, entry.name);
    if (!entry.isFile() || file.startsWith(join(directory, '.git', '/'))) continue;
    const content = readFileSync(file);
    if (isUtf8(content) && content.includes('{{')) {
      writeFileSync(file, render(content.toString(), values, file.endsWith('.json')));
    }
  }
}

function render(text: string, values: Record<string, string>, json: boolean): string {
  return text.replace(/\{\{(\w+)\}\}/g, (placeholder, key: string) => {
    const value = values[key];
    if (value === undefined) throw new Error(`Unknown template placeholder ${placeholder}`);
    return json ? JSON.stringify(value).slice(1, -1) : value;
  });
}

export function gitConfig(key: string): string {
  try {
    return execFileSync('git', ['config', '--get', key], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return ''; // git is missing or the key is not set
  }
}

export function initGit(directory: string): boolean {
  return existsSync(join(directory, '.git')) || spawnSync('git', ['init', '--quiet'], { cwd: directory, stdio: 'inherit' }).status === 0;
}

export function install(directory: string, packageManager: PackageManager): boolean {
  // A shell is needed on Windows, where package managers are .cmd files. The command is a fixed string.
  return spawnSync(`${packageManager} install`, { cwd: directory, stdio: 'inherit', shell: true }).status === 0;
}
