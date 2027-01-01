import {ButtonClass2, ButtonDefault2, ButtonMenu2, ButtonMenuPosition2, Card2, CardBodyType2, Select2, type SelectOption2} from 'bambooo';
import type {CompileIssueData, EdgeDefinition, WorkflowDefinition} from '@stefanwerfling/flowtree/schemas';
import {type FollowUp, type LatestRun, type NodeEvent, Right, type WorkflowVersion} from 'flowtree-node-schemas';
import {
    type WorkflowChange,
    type WorkflowClickEvent,
    WorkflowEditor as GraphEditor,
    type WorkflowEditorEvents,
    type WorkflowMenuEvent,
    type WorkflowNodeData,
    type WorkflowNodeInput,
    type WorkflowNodeType
} from 'jsngraph/workflow';
import {Workflow as WorkflowApi} from '../Api/Workflow';
import {Confirm} from '../Dialogs/Confirm';
import {JsonViewDialog} from '../Dialogs/JsonViewDialog';
import {Nav} from '../Nav';
import {Session} from '../Session';
import {Format} from '../Utils/Format';
import {Html} from '../Utils/Html';
import {Toast} from '../Utils/Toast';
import {EntryDialog, type EntryDialogContext} from '../Workflow/EntryDialog';
import type {EntryRelatedLink} from '../Workflow/EntryForm';
import {CanvasMenu, type CanvasMenuItem} from '../Workflow/CanvasMenu';
import {CanvasSearch} from '../Workflow/CanvasSearch';
import {EntryInspector} from '../Workflow/EntryInspector';
import type {EntryNodeData, EntryNodeMeta} from '../Workflow/EntryNodeMeta';
import {EntryTypeCatalog} from '../Workflow/EntryTypeCatalog';
import {FollowUpSuggester} from '../Workflow/FollowUpSuggester';
import {GraphLoader} from '../Workflow/GraphLoader';
import {GraphMapper, type MappedDefinition} from '../Workflow/GraphMapper';
import {IssuePanel} from '../Workflow/IssuePanel';
import {LatestRunView} from '../Workflow/LatestRunView';
import {NodePickerDialog} from '../Workflow/NodePickerDialog';
import {Palette} from '../Workflow/Palette';
import {StartProcessDialog} from '../Workflow/StartProcessDialog';
import {WorkflowPermissionDialog} from '../Workflow/WorkflowPermissionDialog';
import {WorkflowFile} from '../Workflow/WorkflowFile';
import {WorkflowSettingsDialog} from '../Workflow/WorkflowSettingsDialog';
import {EventStream} from '../Ws/EventStream';
import {BasePage} from './BasePage';
import {ProcessDetail} from './ProcessDetail';
import {Processes} from './Processes';
import {Workflows} from './Workflows';
import {I18n} from '../I18n/I18n';

/**
 * Workflow editor (jsNGraph): palette of the entry types, parameter dialogs, validate / save (each save is a
 * new version), versions (older ones read-only), start a process.
 */
export class WorkflowEditor extends BasePage {

    /**
     * Refreshes of a test run started in the editor (ms after the start).
     */
    public static readonly RUN_REFRESH: readonly number[] = [1000, 3000, 8000];

    /**
     * localStorage key of the minimap switch.
     */
    public static readonly MINIMAP_KEY = 'flowtree.editor.minimap';

    /**
     * Minimap shown (switch of the toolbar, kept per browser).
     * @protected
     */
    protected _minimap: boolean = WorkflowEditor._minimapStored();

    /**
     * Search field above the canvas.
     * @protected
     */
    protected _search: CanvasSearch | null = null;

    /**
     * Name (the Workflows menu entry stays active).
     * @protected
     */
    protected override _name: string = Workflows.NAME;

    /**
     * Entry types.
     * @protected
     */
    protected _catalog: EntryTypeCatalog | null = null;

    /**
     * Graph editor.
     * @protected
     */
    protected _editor: GraphEditor | null = null;

    /**
     * Definition head (id, name, settings, meta; entries/edges come from the editor).
     * @protected
     */
    protected _definition: WorkflowDefinition;

    /**
     * Edges to other workflows (not drawn).
     * @protected
     */
    protected _external: EdgeDefinition[] = [];

    /**
     * Stored versions.
     * @protected
     */
    protected _versions: WorkflowVersion[] = [];

    /**
     * Latest stored version (0: never saved).
     * @protected
     */
    protected _latest: number = 0;

    /**
     * Version shown.
     * @protected
     */
    protected _shown: number = 0;

    /**
     * Read only (no write right or an older version).
     * @protected
     */
    protected _readOnly: boolean = true;

    /**
     * Unsaved changes.
     * @protected
     */
    protected _dirty: boolean = false;

    /**
     * Loading (editor changes are ignored).
     * @protected
     */
    protected _loading: boolean = false;

    /**
     * Status (issue highlight or a run) shown in the editor.
     * @protected
     */
    protected _statusShown: boolean = false;

    /**
     * Run shown on the canvas (process id, undefined: the latest), null: none.
     * @protected
     */
    protected _run: {process?: string;} | null = null;

    /**
     * Line of the run shown.
     * @protected
     */
    protected _runBar: JQuery | null = null;

    /**
     * Button showing / hiding the run.
     * @protected
     */
    protected _runButton: ButtonDefault2 | null = null;

    /**
     * Process of the run shown last.
     * @protected
     */
    protected _runProcess: string | null = null;

    /**
     * Last mapped definition (edges[i] -> connection).
     * @protected
     */
    protected _lastMapped: MappedDefinition | null = null;

    /**
     * Ui elements.
     * @protected
     */
    protected _card: Card2 | null = null;

    /**
     * Version select.
     * @protected
     */
    protected _versionSelect: Select2 | null = null;

    /**
     * Info line (version / read-only / dirty).
     * @protected
     */
    protected _info: JQuery | null = null;

    /**
     * Palette column.
     * @protected
     */
    protected _paletteCol: JQuery | null = null;

    /**
     * Editor column.
     * @protected
     */
    protected _editorCol: JQuery | null = null;

