import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const LIBRARY = 'packages/automationpipes/';

/** Tooling and tests do not ship, so they do not need a version bump. */
function isExempt(file) {
  return (
    file.endsWith('.md') ||
    file.endsWith('.test.ts') ||
    file.includes('/test/') ||
    file.endsWith('vitest.config.ts') ||
    file.endsWith('tsconfig.eslint.json')
  );
}

/** True when a pull request touches the code that a release would ship. */
export function filesNeedChangeset(files) {
  return files.some((file) => {
    const normalized = file.replaceAll('\\', '/');
    return normalized.startsWith(LIBRARY) && !isExempt(normalized);
  });
}

/** True when the pull request adds a changeset summary. */
export function hasChangeset(files) {
  return files.some((file) => {
    const normalized = file.replaceAll('\\', '/');
    return normalized.startsWith('.changeset/') && normalized.endsWith('.md') && !normalized.endsWith('/README.md');
  });
}

export function changedFiles(baseSha) {
  const output = execFileSync('git', ['diff', '--name-only', `${baseSha}...HEAD`], { encoding: 'utf8' });
  return output.split(/\r?\n/).filter(Boolean);
}

function isDirectRun() {
  const entry = process.argv[1];
  return entry !== undefined && import.meta.url === pathToFileURL(entry).href;
}

function main() {
  const event = process.env.GITHUB_EVENT_NAME ?? '';
  const head = process.env.PR_HEAD_REF ?? '';
  if (event !== 'pull_request' || head === 'changeset-release/main') {
    console.log('Changeset check skipped.');
    return;
  }

  const baseSha = process.env.BASE_SHA;
  if (!baseSha) {
    console.error('BASE_SHA is missing, so the pull request diff cannot be read.');
    process.exit(1);
  }

  const files = changedFiles(baseSha);
  if (!filesNeedChangeset(files) || hasChangeset(files)) {
    console.log('Changeset check passed.');
    return;
  }

  const relevant = files.filter((file) => filesNeedChangeset([file]));
  console.error('This pull request changes the library and needs a changeset.');
  console.error('From the repository root, run: npx changeset');
  console.error(relevant.join('\n'));
  process.exit(1);
}

if (isDirectRun()) main();
