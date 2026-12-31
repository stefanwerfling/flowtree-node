import {Badge2, ButtonClass2, ButtonDefault2, ButtonMenu2, ButtonMenuPosition2, Card2, CardBodyType2, NavTab2, Switch2} from 'bambooo';
import {type ProcessState, type Token, TokenStatus, type WorkflowDefinition} from '@stefanwerfling/flowtree/schemas';
import type {NodeEvent, ProcessListItem} from 'flowtree-node-schemas';
import {WorkflowEditor as GraphEditor} from 'jsngraph/workflow';
import {Process as ProcessApi} from '../Api/Process';
import {Workflow as WorkflowApi} from '../Api/Workflow';
import {Confirm} from '../Dialogs/Confirm';
import {JsonViewDialog} from '../Dialogs/JsonViewDialog';
import {Nav} from '../Nav';
import {AdoptDialog} from '../Process/AdoptDialog';
import {EntryRunsPanel} from '../Process/EntryRunsPanel';
import {RunTimelineCard} from '../Process/RunTimelineCard';
import {MoveDialog} from '../Process/MoveDialog';
import {ResumeDialog} from '../Process/ResumeDialog';
import {TokenStatusMapper} from '../Process/TokenStatusMapper';
import {Session} from '../Session';
import {Debounce} from '../Utils/Debounce';
import {Format} from '../Utils/Format';
import {Html} from '../Utils/Html';
import {SimpleTable} from '../Utils/SimpleTable';
import {StatusStyle} from '../Utils/StatusStyle';
import {Toast} from '../Utils/Toast';
import {EntryDialog} from '../Workflow/EntryDialog';
import {EntryTypeCatalog} from '../Workflow/EntryTypeCatalog';
import {GraphLoader} from '../Workflow/GraphLoader';
import {GraphMapper} from '../Workflow/GraphMapper';
import {ProcessTaskCard} from '../Task/ProcessTaskCard';
import {EventStream} from '../Ws/EventStream';
import {BasePage} from './BasePage';
import {Processes} from './Processes';
import {WorkflowEditor} from './WorkflowEditor';
import {I18n} from '../I18n/I18n';

/**
 * Process detail: read-only graph of the definition version with the token states, tokens with their
 * actions (resume, retry, cancel, move), adopt a version, delete; run data of the clicked entry (input / output per run);
 * params / global / result / trace; children;
 * live updates over the web socket.
 */
export class ProcessDetail extends BasePage {

    /**
     * Name (the Processes menu entry stays active).
     * @protected
     */
    protected override _name: string = Processes.NAME;

    /**
     * Process state.
     * @protected
     */
    protected _state: ProcessState | null = null;

    /**
     * Definition version of the process.
     * @protected
     */
    protected _definition: WorkflowDefinition | null = null;

    /**
     * Entry types.
     * @protected
     */
    protected _catalog: EntryTypeCatalog | null = null;

    /**
     * Graph viewer.
     * @protected
     */
    protected _editor: GraphEditor | null = null;

    /**
     * Graph of the definition version loaded.
     * @protected
     */
    protected _graphKey: string = '';

    /**
     * Cards.
     * @protected
     */
    protected _headCard: Card2 | null = null;

    /**
     * Token card.
     * @protected
     */
    protected _tokenCard: Card2 | null = null;

    /**
     * Data card body.
     * @protected
     */
    protected _dataCard: Card2 | null = null;

    /**
     * Run data of the clicked entry.
     * @protected
     */
    protected _runs: EntryRunsPanel | null = null;

    /**
     * Run timeline + replay.
     * @protected
     */
    protected _timeline: RunTimelineCard | null = null;

    /**
     * Children card.
     * @protected
     */
    protected _childCard: Card2 | null = null;

    /**
     * User tasks card.
     * @protected
     */
    protected _tasks: ProcessTaskCard | null = null;

    /**
     * Graph container.
     * @protected
     */
    protected _container: JQuery | null = null;

    /**
     * Live switch.
     * @protected
     */
    protected _live: Switch2 | null = null;

    /**
     * Debounced reload.
     * @protected
     */
    protected _reloadLater: Debounce;

    /**
     * Constructor.
     * @param {string} _processId
     */
    public constructor(protected readonly _processId: string) {
        super();
        this._reloadLater = new Debounce((): void => {
            this._reload().then();
        }, 700);
    }