    /**
     * Inspector column.
     * @protected
     */
    protected _inspectorCol: JQuery | null = null;

    /**
     * Entry inspector (panel beside the graph).
     * @protected
     */
    protected _inspector: EntryInspector | null = null;

    /**
     * Follow-up statistics (null: not loaded yet).
     * @protected
     */
    protected _followUps: Promise<FollowUp[]> | null = null;

    /**
     * Editor container.
     * @protected
     */
    protected _container: JQuery | null = null;

    /**
     * Issues.
     * @protected
     */
    protected _issues: IssuePanel | null = null;

    /**
     * Buttons that need write access.
     * @protected
     */
    protected _writeButtons: ButtonDefault2[] = [];

    /**
     * "Tidy up" in the menu More (hidden while read only).
     * @protected
     */
    protected _tidyItem: JQuery | null = null;

    /**
     * Start button.
     * @protected
     */
    protected _startButton: ButtonDefault2 | null = null;

    /**
     * Edit-as-new-version button.
     * @protected
     */
    protected _editOldButton: ButtonDefault2 | null = null;

    /**
     * Constructor.
     * @param {string} _workflowId
     * @param {number} [_version] latest without
     * @param {WorkflowDefinition} [created] a new, not yet stored workflow
     */
    public constructor(protected _workflowId: string, protected _version?: number, created?: WorkflowDefinition) {
        super();
        this._definition = created ?? {format: 2, id: _workflowId, version: 1, name: _workflowId, entries: [], edges: []};
        this._isNew = created !== undefined;
    }

    /**
     * Never stored.
     * @protected
     */
    protected _isNew: boolean;

    /**
     * Load the page.
     */
    public override async loadContent(): Promise<void> {
        this._setTitle(I18n.t('Workflow %s', this._workflowId));

        try {
            this._catalog = await EntryTypeCatalog.load();
        } catch (e) {
            Toast.error(e);
            return;
        }

        EntryDialog.resetCredentials();
        this._buildLayout();
        this._createEditor();

        if (this._isNew) {
            await this._show(this._definition, 0);
            this._dirty = true;
            this._updateInfo();
        } else {
            await this._loadVersion(this._version);
        }

        this._subscribe();

        const beforeUnload = (event: BeforeUnloadEvent): void => {
            if (this._dirty && !this._readOnly) {
                event.preventDefault();
            }
        };

        window.addEventListener('beforeunload', beforeUnload);

        this._onUnload((): void => {
            window.removeEventListener('beforeunload', beforeUnload);
            this._editor?.destroy();
            this._editor = null;
        });
    }

    // layout ---------------------------------------------------------------------------------------------------------

    /**
     * Card, toolbar, palette, editor container, issues.
     * @protected
     */
    protected _buildLayout(): void {
        const col = this._addColumn();
        this._card = new Card2({title: Html.text(this._definition.name), bodyType: CardBodyType2.none});
        this._card.appendTo(col);

        const tools = this._card.getToolsElement().addClass('ft-toolbar');
        const button = (title: string, icon: string, click: () => void, btnClass: ButtonClass2 = ButtonClass2.default): ButtonDefault2 => {
            const btn = new ButtonDefault2({title: title, icon: icon, btnClass: btnClass});
            btn.setOnClickFn(click);
            btn.appendTo(tools);

            return btn;
        };

        this._versionSelect = new Select2({class: 'form-select-sm ft-version-select'});
        this._versionSelect.appendTo(tools);
        this._versionSelect.setChangeFn((value: string): void => {
            this._onVersionSelect(value).then();
        });

        this._editOldButton = button(I18n.t('Edit as new version'), 'fa-pen-to-square', (): void => {
            this._editOldVersion();
        }, ButtonClass2.warning);

        button(I18n.t('Settings'), 'fa-gear', (): void => {
            this._openSettings();
        });

        button(I18n.t('Permissions'), 'fa-user-lock', (): void => {
            if (this._isNew) {
                Toast.warning(I18n.t('Save the workflow first: permissions belong to a stored workflow.'));
                return;
            }

            WorkflowPermissionDialog.open(this._definition.id, this._definition.name).catch((e: unknown): void => {
                Toast.error(e);
            });
        });

        this._writeButtons.push(button(I18n.t('Validate'), 'fa-list-check', (): void => {
            this._save(true).then();
        }, ButtonClass2.info));

        this._writeButtons.push(button(I18n.t('Save'), 'fa-floppy-disk', (): void => {
            this._save(false).then();
        }, ButtonClass2.primary));

        if (Session.canControlProcesses()) {
            this._startButton = button(I18n.t('Start process'), 'fa-play', (): void => {
                this._startProcess();
            }, ButtonClass2.success);
        }

        if (Session.hasRight(Right.process_read)) {
            this._runButton = button(I18n.t('Latest run'), 'fa-clock-rotate-left', (): void => {
                if (this._run === null) {
                    this._showRun().then();
                } else {
                    this._hideRun();
                }
            });

            button(I18n.t('Processes'), 'fa-gears', (): void => {
                Nav.load(new Processes({workflow: this._definition.id})).then();
            });
        }

        // rarely used view and developer tools: in a menu, not in the row
        const more = new ButtonMenu2({title: I18n.t('More'), icon: 'fa-solid fa-ellipsis', shape: 'btn-sm', position: ButtonMenuPosition2.none, positionRight: true});

        more.addMenuItem(I18n.t('Fit'), (): void => {
            this._editor?.fit();
        }, 'fa-solid fa-expand');
        more.addMenuItem(I18n.t('Tidy up'), (): void => {
            this._editor?.tidyUp();
        }, 'fa-solid fa-wand-magic-sparkles');
        this._tidyItem = more.getElement().find('.dropdown-item').last();
        more.addMenuItem(I18n.t('Minimap on / off'), (): void => {
            this._minimap = !this._minimap;
            WorkflowEditor._setMinimapStored(this._minimap);
            this._editor?.setMinimap(this._minimap);
        }, 'fa-solid fa-map');
        more.addDivider();
        more.addMenuItem(I18n.t('Download as file'), (): void => {
            WorkflowFile.download(this._mapDefinition().definition);
        }, 'fa-solid fa-download');
        more.addMenuItem(I18n.t('Show JSON (developers)'), (): void => {
            JsonViewDialog.show(I18n.t('Definition %s', this._definition.id), this._mapDefinition().definition);
        }, 'fa-solid fa-code');
        more.appendTo(tools);

        const body = this._card.getBodyElement();
        this._info = jQuery('<div class="ft-editor-info small mb-2"/>').appendTo(body);
        this._runBar = jQuery('<div/>').appendTo(body);

        const search = new CanvasSearch((): GraphEditor | null => this._editor);

        this._search = search;
        const onKey = (event: KeyboardEvent): void => {
            const target = event.target as HTMLElement | null;
            const typing = target !== null && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f' && !typing && jQuery('.modal.show').length === 0) {
                event.preventDefault();
                search.focus();
            }
        };

