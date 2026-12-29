import path from 'node:path';
import {fileURLToPath} from 'node:url';
import webpack from 'webpack';

const dirname = path.dirname(fileURLToPath(import.meta.url));

export default (_env, argv) => ({

    devtool: 'source-map',

    // bundling mode (overridden by --mode)
    mode: argv.mode ?? 'production',

    // entry files
    entry: {
        index: './src/index.ts',
        login: './src/login.ts'
    },

    // output bundles (location)
    output: {
        path: path.resolve(dirname, 'dist'),
        filename: '[name].js',
        clean: true
    },

    // jQuery (+ jquery-ui, bootstrap, select2 css) is loaded by a script tag in index.html / login.html;
    // bambooo and select2 must use that very instance, not a second bundled copy.
    externals: {
        jquery: 'jQuery'
    },

    // file resolutions
    resolve: {
        extensions: ['.ts', '.js'],

        // bambooo's single entry point eagerly re-exports its map / PDF / scanner / upload widgets, which
        // require optional peers at module-eval time. flowtree-node uses none of those widgets: `false`
        // resolves each to an empty module, the peers are only touched inside methods never called.
        alias: {
            'jsvectormap': false,
            'pdfjs-dist': false,
            'barcode-detector': false,
            'zxing-wasm': false,
            'ol': false,
            'ol-layerswitcher': false,
            'dropzone': false
        }
    },

    // loaders (type checking runs separately: npm run typecheck)
    module: {
        rules: [
            {
                test: /\.ts$/u,
                use: {
                    loader: 'ts-loader',
                    options: {
                        transpileOnly: true
                    }
                },
                exclude: /node_modules/u
            }
        ]
    },

    // moment (pulled in by bambooo) bundles all its locales by default; the UI is English only
    plugins: [
        new webpack.IgnorePlugin({resourceRegExp: /^\.\/locale$/u, contextRegExp: /moment$/u})
    ],

    performance: {
        hints: false
    },

    watch: false
});