    /**
     * Load the page.
     */
    public override async loadContent(): Promise<void> {
        this._setTitle(I18n.t('Process %s', this._processId));

        try {
            this._catalog = await EntryTypeCatalog.load();
        } catch (e) {
            console.error(e);
        }

        this._headCard = new Card2({title: Html.text(I18n.t('Process %s', this._processId)), bodyType: CardBodyType2.none});
        this._headCard.appendTo(this._addColumn());
        this._buildTools();

        const graphCard = new Card2({title: I18n.t('Graph'), bodyType: CardBodyType2.none});
        graphCard.appendTo(this._addColumn());
        this._container = jQuery('<div class="ft-editor ft-editor-small"/>').appendTo(graphCard.getBodyElement());

        this._tasks = new ProcessTaskCard(this._addColumn(), this._processId);

        this._timeline = new RunTimelineCard(this._addColumn(), (): GraphEditor | null => this._editor, (entry: string): void => {
            this._runs?.select(entry);
        }, (): void => {
            this._renderGraph().then();
        });

        this._runs = new EntryRunsPanel(this._addColumn());

        this._tokenCard = new Card2({title: I18n.t('Tokens'), bodyType: CardBodyType2.table});
        this._tokenCard.appendTo(this._addColumn());

        this._dataCard = new Card2({title: I18n.t('Data'), bodyType: CardBodyType2.none});
        this._dataCard.appendTo(this._addColumn());

        this._childCard = new Card2({title: I18n.t('Child processes'), bodyType: CardBodyType2.table});
        this._childCard.appendTo(this._addColumn());

        await this._reload();

        const stream = new EventStream((event: NodeEvent): void => {
            if (event.type !== 'process' || this._live?.isEnable() !== true) {
                return;
            }

            if (event.id === this._processId && event.deleted === true) {
                Toast.info(I18n.t('The process was deleted'));
                Nav.load(new Processes()).then();
                return;
            }

            this._reloadLater.trigger();
        }, {process: this._processId});

        stream.open();

        this._onUnload((): void => {
            this._reloadLater.cancel();
            stream.close();
            this._tasks?.destroy();
            this._tasks = null;
            this._timeline?.destroy();
            this._timeline = null;
            this._editor?.destroy();
            this._editor = null;
        });
    }

    /**
     * Header tools.
     * @protected
     */
    protected _buildTools(): void {
        const tools = this._headCard?.getToolsElement().addClass('ft-toolbar');

        if (tools === undefined) {
            return;
        }

        const button = (title: string, icon: string, click: () => void, btnClass: ButtonClass2 = ButtonClass2.default): void => {
            const btn = new ButtonDefault2({title: title, icon: icon, btnClass: btnClass});
            btn.setOnClickFn(click);
            btn.appendTo(tools);
        };

        this._live = new Switch2({label: I18n.t('Live'), enable: true, class: 'd-inline-block me-2'});
        this._live.appendTo(tools);

        button(I18n.t('Refresh'), 'fa-rotate', (): void => {
            this._reload().then();
        });

        button(I18n.t('State JSON'), 'fa-code', (): void => {
            JsonViewDialog.show(I18n.t('Process %s', this._processId), this._state);
        });

        if (Session.canControlProcesses()) {
            button(I18n.t('Resume'), 'fa-forward', (): void => {
                ResumeDialog.open(this._processId, undefined, '', (): void => {
                    this._reload().then();
                });
            });

            button(I18n.t('Retry all'), 'fa-rotate-right', (): void => {
                this._run(async(): Promise<string> => I18n.t('%d token(s) retried', await ProcessApi.retry(this._processId))).then();
            });

            button(I18n.t('Adopt version'), 'fa-code-compare', (): void => {
                this._openAdopt().then();
            });

            button(I18n.t('Cancel'), 'fa-ban', (): void => {
                Confirm.ask(I18n.t('Cancel process'), I18n.t('Cancel process %s?', this._processId), I18n.t('Cancel process'), true).then(async(ok: boolean): Promise<void> => {
                    if (ok) {
                        await this._run(async(): Promise<string> => {
                            await ProcessApi.cancel(this._processId);

                            return I18n.t('Process cancelled');
                        });
                    }
                });
            }, ButtonClass2.warning);

            button(I18n.t('Delete'), 'fa-trash', (): void => {
                Confirm.ask(I18n.t('Delete process'), I18n.t('Delete process %s with its state?', this._processId), I18n.t('Delete'), true).then(async(ok: boolean): Promise<void> => {
                    if (!ok) {
                        return;
                    }

                    try {
                        await ProcessApi.delete(this._processId);
                        Toast.success(I18n.t('Process deleted'));
                        await Nav.load(new Processes());
                    } catch (e) {
                        Toast.error(e);
                    }
                });
            }, ButtonClass2.danger);
        }
    }

