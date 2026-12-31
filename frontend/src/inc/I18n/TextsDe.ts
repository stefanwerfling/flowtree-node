import {DE_CORE} from './Texts/DeCore';
import {DE_UI} from './Texts/DeUi';

/**
 * German texts of the flowtree-node UI (English source text -> German), split by area in Texts/. bambooo brings its
 * own component texts (BAMBOOO_TEXTS_DE); entries here override them. `npm run i18n:check` lists source texts without
 * an entry.
 */
export const TEXTS_DE: Readonly<Record<string, string>> = {
    ...DE_UI,
    ...DE_CORE
};