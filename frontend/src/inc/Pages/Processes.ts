import {
    Badge2,
    ButtonClass2,
    ButtonDefault2,
    ButtonMenu2,
    ButtonMenuPosition2,
    Card2,
    CardBodyType2,
    CheckBox2,
    Input2,
    Select2,
    type SelectOption2,
    Switch2
} from 'bambooo';
import {ProcessStatus, StopReason} from '@stefanwerfling/flowtree/schemas';
import type {NodeEvent, ProcessListItem, ProcessListRequest} from 'flowtree-node-schemas';
import {Process as ProcessApi} from '../Api/Process';
import {Workflow as WorkflowApi} from '../Api/Workflow';
import {Confirm} from '../Dialogs/Confirm';
import {Nav} from '../Nav';
import {Session} from '../Session';
import {Debounce} from '../Utils/Debounce';
import {Format} from '../Utils/Format';
import {Html} from '../Utils/Html';
import {SimpleTable} from '../Utils/SimpleTable';
import {StatusStyle} from '../Utils/StatusStyle';
import {Toast} from '../Utils/Toast';
import {EventStream} from '../Ws/EventStream';
import {BasePage} from './BasePage';
import {ProcessDetail} from './ProcessDetail';
import {I18n} from '../I18n/I18n';

/**
 * Preset filter of the process list.
 */
export type ProcessesFilter = {
    workflow?: string;
    parentId?: string;
    status?: ProcessStatus[];
};

/**
 * Process list: filters (workflow, status, stop reason, entry, id search), paging, live refresh over the web
 * socket (debounced).
 */
export class Processes extends BasePage {

    /**
     * Page name (menu).
     */
    public static readonly NAME = 'processes';

    /**
     * Page size.
     */
    public static readonly LIMIT = 50;

    /**
     * Name.
     * @protected
     */
    protected override _name: string = Processes.NAME;

    /**
     * Offset.
     * @protected
     */
    protected _offset: number = 0;

    /**
     * Filter inputs.
     * @protected
     */
    protected _workflow: Select2 | null = null;

    /**
     * Status checkboxes.
     * @protected
     */
    protected _status: Map<ProcessStatus, CheckBox2> = new Map<ProcessStatus, CheckBox2>();

    /**
     * Stop reason.
     * @protected
     */
    protected _reason: Select2 | null = null;

    /**
     * Entry id.
     * @protected
     */
    protected _entry: Input2 | null = null;

    /**
     * Id prefix.
     * @protected
     */
    protected _search: Input2 | null = null;

    /**
     * Live switch.
     * @protected
     */
    protected _live: Switch2 | null = null;

    /**
     * Table card.
     * @protected
     */
    protected _card: Card2 | null = null;

    /**
     * Table.
     * @protected
     */
    protected _table: SimpleTable | null = null;

    /**
     * Paging line.
     * @protected
     */
    protected _paging: JQuery | null = null;

    /**
     * Event stream.
     * @protected
     */
    protected _stream: EventStream | null = null;

    /**
     * Debounced reload.
     * @protected
     */
    protected _reloadLater: Debounce;

    /**
     * Constructor.
     * @param {ProcessesFilter} _preset
     */
    public constructor(protected readonly _preset: ProcessesFilter = {}) {
        super();
        this._reloadLater = new Debounce((): void => {
            this._reload().then();
        }, 1000);
    }

    /**
     * Load the page.
     */
    public override async loadContent(): Promise<void> {
        this._setTitle(I18n.t('Processes'));
        this._buildFilter();

        this._card = new Card2({title: I18n.t('Processes'), bodyType: CardBodyType2.table});
        this._card.appendTo(this._addColumn());
        this._table = new SimpleTable([I18n.t('Process'), I18n.t('Workflow'), I18n.t('Status'), I18n.t('Tokens'), I18n.t('Entries'), I18n.t('Stop reasons'), I18n.t('Tenant'), I18n.t('Parent'), I18n.t('Created'), I18n.t('Updated'), I18n.t('Due'), '']);
        this._card.getBodyElement().append(this._table.getResponsiveElement());
        this._paging = jQuery('<div class="d-flex justify-content-between align-items-center"/>').appendTo(this._card.getFooterElement());

        await this._loadWorkflows();
        await this._reload();

        this._stream = new EventStream((event: NodeEvent): void => {
            if (event.type === 'process' && this._live?.isEnable() === true) {
                this._reloadLater.trigger();
            }
        }, this._streamFilter());

        this._stream.open();

        this._onUnload((): void => {
            this._reloadLater.cancel();
            this._stream?.close();
            this._stream = null;
        });
    }

