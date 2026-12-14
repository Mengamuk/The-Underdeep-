// Bundles dist/ into one self-contained HTML file (no server, no modules needed).
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join, posix } from 'node:path';

const root = 'dist';
const files = [];
(function walk(dir) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (f.endsWith('.js')) files.push(p);
  }
})(root);

const idOf = (p) => p.slice(root.length + 1).replace(/\\/g, '/').replace(/\.js$/, '');
let modules = '';
for (const file of files) {
  const id = idOf(file);
  const dir = posix.dirname(id);
  let src = readFileSync(file, 'utf8').replace(/\/\/# sourceMappingURL=.*$/m, '');
  const names = [];
  src = src.replace(/^export \{\};?\s*$/gm, '');
  src = src.replace(/^export\s+(?:async\s+)?(function|class|const|let)\s+(\w+)/gm, (_, kind, name) => {
    names.push(name);
    return `${kind === 'function' || kind === 'class' ? kind : kind} ${name}`.replace(/^(function|class) /, (m) => m);
  });
  src = src.replace(/^export\s+(async\s+)?function\s+/gm, '$1function '); // safety net
  src = src.replace(/import\s*\{([^}]*)\}\s*from\s*'([^']+)';?/g, (_, list, spec) => {
    const target = posix.normalize(posix.join(dir, spec)).replace(/\.js$/, '');
    const bindings = list.split(',').map((s) => s.trim()).filter(Boolean).map((s) => s.replace(/\s+as\s+/, ': '));
    return `const { ${bindings.join(', ')} } = __req(${JSON.stringify(target)});`;
  });
  modules += `__defs[${JSON.stringify(id)}] = function (__exports, __req) {\n${src}\nObject.assign(__exports, { ${names.join(', ')} });\n};\n`;
}

const js = `(function(){
const __defs = {}, __cache = {};
function __req(id) {
  if (__cache[id]) return __cache[id];
  const exp = (__cache[id] = {});
  __defs[id](exp, __req);
  return exp;
}
${modules}
__req('ui/main');
})();`;

const css = readFileSync('src/ui/styles.css', 'utf8');
const safeJs = js.replace(/<\/script>/g, '<\\/script>');
const title = '<title>Underdeep</title>';
const search = '<meta name="claude:search" content="A playable text-based underground fantasy exploration journal for phones and desktop. Choose a trait, explore a small hex map and resolve five encounters through choices: a light-shy cave predator, a dead lift, a breathing garden, a sleeping machine and an empty nest. Traits and hidden rules shape what is possible. Similar to a gamebook or text adventure.">';
const body = `<style>\n${css}\n</style>\n<div id="app"></div>\n<script>\n${safeJs}\n</script>\n`;

// Artifact page: the host adds the document skeleton.
writeFileSync('dist/underdeep.artifact.html', `${title}\n${search}\n<meta name="claude:viewport-fit-sides" content="cover">\n${body}`);
// Standalone page: a complete document that opens anywhere.
writeFileSync('dist/underdeep.html', `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n<meta name="theme-color" content="#15110e">\n${title}\n</head>\n<body>\n${body}</body>\n</html>\n`);
console.log('wrote dist/underdeep.html and dist/underdeep.artifact.html');