        jQuery('<div class="d-flex mb-2 ft-editor-bar"/>').append(search.getElement()).appendTo(body);
        window.addEventListener('keydown', onKey);
        this._onUnload((): void => {
            window.removeEventListener('keydown', onKey);
            CanvasMenu.close();
        });

        const row = jQuery('<div class="row g-2"/>').appendTo(body);
        this._paletteCol = jQuery('<div class="col-lg-2 col-md-3"/>').appendTo(row);
        const editorCol = jQuery('<div/>').appendTo(row);
        this._editorCol = editorCol;
        this._container = jQuery('<div class="ft-editor"/>').appendTo(editorCol);
        this._inspector = new EntryInspector((): void => {
            this._layout();
        });
        this._inspectorCol = jQuery('<div class="ft-inspector-col"/>').append(this._inspector.getElement()).appendTo(row);

        this._issues = new IssuePanel((path: string): void => {
            this._focusPath(path);
        });

        editorCol.append(this._issues.getElement());

        if (this._catalog !== null) {
            const palette = new Palette(this._catalog, (type: string, event: PointerEvent): void => {
                if (!this._readOnly) {
                    this._editor?.beginDrag(this._nodeInput(type), event);
                }
            }, (type: string): void => {
                this._addAtCenter(type);
            });

            this._paletteCol.append(palette.getElement());
        }