    /**
     * Load state + definition and render.
     * @protected
     */
    protected async _reload(): Promise<void> {
        this._headCard?.showLoading();

        try {
            const response = await ProcessApi.get(this._processId);

            if (response.process === undefined) {
                Toast.warning(I18n.t('Process %s not found', this._processId));
                return;
            }

            this._state = response.process;
            this._definition = response.definition ?? null;

            this._renderHead();
            await this._renderGraph();
            this._renderTokens();
            this._renderData();
            this._runs?.update(response.process, this._definition);
            this._timeline?.update(response.process, (entry: string): string => this._entryName(entry));
            await this._renderChildren();
            await this._tasks?.reload();
        } catch (e) {
            Toast.error(e);
        } finally {
            this._headCard?.hideLoading();
        }
    }

    /**
     * Header: ids, status, stats.
     * @protected
     */
    protected _renderHead(): void {
        const state = this._state;
        const body = this._headCard?.getBodyElement();

        if (state === null || body === undefined) {
            return;
        }

        body.empty();

        const row = jQuery('<div class="row"/>').appendTo(body);
        const list = (items: [string, JQuery | string | null][]): void => {
            const dl = jQuery('<dl class="row mb-0 small"/>').appendTo(jQuery('<div class="col-md-6"/>').appendTo(row));

            for (const [key, value] of items) {
                Html.text(key, 'dt', 'col-sm-4').appendTo(dl);
                let content: JQuery = Html.muted('-');

                if (typeof value === 'string') {
                    content = Html.text(value);
                } else if (value !== null) {
                    content = value;
                }

                jQuery('<dd class="col-sm-8"/>').append(content).appendTo(dl);
            }
        };

        const processLink = (id: string | null): JQuery | null => id === null ? null : Html.link(id, (): void => {
            Nav.load(new ProcessDetail(id)).then();
        });

        const workflowLink = Html.link(`${this._definition?.name ?? state.workflow} v${state.version}`, (): void => {
            Nav.load(new WorkflowEditor(state.workflow, state.version)).then();
        });

        list([
            [I18n.t('Status'), new Badge2({text: StatusStyle.processLabel(state.status), type: StatusStyle.process(state.status)}).getElement()],
            [I18n.t('Workflow'), workflowLink],
            [I18n.t('Hash'), Html.code(state.hash)],
            [I18n.t('Auto adopt'), state.autoAdopt ? I18n.t('yes') : I18n.t('no')],
            [I18n.t('Parent'), processLink(state.parentId)],
            [I18n.t('Root'), processLink(state.rootId)],
            [I18n.t('Owner node'), state.owner],
            [I18n.t('Tenant'), state.tenant],
            [I18n.t('Trigger'), state.triggerSource]
        ]);

        list([
            [I18n.t('Revision'), `${state.revision}`],
            [I18n.t('Tokens'), `${state.tokens.length}`],
            [I18n.t('Steps (run / total)'), `${state.stats.steps} / ${state.stats.stepsTotal}`],
            [I18n.t('Run time / work time'), `${Format.ms(state.stats.runTime)} / ${Format.ms(state.stats.workTime)}`],
            [I18n.t('Began'), Format.dateTime(state.stats.began)],
            [I18n.t('Ended'), Format.dateTime(state.stats.ended)],
            [I18n.t('Due'), Format.dateTime(state.wakeAt)]
        ]);
    }

    /**
     * Graph with the token states (the definition is loaded once per version).
     * @protected
     */
    protected async _renderGraph(): Promise<void> {
        const state = this._state;
        const container = this._container;

        if (state === null || container === null) {
            return;
        }

        if (this._definition === null || this._catalog === null) {
            container.empty().removeClass('ft-editor').append(Html.text(I18n.t('The definition of this process is not available.'), 'div', 'text-muted'));
            return;
        }

        const key = `${state.workflow}|${state.version}`;

        if (this._editor === null) {
            this._editor = new GraphEditor(container[0], {
                types: this._catalog.nodeTypes(),
                readOnly: true,
                theme: jQuery('html').attr('data-bs-theme') === 'dark' ? 'dark' : 'light',
                fitOnLoad: true,
                minimap: false
            });

            this._editor.on('nodeClick', (event): void => {
                this._runs?.select(event.id);
            });

            this._editor.on('nodeDblClick', (event): void => {
                this._showEntry(event.id).then();
            });
        }

        if (this._graphKey !== key) {
            await GraphLoader.load(this._editor, this._definition, this._catalog);
            this._graphKey = key;
        }

        if (this._timeline?.isReplaying() === true) {
            // the replay owns the picture until it is closed
            return;
        }

        const editor = this._editor;
        const statuses = TokenStatusMapper.map(state);

        editor.clearStatus();

        for (const [entry, status] of statuses) {
            if (editor.getNode(entry) !== undefined) {
                editor.setNodeStatus(entry, status.status, status.icon === undefined ? {message: status.message} : {message: status.message, icon: status.icon});
            }
        }

        if (statuses.size > 0) {
            editor.setRunPath([...statuses.keys()].filter((id: string): boolean => editor.getNode(id) !== undefined));
        }
    }

