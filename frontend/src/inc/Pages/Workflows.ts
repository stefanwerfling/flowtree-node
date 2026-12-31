import {ButtonClass2, ButtonDefault2, ButtonMenu2, ButtonMenuPosition2, Card2, CardBodyType2, Input2, ModalDialogType2} from 'bambooo';
import type {WorkflowDefinition} from '@stefanwerfling/flowtree/schemas';
import {Right, type WorkflowSummary} from 'flowtree-node-schemas';
import {Workflow as WorkflowApi} from '../Api/Workflow';
import {FormDialog} from '../Dialogs/FormDialog';
import {Nav} from '../Nav';
import {Session} from '../Session';
import {Format} from '../Utils/Format';
import {Html} from '../Utils/Html';
import {SimpleTable} from '../Utils/SimpleTable';
import {Toast} from '../Utils/Toast';
import {EntryTypeCatalog} from '../Workflow/EntryTypeCatalog';
import {StartProcessDialog} from '../Workflow/StartProcessDialog';
import {WorkflowPermissionDialog} from '../Workflow/WorkflowPermissionDialog';
import {WorkflowSettingsDialog} from '../Workflow/WorkflowSettingsDialog';
import {BasePage} from './BasePage';
import {ProcessDetail} from './ProcessDetail';
import {Processes} from './Processes';
import {WorkflowEditor} from './WorkflowEditor';
import {I18n} from '../I18n/I18n';

/**
 * Workflow list (latest version each): new, open in the editor, processes, start.
 */
export class Workflows extends BasePage {

    /**
     * Page name (menu).
     */
    public static readonly NAME = 'workflows';

    /**
     * Name.
     * @protected
     */
    protected override _name: string = Workflows.NAME;

    /**
     * Card.
     * @protected
     */
    protected _card: Card2 | null = null;

    /**
     * Table.
     * @protected
     */
    protected _table: SimpleTable | null = null;

    /**
     * Workflows.
     * @protected
     */
    protected _list: WorkflowSummary[] = [];

    /**
     * Load the page.
     */
    public override async loadContent(): Promise<void> {
        this._setTitle(I18n.t('Workflows'));

        this._card = new Card2({title: I18n.t('Workflows'), bodyType: CardBodyType2.table});
        this._card.appendTo(this._addColumn());

        if (Session.canWriteWorkflows()) {
            const add = new ButtonDefault2({title: I18n.t('New workflow'), icon: 'fa-plus', btnClass: ButtonClass2.primary});
            add.setOnClickFn((): void => {
                this._newWorkflow();
            });
            add.appendTo(this._card.getToolsElement());
        }

        this._table = new SimpleTable([I18n.t('Name'), I18n.t('Id'), I18n.t('Latest version'), I18n.t('Versions'), I18n.t('Open processes'), I18n.t('Tenant'), I18n.t('Updated'), '']);
        this._card.getBodyElement().append(this._table.getResponsiveElement());

        await this._reload();
    }

    /**
     * Load the list.
     * @protected
     */
    protected async _reload(): Promise<void> {
        const table = this._table;

        if (table === null) {
            return;
        }

        this._card?.showLoading();

        try {
            this._list = (await WorkflowApi.list()).sort((a, b): number => a.name.localeCompare(b.name));
            table.clear();

            if (this._list.length === 0) {
                table.setEmpty(I18n.t('No workflows yet.'));
            }

            for (const wf of this._list) {
                this._renderRow(table, wf);
            }
        } catch (e) {
            Toast.error(e);
        } finally {
            this._card?.hideLoading();
        }
    }

    /**
     * One row.
     * @param {SimpleTable} table
     * @param {WorkflowSummary} wf
     * @protected
     */
    protected _renderRow(table: SimpleTable, wf: WorkflowSummary): void {
        const open = (): void => {
            Nav.load(new WorkflowEditor(wf.id)).then();
        };

        const menu = new ButtonMenu2({icon: 'fa-solid fa-bars', shape: 'btn-sm', position: ButtonMenuPosition2.none, positionRight: true});
        menu.addMenuItem(Session.canWriteWorkflows() ? I18n.t('Edit') : I18n.t('Open'), open, 'fa-solid fa-pen');

        if (Session.hasRight(Right.process_read)) {
            menu.addMenuItem(I18n.t('Processes'), (): void => {
                Nav.load(new Processes({workflow: wf.id})).then();
            }, 'fa-solid fa-gears');
        }

        menu.addMenuItem(I18n.t('Permissions'), (): void => {
            WorkflowPermissionDialog.open(wf.id, wf.name).catch((e: unknown): void => {
                Toast.error(e);
            });
        }, 'fa-solid fa-user-lock');

        if (Session.canControlProcesses()) {
            menu.addMenuItem(I18n.t('Start process'), (): void => {
                this._start(wf).then();
            }, 'fa-solid fa-play');
        }

        const name = jQuery('<span/>').append(Html.link(wf.name, open));

        if (wf.description !== undefined && wf.description !== '') {
            name.append('<br/>', Html.muted(wf.description));
        }

        table.addRow([
            name,
            Html.code(wf.id),
            `v${wf.version}`,
            wf.versions,
            wf.processes,
            wf.tenant,
            Format.dateTime(wf.updated),
            menu.getElement()
        ]);
    }

    /**
     * Start dialog (with the latest definition for the start entries).
     * @param {WorkflowSummary} wf
     * @protected
     */
    protected async _start(wf: WorkflowSummary): Promise<void> {
        try {
            const [response, catalog] = await Promise.all([WorkflowApi.get(wf.id), EntryTypeCatalog.load()]);

            StartProcessDialog.open(wf.id, response.versions, response.definition ?? null, catalog, (id: string): void => {
                Nav.load(new ProcessDetail(id)).then();
            });
        } catch (e) {
            Toast.error(e);
        }
    }

    /**
     * New workflow: id + name, then the editor with a Start entry.
     * @protected
     */
    protected _newWorkflow(): void {
        const dialog = new FormDialog({title: Html.text(I18n.t('New workflow')), size: ModalDialogType2.small, saveTitle: I18n.t('Create')});
        const id = new Input2({placeholder: I18n.t('e.g. %s', 'order-import')});
        const name = new Input2({placeholder: I18n.t('Order import')});

        dialog.addGroup(I18n.t('Id'), id, I18n.t('Stable id: letters, digits, "_", "-", ".", ":". Can not be changed after the first save.'));
        dialog.addGroup(I18n.t('Name'), name);

        dialog.setOnSave(async(): Promise<boolean> => {
            const newId = id.getValue().trim();
            const newName = name.getValue().trim() === '' ? newId : name.getValue().trim();

            if (!WorkflowSettingsDialog.ID_PATTERN.test(newId)) {
                throw new Error(I18n.t('Id: letters, digits, "_", "-", ".", ":" only.'));
            }

            if (this._list.some((w: WorkflowSummary): boolean => w.id === newId)) {
                throw new Error(I18n.t('A workflow "%s" exists already.', newId));
            }

            const definition: WorkflowDefinition = {format: 2, id: newId, version: 1, name: newName, entries: [], edges: []};

            try {
                const catalog = await EntryTypeCatalog.load();
                const start = catalog.get('Start') ?? catalog.list().find((t): boolean => t.start);

                if (start !== undefined) {
                    definition.entries.push({id: 'start', type: start.type, typeVersion: start.version, config: {}, ui: {x: 100, y: 100}});
                }
            } catch (e) {
                console.error(e);
            }

            await Nav.load(new WorkflowEditor(newId, undefined, definition));

            return true;
        });

        dialog.open();
    }

}