    /**
     * Filter card.
     * @protected
     */
    protected _buildFilter(): void {
        const card = new Card2({title: I18n.t('Filter'), bodyType: CardBodyType2.none});
        card.appendTo(this._addColumn());

        const body = card.getBodyElement();
        const row = jQuery('<div class="row g-2 align-items-end"/>').appendTo(body);
        const col = (label: string, content: JQuery, size: string = 'col-md-3'): void => {
            jQuery('<div/>').addClass(size).append(jQuery('<label class="form-label small mb-1"/>').text(label), content).appendTo(row);
        };

        this._workflow = new Select2({values: [{key: '', value: I18n.t('all workflows')}], class: 'form-select-sm'});
        col(I18n.t('Workflow'), this._workflow.getElement());

        const reasons: SelectOption2[] = [{key: '', value: I18n.t('any')}, ...Object.values(StopReason).map((r: string): SelectOption2 => ({key: r, value: StatusStyle.reasonLabel(r)}))];
        this._reason = new Select2({values: reasons, class: 'form-select-sm'});
        this._reason.setSelectedValue('');
        col(I18n.t('Stop reason of a token'), this._reason.getElement(), 'col-md-2');

        this._entry = new Input2({placeholder: I18n.t('entry id'), class: 'form-control-sm'});
        col(I18n.t('Token on entry'), this._entry.getElement(), 'col-md-2');

        this._search = new Input2({placeholder: I18n.t('id prefix'), class: 'form-control-sm'});
        col(I18n.t('Process id'), this._search.getElement(), 'col-md-2');

        const buttons = jQuery('<div class="col-md-3 d-flex gap-2 align-items-center"/>').appendTo(row);
        const apply = new ButtonDefault2({title: I18n.t('Apply'), icon: 'fa-filter', btnClass: ButtonClass2.primary});
        apply.setOnClickFn((): void => {
            this._offset = 0;
            this._stream?.setFilter(this._streamFilter());
            this._reload().then();
        });
        apply.appendTo(buttons);

        const reset = new ButtonDefault2({title: I18n.t('Reset'), icon: 'fa-xmark'});
        reset.setOnClickFn((): void => {
            this._workflow?.setSelectedValue('');
            this._reason?.setSelectedValue('');
            this._entry?.setValue('');
            this._search?.setValue('');

            for (const box of this._status.values()) {
                box.setChecked(false);
            }

            this._offset = 0;
            this._stream?.setFilter(this._streamFilter());
            this._reload().then();
        });
        reset.appendTo(buttons);

        this._live = new Switch2({label: I18n.t('Live'), enable: true});
        this._live.appendTo(buttons);

        const statusRow = jQuery('<div class="mt-2"/>').appendTo(body);
        statusRow.append(jQuery('<span class="small me-2"/>').text(`${I18n.t('Status')}:`));

        for (const status of Object.values(ProcessStatus)) {
            const box = new CheckBox2({label: StatusStyle.processLabel(status), checked: this._preset.status?.includes(status) === true, class: 'form-check-inline'});
            box.appendTo(statusRow);
            this._status.set(status, box);
        }

        for (const input of [this._entry, this._search]) {
            input.getElement().on('keypress', (event: JQuery.KeyPressEvent): void => {
                if (event.key === 'Enter') {
                    this._offset = 0;
                    this._reload().then();
                }
            });
        }

        if (this._preset.parentId !== undefined) {
            const parentId = this._preset.parentId;
            body.append(jQuery('<div class="mt-2 small"/>').append(Html.muted(`${I18n.t('Children of process')} `), Html.link(parentId, (): void => {
                Nav.load(new ProcessDetail(parentId)).then();
            })));
        }
    }

    /**
     * Fill the workflow select.
     * @protected
     */
    protected async _loadWorkflows(): Promise<void> {
        try {
            const list = await WorkflowApi.list();

            for (const wf of list.sort((a, b): number => a.name.localeCompare(b.name))) {
                this._workflow?.addValue({key: wf.id, value: `${wf.name} (${wf.id})`});
            }
        } catch (e) {
            console.error(e);
        }

        const preset = this._preset.workflow ?? '';

        if (preset !== '' && this._workflow?.hasValue(preset) === false) {
            this._workflow.addValue({key: preset, value: preset});
        }

        this._workflow?.setSelectedValue(preset);
    }

    /**
     * Current filter.
     * @returns {ProcessListRequest}
     * @protected
     */
    protected _filter(): ProcessListRequest {
        const filter: ProcessListRequest = {offset: this._offset, limit: Processes.LIMIT};
        const workflow = this._workflow?.getSelectedValue() ?? '';
        const reason = this._reason?.getSelectedValue() ?? '';
        const entry = this._entry?.getValue().trim() ?? '';
        const search = this._search?.getValue().trim() ?? '';
        const status = [...this._status.entries()].filter(([, box]): boolean => box.isChecked()).map(([s]): ProcessStatus => s);

        if (workflow !== '') {
            filter.workflow = workflow;
        }

        if (reason !== '') {
            filter.reason = reason as StopReason;
        }

        if (entry !== '') {
            filter.entry = entry;
        }

        if (search !== '') {
            filter.search = search;
        }

        if (status.length > 0) {
            filter.status = status;
        }

        if (this._preset.parentId !== undefined) {
            filter.parentId = this._preset.parentId;
        }

        return filter;
    }

    /**
     * Event filter of the web socket.
     * @returns {{workflow?: string}}
     * @protected
     */
    protected _streamFilter(): {workflow?: string; process?: string;} {
        const workflow = this._workflow?.getSelectedValue() ?? this._preset.workflow ?? '';

        if (this._preset.parentId !== undefined) {
            return {process: this._preset.parentId};
        }

        return workflow === '' ? {} : {workflow: workflow};
    }

