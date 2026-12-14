import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/**
 * Tell the Changesets action which tag to push. The action creates the
 * git tag and the GitHub release from this event; an existing tag means
 * this version was already released.
 */
export function releasePlan(version, packageName, tagExists) {
  if (tagExists) return null;
  return { type: 'git-tag', tag: `v${version}`, packageName };
}

function remoteTagExists(tag) {
  const output = execFileSync('git', ['ls-remote', '--tags', 'origin', `refs/tags/${tag}`], {
    encoding: 'utf8',
  });
  return output.trim().length > 0;
}

function isDirectRun() {
  const entry = process.argv[1];
  return entry !== undefined && import.meta.url === pathToFileURL(entry).href;
}

function main() {
  const outputPath = process.env.CHANGESETS_OUTPUT;
  if (!outputPath) {
    console.error('CHANGESETS_OUTPUT is not set. The Release workflow owns this step.');
    process.exit(1);
  }

  const packageJson = JSON.parse(
    readFileSync(new URL('../packages/automationpipes/package.json', import.meta.url), 'utf8'),
  );
  const event = releasePlan(packageJson.version, packageJson.name, remoteTagExists(`v${packageJson.version}`));
  if (!event) {
    console.log(`v${packageJson.version} already released`);
    return;
  }

  appendFileSync(outputPath, `${JSON.stringify(event)}\n`);
  console.log(`Releasing ${event.tag}`);
}

if (isDirectRun()) main();
