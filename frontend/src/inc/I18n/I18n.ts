import {BAMBOOO_TEXTS_DE, Lang2, LangPack2} from 'bambooo';
import {TEXTS_DE} from './TextsDe';

/**
 * A UI language.
 */
export type I18nLanguage = {
    code: string;
    title: string;
    locale: string;
    pack: LangPack2;
};

/**
 * UI languages: texts are written in English in the code and translated by source text (bambooo Lang / LangPack:
 * bambooo's own texts plus TEXTS_DE). The choice is kept in localStorage; without one the browser language decides.
 * Switching reloads the page (components render their texts once).
 */
export class I18n {

    /**
     * localStorage key.
     */
    public static readonly STORAGE_KEY = 'flowtree-node-lang';

    /**
     * Languages.
     */
    public static readonly LANGUAGES: readonly I18nLanguage[] = [
        {code: 'en', title: 'English', locale: 'en-GB', pack: new LangPack2({className: 'Lang_EN', langCode: 'en', title: 'English', countryCode: 'GB'})},
        {code: 'de', title: 'Deutsch', locale: 'de-DE', pack: new LangPack2({className: 'Lang_DE', langCode: 'de', title: 'Deutsch', countryCode: 'DE', texts: [BAMBOOO_TEXTS_DE, TEXTS_DE]})}
    ];

    /**
     * Translate a text of the server (labels of entry types and plugins): known texts in the language packs, else
     * the English text. Not checked by i18n:check (not literal).
     * @param {string} text
     * @returns {string}
     */
    public static server(text: string): string {
        return Lang2.t(text);
    }

    /**
     * Current language.
     * @protected
     */
    protected static _current: I18nLanguage = I18n.LANGUAGES[0] as I18nLanguage;

    /**
     * Pick the language (stored choice, else the browser language) before anything renders.
     */
    public static init(): void {
        Lang2.init(I18n.LANGUAGES.map((l: I18nLanguage): LangPack2 => l.pack));

        let code: string | null = null;

        try {
            code = localStorage.getItem(I18n.STORAGE_KEY);
        } catch {
            // storage blocked: browser language
        }

        const browser = (navigator.language || 'en').slice(0, 2).toLowerCase();

        I18n._current = I18n.LANGUAGES.find((l: I18nLanguage): boolean => l.code === code) ??
            I18n.LANGUAGES.find((l: I18nLanguage): boolean => l.code === browser) ??
            I18n._current;

        Lang2.use(I18n._current.pack.getClassName());
        document.documentElement.lang = I18n._current.code;
    }

    /**
     * Translate a source text (English), with sprintf params (%s, %d).
     * @param {string} text
     * @param {(string|number)[]} params
     * @returns {string}
     */
    public static t(text: string, ...params: (string | number)[]): string {
        return Lang2.t(text, ...params);
    }

    /**
     * Current language.
     * @returns {I18nLanguage}
     */
    public static current(): I18nLanguage {
        return I18n._current;
    }

    /**
     * Locale for dates and numbers (e.g. de-DE).
     * @returns {string}
     */
    public static locale(): string {
        return I18n._current.locale;
    }

    /**
     * Switch the language (stores it and reloads the page).
     * @param {string} code
     */
    public static set(code: string): void {
        try {
            localStorage.setItem(I18n.STORAGE_KEY, code);
        } catch {
            // not stored: only this page view
        }

        window.location.reload();
    }

    /**
     * Translate a field error of the server (flowtree FormValidator): the messages are the English source texts of
     * bambooo's form checks, numbers as params.
     * @param {string} message
     * @returns {string}
     */
    public static fieldError(message: string): string {
        const patterns: [RegExp, string][] = [
            [/^At least (.+) characters$/u, 'At least %s characters'],
            [/^At most (.+) characters$/u, 'At most %s characters'],
            [/^Choose at least (.+)$/u, 'Choose at least %s'],
            [/^Choose at most (.+)$/u, 'Choose at most %s'],
            [/^At least (.+)$/u, 'At least %s'],
            [/^At most (.+)$/u, 'At most %s']
        ];

        for (const [pattern, source] of patterns) {
            const m = pattern.exec(message);

            if (m !== null) {
                return I18n.t(source, m[1] ?? '');
            }
        }

        return I18n.t(message);
    }

}