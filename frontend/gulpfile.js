import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import gulp from 'gulp';

const dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const assetsPath = path.join(dirname, 'assets');

/**
 * Directory of an installed package (workspace hoisting: frontend/node_modules or ../node_modules).
 * @param {string} name
 * @return {string}
 */
const modulePath = (name) => {
    for (const base of [path.join(dirname, 'node_modules'), path.join(dirname, '..', 'node_modules')]) {
        const dir = path.join(base, name);

        if (fs.existsSync(path.join(dir, 'package.json'))) {
            return dir;
        }
    }

    // fall back to the node resolution (works for packages without a root package.json export)
    return path.dirname(require.resolve(`${name}/package.json`));
};

/**
 * Wait for a gulp stream.
 * @param {NodeJS.ReadWriteStream} stream
 * @return {Promise<void>}
 */
const streamDone = (stream) => new Promise((resolve, reject) => {
    stream.on('error', reject).on('finish', resolve).on('end', resolve);
});

/**
 * Copy files (binary safe).
 * @param {string|string[]} src
 * @param {string} dest
 * @return {Promise<void>}
 */
const copy = (src, dest) => streamDone(gulp.src(src, {encoding: false}).pipe(gulp.dest(dest)));

/**
 * copy-data: vendor css/js/fonts for index.html and login.html into assets/
 */
gulp.task('copy-data', async() => {
    const adminlte = modulePath('admin-lte');
    const fontawesome = modulePath('@fortawesome/fontawesome-free');
    const bootstrap = modulePath('bootstrap');
    const jquery = modulePath('jquery');
    const jqueryUi = modulePath('jquery-ui-dist');
    const select2 = modulePath('select2');
    const bambooo = modulePath('bambooo');

    // AdminLTE 4 (vanilla js + theme css)
    await copy(path.join(adminlte, 'dist/js/adminlte.min.js'), assetsPath);
    await copy([path.join(adminlte, 'dist/css/adminlte.min.css'), path.join(adminlte, 'dist/css/adminlte.min.css.map')], path.join(assetsPath, 'css'));

    // Font Awesome (css + webfonts, the css references ../webfonts)
    await copy(path.join(fontawesome, 'css/all.min.css'), path.join(assetsPath, 'plugins/fontawesome-free/css'));
    await copy(path.join(fontawesome, 'webfonts/*'), path.join(assetsPath, 'plugins/fontawesome-free/webfonts'));

    // Bootstrap 5 bundle (incl. Popper)
    await copy([path.join(bootstrap, 'dist/js/bootstrap.bundle.min.js'), path.join(bootstrap, 'dist/js/bootstrap.bundle.min.js.map')], path.join(assetsPath, 'plugins/bootstrap/js'));

    // jQuery + jQuery UI (bambooo relies on the global jQuery)
    await copy(path.join(jquery, 'dist/jquery.min.js'), path.join(assetsPath, 'plugins/jquery'));
    await copy(path.join(jqueryUi, 'jquery-ui.min.js'), path.join(assetsPath, 'plugins/jquery-ui'));

    // select2 css (the js is bundled through bambooo)
    await copy(path.join(select2, 'dist/css/select2.min.css'), path.join(assetsPath, 'plugins/select2/css'));

    // bambooo (sort arrows, table wrapper)
    await copy(path.join(bambooo, 'bambooo.css'), path.join(assetsPath, 'css'));
});
