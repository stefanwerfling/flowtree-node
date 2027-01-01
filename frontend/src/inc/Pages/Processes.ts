import {
    ButtonClass2,
    ButtonDefault2,
    ButtonMenu2,
    ButtonMenuPosition2,
    Card2,
    CardBodyType2,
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
import {ProcessListCells} from '../Process/ProcessListCells';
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
 * Process list (U6 of flowtree docs/ui-roadmap.md): one row per top-level process with several lines per cell (what,
 * where, error; status with progress; who is responsible; times), child processes expandable, a click on the row opens
 * the process. Filters in the card header, paging, live refresh over the web socket (debounced).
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
     * Status toggle buttons.
     * @protected
     */
    protected _status: Map<ProcessStatus, JQuery> = new Map<ProcessStatus, JQuery>();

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
     * Processes whose children are shown (kept over reloads).
     * @protected
     */
    protected _expanded: Set<string> = new Set<string>();

    /**
     * Child rows per parent process.
     * @protected
     */
    protected _childRows: Map<string, JQuery[]> = new Map<string, JQuery[]>();

    /**
     * Child ids per shown parent (collapse removes the grandchildren too).
     * @protected
     */
    protected _childIds: Map<string, string[]> = new Map<string, string[]>();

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

        this._card = new Card2({title: I18n.t('Processes'), bodyType: CardBodyType2.table});
        this._card.appendTo(this._addColumn());

        if (Session.canControlProcesses()) {
            const cleanup = new ButtonDefault2({title: I18n.t('Clean up now'), icon: 'fa-broom', shape: 'btn-sm'});

            cleanup.setOnClickFn((): void => {
                this._cleanup().then();
            });
            cleanup.appendTo(this._card.getToolsElement());
        }

        this._buildFilter(this._card);
        this._table = new SimpleTable(['', I18n.t('Process'), I18n.t('Status'), I18n.t('Responsible'), I18n.t('Started'), I18n.t('Updated'), ''], false);
        this._table.getElement().addClass('ft-process-list align-top');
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
     * Filters in the header of the list: status buttons, workflow, id search, live; stop reason and entry behind
     * "More filters".
     * @param {Card2} card
     * @protected
     */
    protected _buildFilter(card: Card2): void {
        const bar = jQuery('<div class="ft-list-filter d-flex flex-wrap gap-2 align-items-center p-2 border-bottom"/>').appendTo(card.getBodyElement());
        const apply = (): void => {
            this._offset = 0;
            this._stream?.setFilter(this._streamFilter());
            this._reload().then();
        };

        // status as toggle buttons ---------------------------------------------------------------------------------
        const group = jQuery('<div class="btn-group btn-group-sm flex-wrap" role="group"/>').attr('aria-label', I18n.t('Status')).appendTo(bar);

        for (const status of Object.values(ProcessStatus)) {
            const button = jQuery('<button type="button" class="btn btn-outline-secondary"/>')
            .text(StatusStyle.processLabel(status))
            .toggleClass('active', this._preset.status?.includes(status) === true)
            .on('click', (): void => {
                button.toggleClass('active');
                button.attr('aria-pressed', button.hasClass('active') ? 'true' : 'false');
                apply();
            })
            .appendTo(group);

            button.attr('aria-pressed', button.hasClass('active') ? 'true' : 'false');
            this._status.set(status, button);
        }

        // workflow, search ---------------------------------------------------------------------------------------
        this._workflow = new Select2({values: [{key: '', value: I18n.t('all workflows')}], class: 'form-select-sm'});
        this._workflow.getElement().css('max-width', '16rem').attr('aria-label', I18n.t('Workflow'));
        this._workflow.getElement().on('change', apply);
        bar.append(this._workflow.getElement());

        this._search = new Input2({placeholder: I18n.t('Process id'), class: 'form-control-sm'});
        this._search.getElement().css('max-width', '11rem');
        bar.append(this._search.getElement());

        // more filters -------------------------------------------------------------------------------------------
        const more = jQuery('<div class="w-100 d-none d-flex flex-wrap gap-2 align-items-center"/>');
        const moreLink = Html.link(I18n.t('More filters'), (): void => {
            more.toggleClass('d-none');
        }).addClass('small');

        bar.append(moreLink);

        const tools = jQuery('<div class="ms-auto d-flex gap-2 align-items-center"/>').appendTo(bar);
        const reset = new ButtonDefault2({title: I18n.t('Reset'), icon: 'fa-xmark', shape: 'btn-sm'});

        reset.setOnClickFn((): void => {
            this._workflow?.setSelectedValue('');
            this._reason?.setSelectedValue('');
            this._entry?.setValue('');
            this._search?.setValue('');

            for (const button of this._status.values()) {
                button.removeClass('active').attr('aria-pressed', 'false');
            }

            apply();
        });
        reset.appendTo(tools);

        this._live = new Switch2({label: I18n.t('Live'), enable: true});
        this._live.appendTo(tools);

        bar.append(more);

        const reasons: SelectOption2[] = [{key: '', value: I18n.t('any stop reason')}, ...Object.values(StopReason).map((r: string): SelectOption2 => ({key: r, value: StatusStyle.reasonLabel(r)}))];

        this._reason = new Select2({values: reasons, class: 'form-select-sm'});
        this._reason.setSelectedValue('');
        this._reason.getElement().css('max-width', '14rem').attr('aria-label', I18n.t('Stop reason of a token'));
        this._reason.getElement().on('change', apply);
        more.append(this._reason.getElement());

        this._entry = new Input2({placeholder: I18n.t('Token on entry (id)'), class: 'form-control-sm'});
        this._entry.getElement().css('max-width', '14rem');
        more.append(this._entry.getElement());

        for (const input of [this._entry, this._search]) {
            input.getElement().on('keypress', (event: JQuery.KeyPressEvent): void => {
                if (event.key === 'Enter') {
                    apply();
                }
            });
        }

        if (this._preset.parentId !== undefined) {
            const parentId = this._preset.parentId;

            bar.append(jQuery('<div class="w-100 small"/>').append(Html.muted(`${I18n.t('Children of process')} `), Html.link(parentId, (): void => {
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
                this._workflow?.addValue({key: wf.id, value: wf.name});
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
     * Current filter. Without a filter on status, stop reason, entry or id only top-level processes are listed,
     * children are expanded in their parent's row.
     * @returns {ProcessListRequest}
     * @protected
     */
    protected _filter(): ProcessListRequest {
        const filter: ProcessListRequest = {offset: this._offset, limit: Processes.LIMIT};
        const workflow = this._workflow?.getSelectedValue() ?? '';
        const reason = this._reason?.getSelectedValue() ?? '';
        const entry = this._entry?.getValue().trim() ?? '';
        const search = this._search?.getValue().trim() ?? '';
        const status = [...this._status.entries()].filter(([, button]): boolean => button.hasClass('active')).map(([s]): ProcessStatus => s);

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
        } else if (reason === '' && entry === '' && search === '' && status.length === 0) {
            filter.roots = true;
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
     * Delete the old finished processes now (rules of the hourly cleanup; the node defaults are shown first).
     * @protected
     */
    protected async _cleanup(): Promise<void> {
        try {
            const defaults = await ProcessApi.retention();
            const days = (value: number): string => value === 0 ? I18n.t('forever') : I18n.t('%d days', value);
            const text = I18n.t('Deletes ended and aborted processes older than %s and failed ones older than %s, with their sub-processes and tasks. The retention of a workflow wins over these node defaults.', days(defaults.days), days(defaults.failedDays));

            if (!await Confirm.ask(I18n.t('Clean up now'), text, I18n.t('Clean up'), true)) {
                return;
            }

            const deleted = await ProcessApi.cleanup();

            Toast.success(I18n.t('%d process(es) deleted', deleted));
            await this._reload();
        } catch (e) {
            Toast.error(e);
        }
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
            this._childRows.clear();
            this._childIds.clear();

            if (response.list.length === 0) {
                table.setEmpty(I18n.t('No processes.'));
            }

            const reopen: Promise<void>[] = [];

            for (const item of response.list) {
                const row = this._renderRow(table, item, 0, null);

                if (this._expanded.has(item.id) && item.children > 0) {
                    reopen.push(this._expand(table, item, 0, row));
                }
            }

            this._renderPaging(response.total, response.list.length);
            await Promise.all(reopen);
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
     * @param {number} depth 0 = top level, children below their parent
     * @param {JQuery|null} after insert after this row (children), else append
     * @returns {JQuery} the row
     * @protected
     */
    protected _renderRow(table: SimpleTable, item: ProcessListItem, depth: number, after: JQuery | null): JQuery {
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

        // expand toggle of the children
        const toggle = jQuery('<span class="text-nowrap"/>');
        let row: JQuery | null = null;

        if (item.children > 0) {
            const button = jQuery('<button type="button" class="btn btn-sm btn-link p-0 text-decoration-none"/>')
            .attr('aria-expanded', this._expanded.has(item.id) ? 'true' : 'false')
            .attr('title', I18n.t('%d child process(es)', item.children))
            .append(Html.icon(this._expanded.has(item.id) ? 'fa-chevron-down' : 'fa-chevron-right'), ` ${item.children}`)
            .on('click', (): void => {
                if (row === null) {
                    return;
                }

                if (this._expanded.has(item.id)) {
                    this._expanded.delete(item.id);
                    this._collapse(item.id);
                    button.attr('aria-expanded', 'false').find('i').removeClass('fa-chevron-down').addClass('fa-chevron-right');
                } else {
                    this._expanded.add(item.id);
                    button.attr('aria-expanded', 'true').find('i').removeClass('fa-chevron-right').addClass('fa-chevron-down');
                    this._expand(table, item, depth, row).then();
                }
            });

            toggle.append(button);
        }

        const processCell = ProcessListCells.process(item, open);

        if (depth > 0) {
            processCell.css('padding-left', `${depth * 1.25}rem`).prepend(jQuery('<span class="text-body-secondary me-1 float-start" aria-hidden="true"/>').text('↳'));
        }

        const tr = table.addRow([
            toggle,
            processCell,
            ProcessListCells.status(item),
            ProcessListCells.responsible(item),
            ProcessListCells.time(item),
            Format.dateTimeShort(item.updated),
            menu.getElement()
        ]).getElement();

        tr.addClass('ft-row-click').on('click', (event: JQuery.ClickEvent): void => {
            if (jQuery(event.target).closest('a, button, input, select, .dropdown-menu').length === 0) {
                open();
            }
        });

        if (depth > 0) {
            tr.addClass('ft-row-child');
        }

        if (after !== null) {
            tr.insertAfter(after);
        }

        row = tr;

        return tr;
    }

    /**
     * Show the children of a process below its row.
     * @param {SimpleTable} table
     * @param {ProcessListItem} parent
     * @param {number} depth of the parent
     * @param {JQuery} row of the parent
     * @protected
     */
    protected async _expand(table: SimpleTable, parent: ProcessListItem, depth: number, row: JQuery): Promise<void> {
        try {
            const response = await ProcessApi.list({parentId: parent.id, limit: Processes.LIMIT});
            const rows: JQuery[] = [];
            let after = row;

            this._collapse(parent.id);

            for (const child of response.list) {
                after = this._renderRow(table, child, depth + 1, after);
                rows.push(after);

                if (this._expanded.has(child.id) && child.children > 0) {
                    // eslint-disable-next-line no-await-in-loop -- nested children in order below their parent
                    await this._expand(table, child, depth + 1, after);
                    after = this._lastRow(child.id, after);
                }
            }

            if (response.total > response.list.length) {
                const more = table.addRow(['', jQuery('<span/>').css('padding-left', `${(depth + 1) * 1.25}rem`).append(Html.link(I18n.t('All %d child processes', response.total), (): void => {
                    Nav.load(new Processes({parentId: parent.id})).then();
                }))]).getElement().insertAfter(after);

                rows.push(more);
            }

            this._childRows.set(parent.id, rows);
            this._childIds.set(parent.id, response.list.map((c: ProcessListItem): string => c.id));
        } catch (e) {
            Toast.error(e);
        }
    }

    /**
     * Last row of a process with its expanded children.
     * @param {string} id
     * @param {JQuery} row
     * @returns {JQuery}
     * @protected
     */
    protected _lastRow(id: string, row: JQuery): JQuery {
        const children = this._childRows.get(id);

        if (children === undefined || children.length === 0) {
            return row;
        }

        const ids = this._childIds.get(id) ?? [];
        const last = children[children.length - 1];

        // the last child may have shown children itself (not when the last row is the "all children" link)
        return ids.length === children.length ? this._lastRow(ids[ids.length - 1], last) : last;
    }

    /**
     * Remove the child rows of a process (and theirs).
     * @param {string} id
     * @protected
     */
    protected _collapse(id: string): void {
        for (const child of this._childIds.get(id) ?? []) {
            this._collapse(child);
        }

        for (const row of this._childRows.get(id) ?? []) {
            row.remove();
        }

        this._childRows.delete(id);
        this._childIds.delete(id);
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