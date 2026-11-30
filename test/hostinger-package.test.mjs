import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const repositoryRoot = path.resolve(import.meta.dirname, '..');
const packageRoot = process.env.SPOS_PACKAGE_ROOT
  ? path.resolve(process.env.SPOS_PACKAGE_ROOT)
  : path.join(repositoryRoot, 'hostinger_deploy', 'public_html');

for (const application of ['admin', 'pos']) {
  test(`Hostinger ${application} package uses its deployment base path`, () => {
    const applicationRoot = path.join(packageRoot, application);
    const expectedBase = process.env[`SPOS_${application.toUpperCase()}_BASE`] || `/${application}/`;
    const indexPath = path.join(applicationRoot, 'index.html');
    const html = readFileSync(indexPath, 'utf8');
    const assetUrls = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
      .map((match) => match[1])
      .filter((url) => !url.startsWith('http'));

    assert.ok(assetUrls.length > 0, 'expected package asset references');
    for (const url of assetUrls) {
      assert.ok(
        url.startsWith(expectedBase),
        `${url} must stay under ${expectedBase}`,
      );
      const packagedFile = expectedBase === '/'
        ? path.join(applicationRoot, ...url.split('/').filter(Boolean))
        : path.join(packageRoot, ...url.split('/').filter(Boolean));
      assert.ok(existsSync(packagedFile), `${url} must resolve to a packaged file`);
    }

    const bundle = readdirSync(path.join(packageRoot, application, 'assets'))
      .filter((file) => file.endsWith('.js'))
      .map((file) => readFileSync(path.join(packageRoot, application, 'assets', file), 'utf8'))
      .join('\n');
    if (expectedBase !== '/') {
      assert.doesNotMatch(
        bundle,
        /["']\/(?:logo\.png|silingan-logo\.png|silingan-interior\.jpg|manifest\.json)/,
        'runtime static assets must not escape the application base path',
      );
    }
  });
}