    /**
     * Entry parameters (read only).
     * @param {string} id
     * @protected
     */
    protected async _showEntry(id: string): Promise<void> {
        const node = this._editor?.getNode(id);
        const data = node === undefined ? null : GraphMapper.entryOf(node);

        if (node === undefined || data === null) {
            return;
        }

        await EntryDialog.open(id, node.label ?? '', data, this._catalog?.get(data.type), true, async(): Promise<boolean> => true);
    }

    /**
     * Name of an entry.
     * @param {string} id
     * @returns {string}
     * @protected
     */
    protected _entryName(id: string): string {
        const entry = this._definition?.entries.find((e): boolean => e.id === id);

        return entry === undefined ? id : `${entry.name ?? entry.type} (${id})`;
    }

    /**
     * Token table.
     * @protected
     */
    protected _renderTokens(): void {
        const state = this._state;
        const body = this._tokenCard?.getBodyElement();

        if (state === null || body === undefined) {
            return;
        }

        const table = new SimpleTable([I18n.t('Token'), I18n.t('Entry'), I18n.t('Port'), I18n.t('Status'), I18n.t('Stop'), I18n.t('Message'), I18n.t('Wait'), I18n.t('Attempt'), I18n.t('Scope'), ''], false);

        body.empty().append(table.getResponsiveElement());

        if (state.tokens.length === 0) {
            table.setEmpty(I18n.t('No tokens (the process has ended).'));
            return;
        }

        for (const token of state.tokens) {
            const run = TokenStatusMapper.ofToken(token);
            const statusBadge = new Badge2({
                text: token.status === TokenStatus.ready ? I18n.t('ready') : I18n.t('stopped'),
                type: token.status === TokenStatus.ready ? StatusStyle.process('running') : StatusStyle.process(run.status === 'error' ? 'failed' : 'waiting')
            });

            const wait = token.wait === null ? null : TokenStatusMapper.waitText(token, token.wait.port === null ? I18n.t('retry') : I18n.t('port %s', token.wait.port));
            const message = token.stop?.error?.message ?? token.stop?.message ?? null;

            table.addRow([
                Html.code(token.id),
                Html.link(this._entryName(token.entry), (): void => {
                    this._editor?.focusNode(token.entry);
                }),
                token.port,
                statusBadge.getElement(),
                token.stop === null ? null : `${StatusStyle.reasonLabel(token.stop.reason)} (${Format.dateTime(token.stop.at)})`,
                message,
                wait,
                token.attempt,
                token.scope.length === 0 ? null : token.scope.map((s): string => `${s.split}#${s.index}`).join(' > '),
                this._tokenMenu(token)
            ]);
        }
    }

    /**
     * Actions of a token.
     * @param {Token} token
     * @returns {JQuery}
     * @protected
     */
    protected _tokenMenu(token: Token): JQuery {
        const menu = new ButtonMenu2({icon: 'fa-solid fa-bars', shape: 'btn-sm', position: ButtonMenuPosition2.none, positionRight: true});

        menu.addMenuItem(I18n.t('Params'), (): void => {
            JsonViewDialog.show(I18n.t('Params of token %s', token.id), token.params);
        }, 'fa-solid fa-code');

        if (token.stop?.error !== undefined) {
            menu.addMenuItem(I18n.t('Error'), (): void => {
                JsonViewDialog.show(I18n.t('Error of token %s', token.id), token.stop?.error);
            }, 'fa-solid fa-bug');
        }

        if (Session.canControlProcesses()) {
            const done = (): void => {
                this._reload().then();
            };

            menu.addDivider();

            if (token.wait !== null) {
                menu.addMenuItem(I18n.t('Resume'), (): void => {
                    ResumeDialog.open(this._processId, token.id, token.wait?.event ?? '', done);
                }, 'fa-solid fa-forward');
            }

            if (token.status === TokenStatus.stopped) {
                menu.addMenuItem(I18n.t('Retry'), (): void => {
                    this._run(async(): Promise<string> => I18n.t('%d token(s) retried', await ProcessApi.retry(this._processId, token.id))).then();
                }, 'fa-solid fa-rotate-right');
            }

            menu.addMenuItem(I18n.t('Move to ...'), (): void => {
                MoveDialog.open(this._processId, token.id, token.entry, this._definition, done);
            }, 'fa-solid fa-arrows-up-down-left-right');

            menu.addMenuItem(I18n.t('Cancel token'), (): void => {
                Confirm.ask(I18n.t('Cancel token'), I18n.t('Cancel token %s?', token.id), I18n.t('Cancel token'), true).then(async(ok: boolean): Promise<void> => {
                    if (ok) {
                        await this._run(async(): Promise<string> => {
                            await ProcessApi.cancel(this._processId, token.id);

                            return I18n.t('Token cancelled');
                        });
                    }
                });
            }, 'fa-solid fa-ban');
        }

        return menu.getElement();
    }

