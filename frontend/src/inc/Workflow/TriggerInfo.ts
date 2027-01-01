// New: info box of the trigger entries in the entry form (E1 of flowtree docs/entries-roadmap.md)
import {Workflow as WorkflowApi} from '../Api/Workflow';
import {I18n} from '../I18n/I18n';
import {Format} from '../Utils/Format';
import {Html} from '../Utils/Html';

/**
 * TriggerInfo - below the config of a trigger entry: the URL of a Webhook (with copy button) or the next runs of a
 * Schedule (asked from the node, updated while the config is edited).
 */
export class TriggerInfo {

    /**
     * Entry types with an info box.
     */
    public static readonly TYPES: readonly string[] = ['Schedule', 'Webhook'];

    /**
     * Element.
     * @protected
     */
    protected readonly _element: JQuery = jQuery('<div class="ft-trigger-info border rounded p-2 mt-3 small"/>');

    /**
     * Debounce timer.
     * @protected
     */
    protected _timer: number | null = null;

    /**
     * Requests sent (only the latest answer is shown).
     * @protected
     */
    protected _request: number = 0;

    /**
     * Constructor.
     * @param {string} _type
     * @param {string|undefined} _workflowId
     * @param {() => Record<string, unknown>} _config current config of the form
     */
    public constructor(
        protected readonly _type: string,
        protected readonly _workflowId: string | undefined,
        protected readonly _config: () => Record<string, unknown>
    ) {
        this.update();
    }

    /**
     * Webhook URL of a workflow and path.
     * @param {string} workflowId
     * @param {string} path
     * @returns {string}
     */
    public static url(workflowId: string, path: string): string {
        const clean = path.split('/').filter((s: string): boolean => s !== '').join('/');

        return `${window.location.origin}/hook/${encodeURIComponent(workflowId)}/${clean}`;
    }

    /**
     * Element.
     * @returns {JQuery}
     */
    public getElement(): JQuery {
        return this._element;
    }

    /**
     * Update soon (config edited).
     */
    public changed(): void {
        if (this._timer !== null) {
            window.clearTimeout(this._timer);
        }

        this._timer = window.setTimeout((): void => {
            this._timer = null;
            this.update();
        }, 400);
    }

    /**
     * Show the current state.
     */
    public update(): void {
        let config: Record<string, unknown>;

        try {
            config = this._config();
        } catch {
            return;
        }

        if (this._type === 'Webhook') {
            this._webhook(config);
        } else {
            this._schedule(config).then();
        }
    }

    /**
     * URL and call of a webhook.
     * @param {Record<string, unknown>} config
     * @protected
     */
    protected _webhook(config: Record<string, unknown>): void {
        this._element.empty().append(Html.text(I18n.t('Webhook URL'), 'div', 'fw-semibold mb-1'));

        if (this._workflowId === undefined) {
            this._element.append(Html.muted(I18n.t('Save the workflow to get the URL.')));
            return;
        }

        const path = typeof config.path === 'string' ? config.path : '';
        const method = typeof config.method === 'string' ? config.method : 'POST';
        const url = TriggerInfo.url(this._workflowId, path);
        const copy = jQuery('<button type="button" class="btn btn-sm btn-outline-secondary"/>')
        .attr('title', I18n.t('Copy'))
        .append(Html.icon('fa-copy'));

        copy.on('click', (): void => {
            navigator.clipboard.writeText(url).then((): void => {
                copy.empty().append(Html.icon('fa-check'));
            }, (): void => undefined);
        });

        this._element.append(
            jQuery('<div class="input-group input-group-sm"/>').append(
                jQuery('<span class="input-group-text font-monospace"/>').text(method),
                jQuery('<input type="text" class="form-control font-monospace" readonly/>').val(url),
                copy
            ),
            Html.text(I18n.t('Active once the workflow is saved. :name in the path is passed as route.name.'), 'div', 'form-text')
        );
    }

    /**
     * Next runs of a schedule.
     * @param {Record<string, unknown>} config
     * @protected
     */
    protected async _schedule(config: Record<string, unknown>): Promise<void> {
        const request = ++this._request;

        try {
            const preview = await WorkflowApi.schedulePreview(config);

            if (request !== this._request) {
                return;
            }

            this._element.empty().append(Html.text(I18n.t('Next runs'), 'div', 'fw-semibold mb-1'));

            if (preview.errors.length > 0) {
                this._element.append(jQuery('<div class="text-danger"/>').text(preview.errors.join(', ')));
                return;
            }

            if (preview.runs.length === 0) {
                this._element.append(Html.muted(I18n.t('No run: add a rule.')));
                return;
            }

            const list = jQuery('<ul class="mb-0 ps-3"/>');

            for (const run of preview.runs) {
                list.append(jQuery('<li/>').text(Format.dateTime(run)));
            }

            this._element.append(list);
        } catch {
            if (request === this._request) {
                this._element.empty().append(Html.muted(I18n.t('Next runs not available.')));
            }
        }
    }

}