import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { execPath } from 'node:process';
import { test } from 'node:test';

const resolve = createRequire(import.meta.url).resolve;

test('Expo resolves the Android pilot configuration', () => {
  const cli = join(dirname(resolve('expo/package.json')), 'bin', 'cli');
  const output = execFileSync(
    execPath,
    [cli, 'config', '--type', 'public', '--json'],
    {
      encoding: 'utf8',
    },
  );
  const config = JSON.parse(output);
  assert.equal(config.name, 'EduBridge Myanmar');
  assert.ok(config.platforms.includes('android'));
  assert.equal(config.android.package, 'org.edubridge.myanmar');
});