    /**
     * Load the page of processes.
     * @protected
     */
    protected async _reload(): Promise<void> {
        const table = this._table;

        if (table === null) {
            return;
        }

        this._card?.showLoading();

        try {
            const response = await ProcessApi.list(this._filter());

            table.clear();

            if (response.list.length === 0) {
                table.setEmpty(I18n.t('No processes.'));
            }

            for (const item of response.list) {
                this._renderRow(table, item);
            }

            this._renderPaging(response.total, response.list.length);
        } catch (e) {
            Toast.error(e);
        } finally {
            this._card?.hideLoading();
        }
    }

    /**
     * One process row.
     * @param {SimpleTable} table
     * @param {ProcessListItem} item
     * @protected
     */
    protected _renderRow(table: SimpleTable, item: ProcessListItem): void {
        const open = (): void => {
            Nav.load(new ProcessDetail(item.id)).then();
        };

        const menu = new ButtonMenu2({icon: 'fa-solid fa-bars', btnClass: ButtonClass2.default, shape: 'btn-sm', position: ButtonMenuPosition2.none, positionRight: true});
        menu.addMenuItem(I18n.t('Open'), open, 'fa-solid fa-magnifying-glass');

        if (Session.canControlProcesses()) {
            menu.addMenuItem(I18n.t('Retry stopped tokens'), (): void => {
                this._run(async(): Promise<string> => I18n.t('%d token(s) retried', await ProcessApi.retry(item.id))).then();
            }, 'fa-solid fa-rotate-right');

            menu.addMenuItem(I18n.t('Cancel'), (): void => {
                Confirm.ask(I18n.t('Cancel process'), I18n.t('Cancel process %s?', item.id), I18n.t('Cancel process'), true).then(async(ok: boolean): Promise<void> => {
                    if (ok) {
                        await this._run(async(): Promise<string> => {
                            await ProcessApi.cancel(item.id);

                            return I18n.t('Process cancelled');
                        });
                    }
                });
            }, 'fa-solid fa-ban');

            menu.addDivider();
            menu.addMenuItem(I18n.t('Delete'), (): void => {
                Confirm.ask(I18n.t('Delete process'), I18n.t('Delete process %s with its state?', item.id), I18n.t('Delete'), true).then(async(ok: boolean): Promise<void> => {
                    if (ok) {
                        await this._run(async(): Promise<string> => {
                            await ProcessApi.delete(item.id);

                            return I18n.t('Process deleted');
                        });
                    }
                });
            }, 'fa-solid fa-trash');
        }

        const workflow = jQuery('<span/>').append(Html.text(item.name), ' ', Html.muted(`v${item.version}`));
        const parent = item.parentId === null ? null : Html.link(item.parentId.slice(0, 8), (): void => {
            Nav.load(new ProcessDetail(item.parentId ?? '')).then();
        }).addClass('font-monospace').attr('title', item.parentId);

        table.addRow([
            // short ids (the filter matches a prefix), the full one as tooltip
            Html.link(item.id.slice(0, 8), open).addClass('font-monospace').attr('title', item.id),
            workflow,
            new Badge2({text: StatusStyle.processLabel(item.status), type: StatusStyle.process(item.status)}).getElement(),
            item.tokens,
            item.entries.length === 0 ? null : item.entries.join(', '),
            item.reasons.length === 0 ? null : item.reasons.map((r: string): string => StatusStyle.reasonLabel(r)).join(', '),
            item.tenant,
            parent,
            Format.dateTimeShort(item.created),
            Format.dateTimeShort(item.updated),
            Format.dateTimeShort(item.wakeAt),
            menu.getElement()
        ]);
    }

    /**
     * Paging footer.
     * @param {number} total
     * @param {number} count
     * @protected
     */
    protected _renderPaging(total: number, count: number): void {
        const paging = this._paging;

        if (paging === null) {
            return;
        }

        paging.empty();

        const from = count === 0 ? 0 : this._offset + 1;
        paging.append(Html.muted(I18n.t('%d - %d of %d', from, this._offset + count, total)));

        const buttons = jQuery('<div class="btn-group"/>').appendTo(paging);
        const prev = new ButtonDefault2({title: I18n.t('Previous'), icon: 'fa-chevron-left', disabled: this._offset === 0});
        prev.setOnClickFn((): void => {
            this._offset = Math.max(0, this._offset - Processes.LIMIT);
            this._reload().then();
        });
        prev.appendTo(buttons);

        const next = new ButtonDefault2({title: I18n.t('Next'), icon: 'fa-chevron-right', disabled: this._offset + count >= total});
        next.setOnClickFn((): void => {
            this._offset += Processes.LIMIT;
            this._reload().then();
        });
        next.appendTo(buttons);
    }

    /**
     * Run an action, toast its result, reload.
     * @param {Function} action
     * @protected
     */
    protected async _run(action: () => Promise<string>): Promise<void> {
        try {
            Toast.success(await action());
        } catch (e) {
            Toast.error(e);
        }

        await this._reload();
    }

}