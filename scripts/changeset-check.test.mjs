import assert from 'node:assert/strict';
import { test } from 'node:test';
import { filesNeedChangeset, hasChangeset } from './changeset-check.mjs';

test('a library source change needs a changeset', () => {
  assert.equal(filesNeedChangeset(['packages/automationpipes/src/model/document.ts']), true);
  assert.equal(filesNeedChangeset(['packages/automationpipes/package.json']), true);
  assert.equal(filesNeedChangeset(['packages/automationpipes/vite.config.ts']), true);
});

test('tests, docs, and the launcher do not need a changeset', () => {
  assert.equal(
    filesNeedChangeset([
      'packages/automationpipes/src/model/document.test.ts',
      'packages/automationpipes/test/helpers.ts',
      'packages/automationpipes/CHANGELOG.md',
      'packages/automationpipes/vitest.config.ts',
      'packages/automationpipes/tsconfig.eslint.json',
      'README.md',
      '.github/workflows/ci.yml',
      'apps/launcher/src/App.tsx',
    ]),
    false,
  );
});

test('a changeset summary is a markdown file other than the directory readme', () => {
  assert.equal(hasChangeset(['.changeset/README.md', '.changeset/config.json']), false);
  assert.equal(hasChangeset(['.changeset/brave-lions-sing.md']), true);
});
