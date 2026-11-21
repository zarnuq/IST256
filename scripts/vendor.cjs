const fs = require('node:fs/promises');
const path = require('node:path');
const assets = {
  'https://code.jquery.com/jquery-3.7.1.min.js': 'jquery-3.7.1.min.js',
  'https://cdn.jsdelivr.net/npm/angular@1.8.3/angular.min.js':
    'angular-1.8.3.min.js',
  'https://cdn.jsdelivr.net/npm/bootstrap@5.3.8/dist/js/bootstrap.bundle.min.js':
    'bootstrap.bundle.min.js',
  'https://cdn.jsdelivr.net/npm/bootswatch@5.3.8/dist/brite/bootstrap.min.css':
    'bootstrap.min.css',
  'https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.3/font/bootstrap-icons.min.css':
    'bootstrap-icons.min.css',
  'https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.3/font/fonts/bootstrap-icons.woff2':
    'fonts/bootstrap-icons.woff2',
  'https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.3/font/fonts/bootstrap-icons.woff':
    'fonts/bootstrap-icons.woff'
};
(async () => {
  for (const [url, name] of Object.entries(assets)) {
    let data;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
        if (!r.ok) throw Error(r.status);
        data = Buffer.from(await r.arrayBuffer());
        break;
      } catch (e) {
        if (attempt === 2) throw e;
      }
    }
    const target = path.join(__dirname, '../public/vendor', name);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, data);
    console.log(name, data.length);
  }
  for (const name of await fs.readdir(path.join(__dirname, '../public'))) {
    if (!name.endsWith('.html')) continue;
    const file = path.join(__dirname, '../public', name);
    let source = await fs.readFile(file, 'utf8');
    for (const [url, target] of Object.entries(assets))
      source = source.split(url).join('vendor/' + target);
    await fs.writeFile(file, source);
  }
  await fs.writeFile(
    path.join(__dirname, '../public/vendor/SOURCES.md'),
    '# Bundled frontend assets\n\nOriginal versions are retained. License notices remain in the distributed files.\n\n' +
      Object.entries(assets)
        .map(([url, name]) => '- ' + name + ': ' + url)
        .join('\n')
  );
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
