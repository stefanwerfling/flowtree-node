// Lists I18n.t() source texts of the frontend without a German entry in TEXTS_DE or bambooo's BAMBOOO_TEXTS_DE,
// and I18n.t() calls with a non-literal first argument (they can not be checked). Exit code 1 when something is missing.
import {readFileSync, readdirSync} from 'node:fs';
import {dirname, join, relative} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'src');

const files = (dir) => readdirSync(dir, {withFileTypes: true}).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? files(p) : p.endsWith('.ts') ? [p] : [];
});

// keys of a dictionary file: 'source': or "source": at the start of a line
const keys = (file) => {
    const text = readFileSync(file, 'utf8');
    const set = new Set();

    for (const m of text.matchAll(/^\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")\s*:/gmu)) {
        set.add((m[1] ?? m[2]).replace(/\\(['"\\])/gu, '$1'));
    }

    return set;
};

const bambooo = (() => {
    for (const base of [join(root, '..', 'node_modules', 'bambooo'), join(root, 'node_modules', 'bambooo')]) {
        try {
            return keys(join(base, 'dist', 'v2', 'Lang', 'Texts', 'BamboooTextsDe.js'));
        } catch {
            // next
        }
    }
    return new Set();
})();
const textsDir = join(src, 'inc', 'I18n', 'Texts');
const app = new Set(readdirSync(textsDir).filter((f) => f.endsWith('.ts')).flatMap((f) => [...keys(join(textsDir, f))]));
const missing = new Map();
const dynamic = [];
let calls = 0;

for (const file of files(src)) {
    const text = readFileSync(file, 'utf8');
    const rel = relative(root, file);

    for (const m of text.matchAll(/I18n\.t\(\s*('((?:[^'\\]|\\.)*)'|`([^`$]*)`|[^'`)\s][^,)]*)/gu)) {
        calls++;
        const source = m[2] ?? m[3];

        if (source === undefined) {
            dynamic.push(`${rel}: I18n.t(${m[1]}`);
            continue;
        }

        const s = source.replace(/\\(['\\])/gu, '$1');

        if (!app.has(s) && !bambooo.has(s)) {
            missing.set(s, rel);
        }
    }
}

console.log(`i18n: ${calls} calls, ${app.size} app texts, ${bambooo.size} bambooo texts`);

if (dynamic.length > 0) {
    console.log(`non-literal I18n.t() (check by hand):\n  ${dynamic.join('\n  ')}`);
}

if (missing.size > 0) {
    console.log(`missing German texts (${missing.size}):`);
    for (const [s, file] of missing) {
        console.log(`  ${JSON.stringify(s)}  (${file})`);
    }
    process.exit(1);
}