        this._layout();
    }

    /**
     * Column widths: palette (when editable), editor, inspector (when open).
     * @protected
     */
    protected _layout(): void {
        const inspecting = (this._inspector?.currentId() ?? null) !== null;
        const cols = 'col-12 col-xxl-2 col-xxl-5 col-lg-2 col-lg-6 col-lg-10 col-md-3 col-md-9 d-none d-xxl-block';
        const palette = !this._readOnly;

        let paletteCols = 'd-none';

        if (palette) {
            paletteCols = inspecting ? 'd-none d-xxl-block col-xxl-2' : 'col-lg-2 col-md-3';
        }

        this._paletteCol?.removeClass(cols).addClass(paletteCols);

        let editor = 'col-12';

        if (inspecting) {
            editor = palette ? 'col-12 col-lg-6 col-xxl-5' : 'col-12 col-lg-6';
        } else if (palette) {
            editor = 'col-lg-10 col-md-9';
        }

        this._editorCol?.removeClass(cols).addClass(editor);
        this._inspectorCol?.removeClass(cols).addClass(inspecting ? `col-12 col-lg-6${palette ? ' col-xxl-5' : ''}` : 'd-none');
    }

    /**
     * Create the jsNGraph editor and wire its events.
     * @protected
     */
    protected _createEditor(): void {
        if (this._container === null || this._catalog === null) {
            return;
        }

        const editor = new GraphEditor(this._container[0], {
            types: this._catalog.nodeTypes(),
            readOnly: true,
            grid: 20,
            theme: jQuery('html').attr('data-bs-theme') === 'dark' ? 'dark' : 'light',
            fitOnLoad: true,
            minimap: this._minimap,
            editConnectionLabels: false,
            reconnectOnDelete: false
        });

        this._editor = editor;

        editor.on('change', (change: WorkflowChange): void => {
            this._onChange(change);
        });

        editor.on('nodeDblClick', (event: WorkflowClickEvent): void => {
            this._openEntry(event.id).then();
        });

        editor.on('nodeContextMenu', (event: WorkflowMenuEvent): void => {
            CanvasMenu.show(event.originalEvent, this._nodeMenu(event.id));
        });

        editor.on('connectionContextMenu', (event: WorkflowMenuEvent): void => {
            CanvasMenu.show(event.originalEvent, this._readOnly ? [] : [
                {label: I18n.t('Insert entry'), icon: 'fa-plus', run: (): void => {
                    this._insertInto(event.id);
                }},
                {label: null},
                {label: I18n.t('Delete connection'), icon: 'fa-trash', danger: true, run: (): void => {
                    editor.disconnect(event.id);
                }}
            ]);
        });

        editor.on('backgroundContextMenu', (event: WorkflowEditorEvents['backgroundContextMenu']): void => {
            CanvasMenu.show(event.originalEvent, this._backgroundMenu(event.originalEvent));
        });

        editor.on('addRequest', (request: WorkflowEditorEvents['addRequest']): void => {
            if (this._readOnly) {
                return;
            }

            const types = editor.typesFor(request.port, request.dir);
            const node = editor.getNode(request.port.node);

            this._suggest(node === undefined ? '' : node.type, request.port.port, request.dir, types).then((suggested: string[]): void => {
                NodePickerDialog.open(types, (type: string): void => {
                    editor.addNodeFrom(request.port, request.dir, this._nodeInput(type));
                }, this._catalog, suggested);
            });
        });

        editor.on('insertRequest', (request: WorkflowEditorEvents['insertRequest']): void => {
            this._insertInto(request.connection);
        });

        editor.on('connectRefused', (refused: WorkflowEditorEvents['connectRefused']): void => {
            Toast.warning(I18n.t('Connection refused: %s', refused.reason));
        });
    }

    // loading --------------------------------------------------------------------------------------------------------

    /**
     * Load a stored version (latest without).
     * @param {number} [version]
     * @protected
     */
    protected async _loadVersion(version?: number): Promise<void> {
        this._card?.showLoading();

        try {
            const response = await WorkflowApi.get(this._workflowId, version);

            this._versions = response.versions;
            this._latest = response.versions.reduce((max: number, v: WorkflowVersion): number => Math.max(max, v.version), 0);

            if (response.definition === undefined) {
                Toast.warning(version === undefined ? I18n.t('Workflow %s not found', this._workflowId) : I18n.t('Workflow %s version %d not found', this._workflowId, version));
                return;
            }

            await this._show(response.definition, response.definition.version);
        } catch (e) {
            Toast.error(e);
        } finally {
            this._card?.hideLoading();
        }
    }

    /**
     * Show a definition.
     * @param {WorkflowDefinition} definition
     * @param {number} version shown version (0: new)
     * @protected
     */
    protected async _show(definition: WorkflowDefinition, version: number): Promise<void> {
        if (this._editor === null || this._catalog === null) {
            return;
        }

        this._loading = true;
        this._inspector?.close();

        try {
            this._definition = definition;
            this._shown = version;

            const graph = await GraphLoader.load(this._editor, definition, this._catalog);

            this._external = graph.external;
            this._dirty = false;
            this._statusShown = false;
            this._hideRun(false);
            this._issues?.clear();
        } finally {
            this._loading = false;
        }

        this._setReadOnly(!Session.canWriteWorkflows() || (version !== 0 && version !== this._latest));
        this._renderVersions();
        this._updateInfo();
        this._card?.setTitle(Html.text(this._definition.name));
        this._setTitle(I18n.t('Workflow %s', this._definition.name));

        if (this._external.length > 0) {
            Toast.info(I18n.t('%d edge(s) to other workflows are not shown, they are kept on save.', this._external.length));
        }
    }

    /**
     * Read-only state of the editor and the buttons.
     * @param {boolean} readOnly
     * @protected
     */
    protected _setReadOnly(readOnly: boolean): void {
        this._readOnly = readOnly;
        this._editor?.setReadOnly(readOnly);

        this._tidyItem?.toggleClass('d-none', readOnly);

        for (const btn of this._writeButtons) {
            if (readOnly) {
                btn.hide();
            } else {
                btn.show();
            }
        }

        this._layout();

        const oldVersion = this._shown !== 0 && this._shown !== this._latest;

        if (oldVersion && readOnly && Session.canWriteWorkflows()) {
            this._editOldButton?.show();
        } else {
            this._editOldButton?.hide();
        }

        if (this._latest === 0) {
            this._startButton?.hide();
        } else {
            this._startButton?.show();
        }

        window.setTimeout((): void => {
            this._editor?.fit(false);
        }, 50);
    }

    /**
     * Version select.
     * @protected
     */
    protected _renderVersions(): void {
        const select = this._versionSelect;

        if (select === null) {
            return;
        }

        select.clearValues();

        if (this._latest === 0) {
            select.addValue({key: '0', value: I18n.t('new (not saved)')});
        }

        const options = [...this._versions].sort((a, b): number => b.version - a.version).map((v: WorkflowVersion): SelectOption2 => ({
            key: `${v.version}`,
            value: `v${v.version}${v.version === this._latest ? ` (${I18n.t('latest')})` : ''} - ${Format.dateTime(v.created)}${v.createdBy === null ? '' : ` - ${v.createdBy}`}${v.processes > 0 ? ` - ${I18n.t('%d open', v.processes)}` : ''}`
        }));

        select.setValues(options);
        select.getElement().val(`${this._shown}`);
    }

    /**
     * Info line.
     * @protected
     */
    protected _updateInfo(): void {
        if (this._info === null) {
            return;
        }

        this._info.empty();
        this._info.append(Html.muted(`${I18n.t('Id')}: `), Html.code(this._definition.id), ' ');

        if (this._shown === 0) {
            this._info.append(jQuery('<span class="badge text-bg-info"/>').text(I18n.t('new workflow, not saved')));
        } else {
            this._info.append(jQuery('<span class="badge text-bg-secondary"/>').text(I18n.t('version %d', this._shown)));
        }

        if (this._shown !== 0 && this._shown !== this._latest) {
            this._info.append(' ', jQuery('<span class="badge text-bg-warning"/>').text(I18n.t('older version (latest: %d) - read only', this._latest)));
        } else if (this._readOnly) {
            this._info.append(' ', jQuery('<span class="badge text-bg-light"/>').text(I18n.t('read only')));
        }

        if (this._dirty) {
            this._info.append(' ', jQuery('<span class="badge text-bg-danger"/>').text(I18n.t('unsaved changes')));
        }

        if (!this._readOnly) {
            this._info.append(' ', Html.muted(I18n.t('Drag entry types from the palette, connect ports, double click an entry for its parameters. Del deletes, Ctrl+Z undoes.')));
        }
    }

    /**
     * Another version picked.
     * @param {string} value
     * @protected
     */
    protected async _onVersionSelect(value: string): Promise<void> {
        const version = Number(value);

        if (Number.isNaN(version) || version === this._shown || version === 0) {
            return;
        }

        if (this._dirty && !this._readOnly && !await Confirm.ask(I18n.t('Unsaved changes'), I18n.t('Discard the unsaved changes?'), I18n.t('Discard'), true)) {
            this._versionSelect?.getElement().val(`${this._shown}`);
            return;
        }

        await this._loadVersion(version);
    }

    /**
     * Make an older version editable (saving stores it as the next version).
     * @protected
     */
    protected _editOldVersion(): void {
        this._setReadOnly(false);
        this._dirty = true;
        this._updateInfo();
        Toast.info(I18n.t('Editing version %d: saving creates version %d', this._shown, this._latest + 1));
    }

    /**
     * Live events: a new version of this workflow.
     * @protected
     */
    protected _subscribe(): void {
        if (!Session.hasRight(Right.process_read)) {
            return;
        }

        const stream = new EventStream((event: NodeEvent): void => {
            if (event.type === 'workflow' && event.id === this._definition.id && event.version > this._latest) {
                this._latest = event.version;
                Toast.info(I18n.t('Version %d of this workflow was saved', event.version));

                WorkflowApi.get(this._definition.id, event.version).then((response): void => {
                    this._versions = response.versions;
                    this._renderVersions();
                    this._setReadOnly(!Session.canWriteWorkflows() || (this._shown !== this._latest && !this._dirty));
                    this._updateInfo();
                }).catch((e: unknown): void => {
                    console.error(e);
                });
            }
        }, {workflow: this._definition.id});

        stream.open();

        this._onUnload((): void => {
            stream.close();
        });
    }

    // editor events --------------------------------------------------------------------------------------------------

    /**
     * Editor change.
     * @param {WorkflowChange} change
     * @protected
     */
    protected _onChange(change: WorkflowChange): void {
        if (this._loading || change.kind === 'load' || this._editor === null) {
            return;
        }

        if (change.kind === 'disable') {
            if (change.nodes.some((id: string): boolean => this._editor?.getNode(id)?.disabled === true)) {
                this._editor.setDisabled(change.nodes, false);
                Toast.warning(I18n.t('Disabling entries is not part of the workflow format.'));
            }

            return;
        }

        const inspected = this._inspector?.currentId() ?? null;

        if (inspected !== null && this._editor.getNode(inspected) === undefined) {
            this._inspector?.close();
        }

        if (change.kind === 'addNode' || change.kind === 'insertNode' || change.kind === 'paste') {
            for (const id of change.nodes) {
                this._prepareNode(id);
            }
        }

        if (this._statusShown) {
            this._editor.clearStatus();
            this._statusShown = false;
            this._hideRun(false);
        }

        if (!this._dirty) {
            this._dirty = true;
            this._updateInfo();
        }
    }

    /**
     * New node: entry data (when missing) and an own node type (a pasted copy must not share the per entry type
     * of its original).
     * @param {string} id
     * @protected
     */
    protected _prepareNode(id: string): void {
        const editor = this._editor;
        const node = editor?.getNode(id);

        if (editor === null || node === undefined || this._catalog === null) {
            return;
        }

        const sep = node.type.indexOf(EntryTypeCatalog.SEP);
        const baseType = sep === -1 ? node.type : node.type.substring(0, sep);
        const patch: Partial<WorkflowNodeData> = {};

        if (GraphMapper.entryOf(node) === null) {
            patch.meta = {entry: this._defaultEntry(baseType)} satisfies EntryNodeMeta;
            patch.sublabel = baseType;
        }

        if (sep !== -1 && node.type !== EntryTypeCatalog.nodeTypeName(baseType, id, true)) {
            const type = editor.getType(node.type);

            if (type !== undefined) {
                const own = EntryTypeCatalog.nodeTypeName(baseType, id, true);
                editor.registerType({...type, type: own});
                patch.type = own;
            }
        }

        if (Object.keys(patch).length > 0) {
            editor.updateNode(id, patch, {commit: false});
        }
    }

    /**
     * Suggested types for a free port (statistics of the stored workflows, loaded once per page).
     * @param {string} nodeType node type at the port (may carry an entry id)
     * @param {string} port
     * @param {'in'|'out'} dir
     * @param {WorkflowNodeType[]} types fitting node types
     * @returns {Promise<string[]>}
     * @protected
     */
    protected async _suggest(nodeType: string, port: string, dir: 'in' | 'out', types: WorkflowNodeType[]): Promise<string[]> {
        if (this._followUps === null) {
            this._followUps = WorkflowApi.followUps().catch((e: unknown): FollowUp[] => {
                console.error(e);

                return [];
            });
        }

        const sep = nodeType.indexOf(EntryTypeCatalog.SEP);
        const base = sep === -1 ? nodeType : nodeType.substring(0, sep);

        return new FollowUpSuggester(await this._followUps).suggest(base, port, dir, types.map((t: WorkflowNodeType): string => t.type));
    }

    /**
     * Default entry data of a type.
     * @param {string} type
     * @returns {EntryNodeData}
     * @protected
     */
    protected _defaultEntry(type: string): EntryNodeData {
        return {
            type: type,
            typeVersion: this._catalog?.get(type)?.version ?? 1,
            config: {}
        };
    }

    /**
     * Node input for the palette / pickers (unique id from the type name).
     * @param {string} type
     * @returns {WorkflowNodeInput}
     * @protected
     */
    protected _nodeInput(type: string): WorkflowNodeInput {
        const base = type.replace(/[^A-Za-z0-9]/gu, '').toLowerCase() || 'entry';
        let index = 1;
        let id = `${base}${index}`;

        while (this._editor?.getNode(id) !== undefined) {
            index++;
            id = `${base}${index}`;
        }

        return {
            id: id,
            type: type,
            sublabel: type,
            meta: {entry: this._defaultEntry(type)} satisfies EntryNodeMeta
        };
    }

    /**
     * Add an entry in the middle of the view.
     * @param {string} type
     * @protected
     */
    protected _addAtCenter(type: string): void {
        if (this._readOnly || this._editor === null || this._container === null) {
            return;
        }

        const rect = this._container[0].getBoundingClientRect();
        this._editor.dropAt(this._nodeInput(type), rect.left + (rect.width / 2), rect.top + (rect.height / 2));
    }

    /**
     * Show an entry in the inspector; on apply the ports are asked for the new config and the node is updated.
     * @param {string} id
     * @protected
     */
    protected async _openEntry(id: string): Promise<void> {
        const editor = this._editor;
        const catalog = this._catalog;
        const node = editor?.getNode(id);

        if (editor === null || catalog === null || node === undefined) {
            return;
        }

        const data = GraphMapper.entryOf(node) ?? this._defaultEntry(node.type.split(EntryTypeCatalog.SEP)[0]);
        const context: EntryDialogContext = {
            workflowId: this._workflowId,
            params: WorkflowApi.params(this._mapDefinition().definition, id),
            // values of the latest run with run data (process data: process_read only)
            sample: Session.hasRight(Right.process_read) ? WorkflowApi.sample(this._workflowId, id).catch((): null => null) : Promise.resolve(null),
            openProcess: (processId: string): void => {
                Nav.load(new ProcessDetail(processId)).then();
            },
            entryName: (entryId: string): string => {
                const other = editor.getNode(entryId);

                return other === undefined ? entryId : other.label ?? GraphMapper.entryOf(other)?.type ?? entryId;
            },
            related: this._related(id, data)
        };

        await this._inspector?.show(id, node.label ?? '', data, catalog.get(data.type), this._readOnly, async(label: string, newData: EntryNodeData): Promise<boolean> => {
            const ports = await catalog.portsFor(newData);
            const own = !EntryTypeCatalog.samePorts(ports, catalog.defaultPorts(newData.type));
            const typeName = EntryTypeCatalog.nodeTypeName(newData.type, id, own);

            if (own) {
                editor.registerType(catalog.nodeType(typeName, newData.type, ports));
            }

            const removed = this._dropDeadConnections(id, ports.inputs.map((p): string => p.name), ports.outputs.map((p): string => p.name));
            const meta: EntryNodeMeta = {entry: newData};

            editor.updateNode(id, {
                label: label === '' ? undefined : label,
                note: newData.ui?.note,
                sublabel: GraphMapper.sublabel(newData.type, newData.config),
                type: typeName,
                meta: meta
            });

            if (removed > 0) {
                Toast.warning(I18n.t('%d connection(s) removed: their port does not exist with this config.', removed));
            }

            if (ports.errors.length > 0) {
                Toast.warning(`${I18n.t('Config')}: ${ports.errors.join('; ')}`);
            }

            return true;
        }, context);
    }

    /**
     * Minimap shown (per browser; default on).
     * @returns {boolean}
     * @protected
     */
    protected static _minimapStored(): boolean {
        try {
            return localStorage.getItem(WorkflowEditor.MINIMAP_KEY) !== 'off';
        } catch {
            return true;
        }
    }

    /**
     * Store the minimap switch.
     * @param {boolean} on
     * @protected
     */
    protected static _setMinimapStored(on: boolean): void {
        try {
            localStorage.setItem(WorkflowEditor.MINIMAP_KEY, on ? 'on' : 'off');
        } catch {
            // private mode: the switch works for this page only
        }
    }

    /**
     * Pick an entry type (with suggestions after the source port) and insert it into a connection.
     * @param {string} connectionId
     * @protected
     */
    protected _insertInto(connectionId: string): void {
        const editor = this._editor;
        const catalog = this._catalog;

        if (this._readOnly || editor === null || catalog === null) {
            return;
        }

        const types = catalog.nodeTypes().filter((t: WorkflowNodeType): boolean => (t.inputs ?? []).length > 0 && (t.outputs ?? []).length > 0);
        const connection = editor.getDocument().connections.find((c): boolean => c.id === connectionId);
        const node = connection === undefined ? undefined : editor.getNode(connection.from.node);

        this._suggest(node === undefined ? '' : node.type, connection?.from.port ?? '', 'out', types).then((suggested: string[]): void => {
            NodePickerDialog.open(types, (type: string): void => {
                editor.insertNode(connectionId, this._nodeInput(type));
            }, catalog, suggested);
        });
    }

    /**
     * Context menu of an entry (the selection: a right click selects the entry when it was not selected).
     * @param {string} id
     * @returns {CanvasMenuItem[]}
     * @protected
     */
    protected _nodeMenu(id: string): CanvasMenuItem[] {
        const editor = this._editor;
        const node = editor?.getNode(id);

        if (editor === null || node === undefined) {
            return [];
        }

        const ids = editor.getSelection().nodes;
        const single = ids.length <= 1;
        const data = GraphMapper.entryOf(node);
        const disabled = ids.every((n: string): boolean => editor.getNode(n)?.disabled === true);
        const items: CanvasMenuItem[] = [];

        if (single) {
            items.push({label: this._readOnly ? I18n.t('Show entry') : I18n.t('Edit entry'), icon: 'fa-sliders', run: (): Promise<void> => this._openEntry(id)});

            for (const link of data === null ? [] : this._related(id, data)) {
                items.push({label: link.label, icon: link.icon, run: link.open});
            }

            items.push({label: I18n.t('Copy entry id'), icon: 'fa-copy', run: async(): Promise<void> => {
                await navigator.clipboard.writeText(id);
                Toast.success(I18n.t('Copied: %s', id));
            }});
        }

        if (!this._readOnly) {
            items.push(
                {label: null},
                {label: single ? I18n.t('Duplicate') : I18n.t('Duplicate %d entries', ids.length), icon: 'fa-clone', run: (): void => {
                    editor.duplicateSelection();
                }},
                {label: disabled ? I18n.t('Enable') : I18n.t('Disable'), icon: disabled ? 'fa-toggle-on' : 'fa-toggle-off', run: (): void => {
                    editor.setDisabled(ids, !disabled);
                }},
                {label: null},
                {label: single ? I18n.t('Delete') : I18n.t('Delete %d entries', ids.length), icon: 'fa-trash', danger: true, run: (): void => {
                    editor.remove(ids);
                }}
            );
        }

        return items;
    }

    /**
     * Context menu of the empty canvas: add an entry at the click, fit, tidy up.
     * @param {MouseEvent} event
     * @returns {CanvasMenuItem[]}
     * @protected
     */
    protected _backgroundMenu(event: MouseEvent): CanvasMenuItem[] {
        const editor = this._editor;
        const items: CanvasMenuItem[] = [];

        if (editor === null) {
            return items;
        }

        if (!this._readOnly && this._catalog !== null) {
            const catalog = this._catalog;
            const x = event.clientX;
            const y = event.clientY;

            items.push({label: I18n.t('Add entry here'), icon: 'fa-plus', run: (): void => {
                NodePickerDialog.open(catalog.nodeTypes(), (type: string): void => {
                    editor.dropAt(this._nodeInput(type), x, y);
                }, catalog);
            }});
        }

        items.push({label: I18n.t('Fit'), icon: 'fa-expand', run: (): void => {
            editor.fit();
        }});

        if (!this._readOnly) {
            items.push({label: I18n.t('Tidy up'), icon: 'fa-wand-magic-sparkles', run: (): void => {
                editor.tidyUp();
            }});
        }

        items.push({label: I18n.t('Find entry'), icon: 'fa-magnifying-glass', run: (): void => {
            this._search?.focus();
        }});

        return items;
    }

    /**
     * Links of an entry to related ones: a Jump to its Anchor, an Anchor to the Jumps that target it, a SubWorkflow to
     * the child workflow. An entry link centers the entry and shows it in the inspector.
     * @param {string} id
     * @param {EntryNodeData} data
     * @returns {EntryRelatedLink[]}
     * @protected
     */
    protected _related(id: string, data: EntryNodeData): EntryRelatedLink[] {
        const editor = this._editor;

        if (editor === null) {
            return [];
        }

        const text = (value: unknown): string => typeof value === 'string' ? value.trim() : '';
        const config = (entry: EntryNodeData | null): Record<string, unknown> => entry?.config !== null && typeof entry?.config === 'object' ? entry.config as Record<string, unknown> : {};
        const own = config(data);
        const nodes = editor.getDocument().nodes;
        const show = (nodeId: string): void => {
            editor.focusNode(nodeId);
            editor.select([nodeId]);
            this._openEntry(nodeId).then();
        };
        const label = (nodeId: string): string => {
            const node = editor.getNode(nodeId);

            return node?.label ?? nodeId;
        };
        const links: EntryRelatedLink[] = [];

        if (data.type === 'Jump' && text(own.anchor) !== '') {
            const anchor = nodes.find((n: WorkflowNodeData): boolean => {
                const entry = GraphMapper.entryOf(n);

                return entry?.type === 'Anchor' && text(config(entry).name) === text(own.anchor);
            });

            if (anchor !== undefined) {
                links.push({label: I18n.t('Go to the anchor "%s"', label(anchor.id)), icon: 'fa-anchor', open: (): void => show(anchor.id)});
            }
        } else if (data.type === 'Anchor' && text(own.name) !== '') {
            for (const node of nodes) {
                const entry = GraphMapper.entryOf(node);

                if (node.id !== id && entry?.type === 'Jump' && text(config(entry).anchor) === text(own.name)) {
                    links.push({label: I18n.t('Jump from "%s"', label(node.id)), icon: 'fa-share', open: (): void => show(node.id)});
                }
            }
        } else if (data.type === 'SubWorkflow' && text(own.workflow) !== '') {
            const child = text(own.workflow);

            links.push({
                label: I18n.t('Open the workflow "%s"', child),
                icon: 'fa-diagram-project',
                open: async(): Promise<void> => {
                    if (this._dirty && !this._readOnly && !await Confirm.ask(I18n.t('Unsaved changes'), I18n.t('Discard the unsaved changes?'), I18n.t('Discard'), true)) {
                        return;
                    }

                    await Nav.load(new WorkflowEditor(child, typeof own.version === 'number' ? own.version : undefined));
                }
            });
        }

        return links;
    }

    /**
     * Remove connections of a node whose port is gone.
     * @param {string} id
     * @param {string[]} inputs
     * @param {string[]} outputs
     * @returns {number} removed connections
     * @protected
     */
    protected _dropDeadConnections(id: string, inputs: string[], outputs: string[]): number {
        const editor = this._editor;

        if (editor === null) {
            return 0;
        }

        let removed = 0;

        for (const conn of editor.getDocument().connections) {
            const deadOut = conn.from.node === id && !outputs.includes(conn.from.port);
            const deadIn = conn.to.node === id && !inputs.includes(conn.to.port);

            if ((deadOut || deadIn) && editor.disconnect(conn.id)) {
                removed++;
            }
        }

        return removed;
    }

    // actions --------------------------------------------------------------------------------------------------------

    /**
     * Definition from the editor.
     * @returns {MappedDefinition}
     * @protected
     */
    protected _mapDefinition(): MappedDefinition {
        const document = this._editor?.getDocument() ?? {nodes: [], connections: []};
        const base: WorkflowDefinition = {...this._definition, version: Math.max(1, this._latest)};

        return GraphMapper.toDefinition(document, base, this._external);
    }

    /**
     * Workflow settings dialog.
     * @protected
     */
    protected _openSettings(): void {
        WorkflowSettingsDialog.open(this._definition, this._isNew, this._readOnly, (definition: WorkflowDefinition): void => {
            this._definition = definition;
            this._workflowId = definition.id;
            this._dirty = true;
            this._card?.setTitle(Html.text(definition.name));
            this._setTitle(I18n.t('Workflow %s', definition.name));
            this._updateInfo();
        });
    }

    /**
     * Validate (validateOnly) or save as a new version.
     * @param {boolean} validateOnly
     * @protected
     */
    protected async _save(validateOnly: boolean): Promise<void> {
        if (this._readOnly) {
            return;
        }

        if (this._inspector !== null && !await this._inspector.confirmLeave()) {
            return;
        }

        const mapped = this._mapDefinition();
        this._lastMapped = mapped;
        this._card?.showLoading();

        try {
            const result = await WorkflowApi.save(mapped.definition, validateOnly);
            this._showIssues(result.ok, result.errors, result.warnings, validateOnly, result.version);

            if (result.ok && !validateOnly && result.version !== undefined) {
                Toast.success(I18n.t('Saved as version %s', result.version));
                this._isNew = false;
                this._definition = {...mapped.definition, version: result.version};
                this._latest = result.version;
                this._shown = result.version;
                this._dirty = false;

                const response = await WorkflowApi.get(this._definition.id);
                this._versions = response.versions;
                this._setReadOnly(!Session.canWriteWorkflows());
                this._renderVersions();
                this._updateInfo();
            }
        } catch (e) {
            Toast.error(e);
        } finally {
            this._card?.hideLoading();
        }
    }

    /**
     * Show compiler errors / warnings and mark the entries and connections they point to.
     * @param {boolean} ok
     * @param {CompileIssueData[]} errors
     * @param {CompileIssueData[]} warnings
     * @param {boolean} validateOnly
     * @param {number} [version]
     * @protected
     */
    protected _showIssues(ok: boolean, errors: CompileIssueData[], warnings: CompileIssueData[], validateOnly: boolean, version?: number): void {
        let headline: string;

        if (ok) {
            headline = validateOnly ? I18n.t('The workflow is valid.') : `${I18n.t('Saved as version %s', version ?? '?')}.`;
        } else {
            headline = validateOnly ? I18n.t('%d error(s).', errors.length) : I18n.t('%d error(s), not saved.', errors.length);
        }

        if (warnings.length > 0) {
            headline += ` ${I18n.t('%d warning(s).', warnings.length)}`;
        }

        this._issues?.show(headline, ok, errors, warnings);

        const editor = this._editor;

        if (editor === null) {
            return;
        }

        editor.clearStatus();
        this._statusShown = false;
        this._hideRun(false);

        const mark = (issue: CompileIssueData, error: boolean): void => {
            const target = this._pathTarget(issue.path);

            if (target === null) {
                return;
            }

            if (target.node !== undefined) {
                editor.setNodeStatus(target.node, error ? 'error' : 'waiting', {message: issue.message});
            }

            if (target.connection !== undefined) {
                editor.setConnectionStatus(target.connection, {status: 'error', label: error ? I18n.t('error') : I18n.t('warning')});
            }

            this._statusShown = true;
        };

        for (const issue of warnings) {
            mark(issue, false);
        }

        for (const issue of errors) {
            mark(issue, true);
        }
    }

    /**
     * Node / connection of a compiler path ("entries[3].config.x", "edges[2].from.port").
     * @param {string} path
     * @returns {{node?: string; connection?: string}|null}
     * @protected
     */
    protected _pathTarget(path: string): {node?: string; connection?: string;} | null {
        const mapped = this._lastMapped;

        if (mapped === null) {
            return null;
        }

        const entry = (/^entries\[(?<index>\d+)\]/u).exec(path);

        if (entry?.groups !== undefined) {
            const id = mapped.definition.entries[Number(entry.groups.index)]?.id;

            return id === undefined ? null : {node: id};
        }

        const edge = (/^edges\[(?<index>\d+)\]/u).exec(path);

        if (edge?.groups !== undefined) {
            const index = Number(edge.groups.index);
            const conn = mapped.edgeConnections[index];
            const def = mapped.definition.edges[index];

            if (def === undefined) {
                return null;
            }

            return conn === null || conn === undefined ? {node: def.from.entry} : {connection: conn, node: def.from.entry};
        }

        return null;
    }

    /**
     * Focus the entry of an issue path.
     * @param {string} path
     * @protected
     */
    protected _focusPath(path: string): void {
        const target = this._pathTarget(path);

        if (target?.node !== undefined && this._editor?.getNode(target.node) !== undefined) {
            this._editor.focusNode(target.node);
            this._editor.select([target.node]);
        }
    }

    /**
     * Start a process of this workflow.
     * @protected
     */
    protected _startProcess(): void {
        if (this._latest === 0) {
            Toast.warning(I18n.t('Save the workflow first.'));
            return;
        }

        StartProcessDialog.open(this._definition.id, this._versions, this._definition, this._catalog, (id: string): void => {
            if (!Session.hasRight(Right.process_read)) {
                Nav.load(new ProcessDetail(id)).then();
                return;
            }

            // a test run: stay in the editor and watch it (the first steps take a moment)
            this._showRun(id).then();

            for (const delay of WorkflowEditor.RUN_REFRESH) {
                window.setTimeout((): void => {
                    if (this._run?.process === id) {
                        this._showRun(id, true).then();
                    }
                }, delay);
            }
        });
    }

    /**
     * Show a run on the canvas: status per entry, tokens per connection.
     * @param {string} [process] default: the latest process with run data
     * @param {boolean} quiet no message when there is no run
     * @protected
     */
    protected async _showRun(process?: string, quiet: boolean = false): Promise<void> {
        const editor = this._editor;

        if (editor === null) {
            return;
        }

        if (this._latest === 0) {
            Toast.warning(I18n.t('Save the workflow first.'));
            return;
        }

        let run: LatestRun | null;

        try {
            run = await WorkflowApi.latestRun(this._definition.id, process);
        } catch (e) {
            Toast.error(e);
            return;
        }

        if (run === null) {
            if (!quiet) {
                Toast.info(process === undefined ?
                    I18n.t('No run with run data yet: switch on the run data in the settings and start a process.') :
                    I18n.t('The process has no run data yet.'));
            }

            if (process === undefined) {
                this._hideRun();
            }

            return;
        }

        this._issues?.clear();

        const changed = this._runProcess !== run.process;

        this._runProcess = run.process;
        LatestRunView.apply(editor, run, (id: string): string => {
            const node = editor.getNode(id);

            return node === undefined ? '' : GraphMapper.entryOf(node)?.type ?? '';
        });

        this._statusShown = true;
        this._run = process === undefined ? {} : {process: process};
        this._runButton?.getElement().addClass('active').attr('aria-pressed', 'true');

        // a new run: the entry open in the inspector shows its values (unless its form has changes)
        const inspected = this._inspector?.currentId() ?? null;

        if (changed && inspected !== null && this._inspector?.isDirty() === false) {
            this._openEntry(inspected).then();
        }
        this._runBar?.empty().append(LatestRunView.bar(run, this._shown, {
            refresh: (): void => {
                this._showRun(this._run?.process).then();
            },
            open: (id: string): void => {
                Nav.load(new ProcessDetail(id)).then();
            },
            close: (): void => {
                this._hideRun();
            }
        }));
    }

    /**
     * Hide the run.
     * @param {boolean} clear clear the status of the canvas too
     * @protected
     */
    protected _hideRun(clear: boolean = true): void {
        if (this._run === null) {
            return;
        }

        this._run = null;
        this._runBar?.empty();
        this._runButton?.getElement().removeClass('active').attr('aria-pressed', 'false');

        if (clear) {
            this._editor?.clearStatus();
            this._statusShown = false;
        }
    }

}