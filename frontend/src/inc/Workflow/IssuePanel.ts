import type {CompileIssueData} from '@stefanwerfling/flowtree/schemas';
import {Html} from '../Utils/Html';
import {I18n} from '../I18n/I18n';

/**
 * Called with the compiler path of a clicked issue.
 */
export type IssueClickFn = (path: string) => void;

/**
 * List of compiler errors and warnings under the editor.
 */
export class IssuePanel {

    /**
     * Element.
     * @protected
     */
    protected _element: JQuery;

    /**
     * Constructor.
     * @param {IssueClickFn} _onClick
     */
    public constructor(protected readonly _onClick: IssueClickFn) {
        this._element = jQuery('<div class="ft-issues"/>');
    }

    /**
     * Element.
     * @returns {JQuery}
     */
    public getElement(): JQuery {
        return this._element;
    }

    /**
     * Show a result.
     * @param {string} headline
     * @param {boolean} ok
     * @param {CompileIssueData[]} errors
     * @param {CompileIssueData[]} warnings
     */
    public show(headline: string, ok: boolean, errors: CompileIssueData[], warnings: CompileIssueData[]): void {
        this._element.empty();

        const alert = jQuery('<div class="alert py-2 mb-2"/>').addClass(ok ? 'alert-success' : 'alert-danger').text(headline).appendTo(this._element);

        alert.append(' ', jQuery('<button type="button" class="btn-close float-end"/>').attr('aria-label', I18n.t('Close')).on('click', (): void => {
            this.clear();
        }));

        const list = jQuery('<ul class="list-unstyled mb-0 small"/>').appendTo(this._element);
        const add = (issue: CompileIssueData, error: boolean): void => {
            const li = jQuery('<li/>').appendTo(list);
            li.append(Html.icon(error ? 'fa-circle-xmark text-danger' : 'fa-triangle-exclamation text-warning'), ' ');
            li.append(Html.link(issue.path === '' ? I18n.t('(workflow)') : issue.path, (): void => this._onClick(issue.path)), ': ', Html.text(issue.message));
        };

        for (const issue of errors) {
            add(issue, true);
        }

        for (const issue of warnings) {
            add(issue, false);
        }
    }

    /**
     * Clear.
     */
    public clear(): void {
        this._element.empty();
    }

}