import assert from 'node:assert/strict';
import { test } from 'node:test';
import { releasePlan } from './release.mjs';

test('a version that is not tagged yet asks for a git tag and a GitHub release', () => {
  assert.deepEqual(releasePlan('0.1.0', 'automationpipes', false), {
    type: 'git-tag',
    tag: 'v0.1.0',
    packageName: 'automationpipes',
  });
});

test('a version that already has a tag is left alone', () => {
  assert.equal(releasePlan('0.1.0', 'automationpipes', true), null);
});
