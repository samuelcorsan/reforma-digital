import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

const projects = [];
for (const group of ['apps', 'packages']) {
  for (const directory of await readdir(group, { withFileTypes: true })) {
    if (!directory.isDirectory()) continue;
    const root = path.resolve(group, directory.name);
    const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
    assert.equal(pkg.private, true, `${pkg.name} must be a private workspace`);
    projects.push({ group, root, pkg });
  }
}
assert.equal(
  new Set(projects.map((project) => project.pkg.name)).size,
  projects.length,
  'Workspace names must be unique',
);
const byName = new Map(projects.map((project) => [project.pkg.name, project]));
for (const project of projects) {
  const deps = {
    ...project.pkg.dependencies,
    ...project.pkg.peerDependencies,
    ...project.pkg.devDependencies,
  };
  for (const dependency of Object.keys(deps)) {
    if (!dependency.startsWith('@reforma-digital/')) continue;
    const target = byName.get(dependency);
    assert.ok(target, `${project.pkg.name}: unknown workspace ${dependency}`);
    assert.ok(
      project === target || target.group === 'packages',
      `${project.pkg.name} cannot depend on ${dependency}`,
    );
  }
  for (const entry of await readdir(project.root, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !/\.(ts|tsx|astro|mjs)$/.test(entry.name)) continue;
    const absolute = path.join(entry.parentPath, entry.name);
    const file = path.relative(project.root, absolute);
    if (/^(node_modules|dist|\.next|\.astro|\.cache)[\\/]/.test(file)) continue;
    const source = await readFile(absolute, 'utf8');
    for (const match of source.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g)) {
      const specifier = match[1];
      if (specifier.startsWith('@reforma-digital/')) {
        const name = specifier.split('/').slice(0, 2).join('/');
        assert.ok(deps[name], `${project.pkg.name}/${file}: declare dependency ${name}`);
      } else if (specifier.startsWith('.')) {
        const destination = path.resolve(path.dirname(absolute), specifier);
        const target = projects.find((item) => destination.startsWith(item.root + path.sep));
        assert.ok(
          !target || target === project,
          `${project.pkg.name}/${file}: import other workspaces through their package exports`,
        );
      }
    }
  }
}
console.log(`${projects.length} workspaces checked.`);
