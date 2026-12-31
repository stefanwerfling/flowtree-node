import {ButtonClass2, ButtonDefault2, Card2, CardBodyType2, Select2, type SelectOption2} from 'bambooo';
import type {CompileIssueData, EdgeDefinition, WorkflowDefinition} from '@stefanwerfling/flowtree/schemas';
import {type NodeEvent, Right, type WorkflowVersion} from 'flowtree-node-schemas';
import {
    type WorkflowChange,
    type WorkflowClickEvent,
    WorkflowEditor as GraphEditor,
    type WorkflowEditorEvents,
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
import {EntryDialog} from '../Workflow/EntryDialog';
import type {EntryNodeData, EntryNodeMeta} from '../Workflow/EntryNodeMeta';
import {EntryTypeCatalog} from '../Workflow/EntryTypeCatalog';
import {GraphLoader} from '../Workflow/GraphLoader';
import {GraphMapper, type MappedDefinition} from '../Workflow/GraphMapper';
import {IssuePanel} from '../Workflow/IssuePanel';
import {NodePickerDialog} from '../Workflow/NodePickerDialog';
import {Palette} from '../Workflow/Palette';
import {StartProcessDialog} from '../Workflow/StartProcessDialog';
import {WorkflowPermissionDialog} from '../Workflow/WorkflowPermissionDialog';
import {WorkflowSettingsDialog} from '../Workflow/WorkflowSettingsDialog';
import {EventStream} from '../Ws/EventStream';
import {BasePage} from './BasePage';
import {ProcessDetail} from './ProcessDetail';
import {Processes} from './Processes';
import {Workflows} from './Workflows';

/**
 * Workflow editor (jsNGraph): palette of the entry types, parameter dialogs, validate / save (each save is a
 * new version), versions (older ones read-only), start a process.
 */
export class WorkflowEditor extends BasePage {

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
     * Status (issue highlight) shown in the editor.
     * @protected
     */
    protected _statusShown: boolean = false;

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
        this._setTitle(`Workflow ${this._workflowId}`);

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

        this._editOldButton = button('Edit as new version', 'fa-pen-to-square', (): void => {
            this._editOldVersion();
        }, ButtonClass2.warning);

        button('Settings', 'fa-gear', (): void => {
            this._openSettings();
        });

        button('Permissions', 'fa-user-lock', (): void => {
            if (this._isNew) {
                Toast.warning('Save the workflow first: permissions belong to a stored workflow.');
                return;
            }

            WorkflowPermissionDialog.open(this._definition.id, this._definition.name).catch((e: unknown): void => {
                Toast.error(e);
            });
        });

        this._writeButtons.push(button('Tidy up', 'fa-wand-magic-sparkles', (): void => {
            this._editor?.tidyUp();
        }));

        button('Fit', 'fa-expand', (): void => {
            this._editor?.fit();
        });

        button('JSON', 'fa-code', (): void => {
            JsonViewDialog.show(`Definition ${this._definition.id}`, this._mapDefinition().definition);
        });

        this._writeButtons.push(button('Validate', 'fa-list-check', (): void => {
            this._save(true).then();
        }, ButtonClass2.info));

        this._writeButtons.push(button('Save', 'fa-floppy-disk', (): void => {
            this._save(false).then();
        }, ButtonClass2.primary));

        if (Session.canControlProcesses()) {
            this._startButton = button('Start process', 'fa-play', (): void => {
                this._startProcess();
            }, ButtonClass2.success);
        }

        if (Session.hasRight(Right.process_read)) {
            button('Processes', 'fa-gears', (): void => {
                Nav.load(new Processes({workflow: this._definition.id})).then();
            });
        }

        const body = this._card.getBodyElement();
        this._info = jQuery('<div class="ft-editor-info small mb-2"/>').appendTo(body);

        const row = jQuery('<div class="row g-2"/>').appendTo(body);
        this._paletteCol = jQuery('<div class="col-lg-2 col-md-3"/>').appendTo(row);
        const editorCol = jQuery('<div/>').appendTo(row);
        this._container = jQuery('<div class="ft-editor"/>').appendTo(editorCol);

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

        editorCol.addClass('col-lg-10 col-md-9');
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
            minimap: true,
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

        editor.on('addRequest', (request: WorkflowEditorEvents['addRequest']): void => {
            if (this._readOnly) {
                return;
            }

            NodePickerDialog.open(editor.typesFor(request.port, request.dir), (type: string): void => {
                editor.addNodeFrom(request.port, request.dir, this._nodeInput(type));
            });
        });

        editor.on('insertRequest', (request: WorkflowEditorEvents['insertRequest']): void => {
            if (this._readOnly || this._catalog === null) {
                return;
            }

            const types = this._catalog.nodeTypes().filter((t: WorkflowNodeType): boolean => (t.inputs ?? []).length > 0 && (t.outputs ?? []).length > 0);

            NodePickerDialog.open(types, (type: string): void => {
                editor.insertNode(request.connection, this._nodeInput(type));
            });
        });

        editor.on('connectRefused', (refused: WorkflowEditorEvents['connectRefused']): void => {
            Toast.warning(`Connection refused: ${refused.reason}`);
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
                Toast.warning(`Workflow ${this._workflowId}${version === undefined ? '' : ` version ${version}`} not found`);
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

        try {
            this._definition = definition;
            this._shown = version;

            const graph = await GraphLoader.load(this._editor, definition, this._catalog);

            this._external = graph.external;
            this._dirty = false;
            this._statusShown = false;
            this._issues?.clear();
        } finally {
            this._loading = false;
        }

        this._setReadOnly(!Session.canWriteWorkflows() || (version !== 0 && version !== this._latest));
        this._renderVersions();
        this._updateInfo();
        this._card?.setTitle(Html.text(this._definition.name));
        this._setTitle(`Workflow ${this._definition.name}`);

        if (this._external.length > 0) {
            Toast.info(`${this._external.length} edge(s) to other workflows are not shown, they are kept on save.`);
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

        for (const btn of this._writeButtons) {
            if (readOnly) {
                btn.hide();
            } else {
                btn.show();
            }
        }

        if (readOnly) {
            this._paletteCol?.hide();
            this._paletteCol?.next().removeClass('col-lg-10 col-md-9').addClass('col-12');
        } else {
            this._paletteCol?.show();
            this._paletteCol?.next().removeClass('col-12').addClass('col-lg-10 col-md-9');
        }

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
            select.addValue({key: '0', value: 'new (not saved)'});
        }

        const options = [...this._versions].sort((a, b): number => b.version - a.version).map((v: WorkflowVersion): SelectOption2 => ({
            key: `${v.version}`,
            value: `v${v.version}${v.version === this._latest ? ' (latest)' : ''} - ${Format.dateTime(v.created)}${v.createdBy === null ? '' : ` - ${v.createdBy}`}${v.processes > 0 ? ` - ${v.processes} open` : ''}`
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
        this._info.append(Html.muted('Id: '), Html.code(this._definition.id), ' ');

        if (this._shown === 0) {
            this._info.append(jQuery('<span class="badge text-bg-info"/>').text('new workflow, not saved'));
        } else {
            this._info.append(jQuery('<span class="badge text-bg-secondary"/>').text(`version ${this._shown}`));
        }

        if (this._shown !== 0 && this._shown !== this._latest) {
            this._info.append(' ', jQuery('<span class="badge text-bg-warning"/>').text(`older version (latest: ${this._latest}) - read only`));
        } else if (this._readOnly) {
            this._info.append(' ', jQuery('<span class="badge text-bg-light"/>').text('read only'));
        }

        if (this._dirty) {
            this._info.append(' ', jQuery('<span class="badge text-bg-danger"/>').text('unsaved changes'));
        }

        if (!this._readOnly) {
            this._info.append(' ', Html.muted('Drag entry types from the palette, connect ports, double click an entry for its parameters. Del deletes, Ctrl+Z undoes.'));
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

        if (this._dirty && !this._readOnly && !await Confirm.ask('Unsaved changes', 'Discard the unsaved changes?', 'Discard', true)) {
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
        Toast.info(`Editing version ${this._shown}: saving creates version ${this._latest + 1}`);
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
                Toast.info(`Version ${event.version} of this workflow was saved`);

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
                Toast.warning('Disabling entries is not part of the workflow format.');
            }

            return;
        }

        if (change.kind === 'addNode' || change.kind === 'insertNode' || change.kind === 'paste') {
            for (const id of change.nodes) {
                this._prepareNode(id);
            }
        }

        if (this._statusShown) {
            this._editor.clearStatus();
            this._statusShown = false;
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
     * Parameter dialog of an entry; on save the ports are asked for the new config and the node is updated.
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

        await EntryDialog.open(id, node.label ?? '', data, catalog.get(data.type), this._readOnly, async(label: string, newData: EntryNodeData): Promise<boolean> => {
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
                type: typeName,
                meta: meta
            });

            if (removed > 0) {
                Toast.warning(`${removed} connection(s) removed: their port does not exist with this config.`);
            }

            if (ports.errors.length > 0) {
                Toast.warning(`Config: ${ports.errors.join('; ')}`);
            }

            return true;
        });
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
            this._setTitle(`Workflow ${definition.name}`);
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

        const mapped = this._mapDefinition();
        this._lastMapped = mapped;
        this._card?.showLoading();

        try {
            const result = await WorkflowApi.save(mapped.definition, validateOnly);
            this._showIssues(result.ok, result.errors, result.warnings, validateOnly, result.version);

            if (result.ok && !validateOnly && result.version !== undefined) {
                Toast.success(`Saved as version ${result.version}`);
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
            headline = validateOnly ? 'The workflow is valid.' : `Saved as version ${version ?? '?'}.`;
        } else {
            headline = `${errors.length} error(s)${validateOnly ? '' : ', not saved'}.`;
        }

        if (warnings.length > 0) {
            headline += ` ${warnings.length} warning(s).`;
        }

        this._issues?.show(headline, ok, errors, warnings);

        const editor = this._editor;

        if (editor === null) {
            return;
        }

        editor.clearStatus();
        this._statusShown = false;

        const mark = (issue: CompileIssueData, error: boolean): void => {
            const target = this._pathTarget(issue.path);

            if (target === null) {
                return;
            }

            if (target.node !== undefined) {
                editor.setNodeStatus(target.node, error ? 'error' : 'waiting', {message: issue.message});
            }

            if (target.connection !== undefined) {
                editor.setConnectionStatus(target.connection, {status: 'error', label: error ? 'error' : 'warning'});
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
            Toast.warning('Save the workflow first.');
            return;
        }

        StartProcessDialog.open(this._definition.id, this._versions, this._definition, this._catalog, (id: string): void => {
            Nav.load(new ProcessDetail(id)).then();
        });
    }

}