    /**
     * Data tabs: global, result, meta, joins, trace.
     * @protected
     */
    protected _renderData(): void {
        const state = this._state;
        const body = this._dataCard?.getBodyElement();

        if (state === null || body === undefined) {
            return;
        }

        body.empty();

        const tabs = new NavTab2();
        tabs.appendTo(body);

        tabs.addTab(I18n.t('Global')).body.append(Html.json(state.global));
        tabs.addTab(I18n.t('Result')).body.append(state.result === null ? Html.muted(I18n.t('No result (the process has not reached an End).')) : Html.json(state.result));
        tabs.addTab(I18n.t('Meta')).body.append(Html.json(state.meta));
        tabs.addTab(I18n.t('Joins')).body.append(Html.json(state.joins));

        const trace = tabs.addTab(I18n.t('Trace (%d)', state.trace?.length ?? 0));

        if (state.trace === undefined || state.trace.length === 0) {
            trace.body.append(Html.muted(I18n.t('No trace recorded.')));
            return;
        }

        const table = new SimpleTable([I18n.t('At'), I18n.t('Token'), I18n.t('Entry'), I18n.t('Type'), I18n.t('Kind'), I18n.t('Ports'), I18n.t('Duration'), I18n.t('Message'), ''], false);
        trace.body.append(table.getResponsiveElement());

        for (const record of [...state.trace].reverse()) {
            const params = record.params;

            table.addRow([
                Format.dateTime(record.at),
                Html.code(record.token),
                this._entryName(record.entry),
                record.type,
                record.kind,
                record.ports === undefined ? null : record.ports.join(', '),
                Format.ms(record.ms),
                record.message ?? null,
                params === undefined ? null : Html.link(I18n.t('params'), (): void => {
                    JsonViewDialog.show(I18n.t('Params at %s', Format.dateTime(record.at)), params);
                })
            ]);
        }
    }

    /**
     * Children (parentId filter).
     * @protected
     */
    protected async _renderChildren(): Promise<void> {
        const body = this._childCard?.getBodyElement();

        if (body === undefined) {
            return;
        }

        const table = new SimpleTable([I18n.t('Process'), I18n.t('Workflow'), I18n.t('Status'), I18n.t('Tokens'), I18n.t('Updated')]);

        body.empty().append(table.getResponsiveElement());

        let list: ProcessListItem[];
        let total: number;

        try {
            const response = await ProcessApi.list({parentId: this._processId, limit: 100});
            list = response.list;
            total = response.total;
        } catch (e) {
            table.setEmpty(I18n.t('Children could not be loaded: %s', e instanceof Error ? e.message : String(e)));
            return;
        }

        if (list.length === 0) {
            table.setEmpty(I18n.t('No child processes.'));
            return;
        }

        for (const child of list) {
            table.addRow([
                Html.link(child.id, (): void => {
                    Nav.load(new ProcessDetail(child.id)).then();
                }).addClass('font-monospace'),
                `${child.name} v${child.version}`,
                new Badge2({text: StatusStyle.processLabel(child.status), type: StatusStyle.process(child.status)}).getElement(),
                child.tokens,
                Format.dateTime(child.updated)
            ]);
        }

        if (total > list.length) {
            body.append(jQuery('<div class="p-2"/>').append(Html.link(I18n.t('all %d children ...', total), (): void => {
                Nav.load(new Processes({parentId: this._processId})).then();
            })));
        }
    }

    /**
     * Adopt dialog (versions of the workflow).
     * @protected
     */
    protected async _openAdopt(): Promise<void> {
        const state = this._state;

        if (state === null) {
            return;
        }

        try {
            const response = await WorkflowApi.get(state.workflow);

            AdoptDialog.open(this._processId, state.version, response.versions, (): void => {
                this._reload().then();
            });
        } catch (e) {
            Toast.error(e);
        }
    }

    /**
     * Run an action, toast, reload.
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