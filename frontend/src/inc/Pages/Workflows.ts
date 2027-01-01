import {ButtonClass2, ButtonDefault2, ButtonMenu2, ButtonMenuPosition2, Card2, CardBodyType2, Input2, ModalDialogType2} from 'bambooo';
import {ProcessStatus, type WorkflowDefinition} from '@stefanwerfling/flowtree/schemas';
import {Right, type WorkflowSummary, type WorkflowTrigger} from 'flowtree-node-schemas';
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
import {WorkflowFile} from '../Workflow/WorkflowFile';
import {WorkflowSettingsDialog} from '../Workflow/WorkflowSettingsDialog';
import {type WorkflowTemplate, WorkflowTemplates} from '../Workflow/WorkflowTemplates';
import {BasePage} from './BasePage';
import {ProcessDetail} from './ProcessDetail';
import {Processes} from './Processes';
import {WorkflowEditor} from './WorkflowEditor';
import {I18n} from '../I18n/I18n';
import {TriggerFilterText} from '../Workflow/TriggerFilterText';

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
                this._newWorkflow().then();
            });
            add.appendTo(this._card.getToolsElement());
        }

        this._table = new SimpleTable([I18n.t('Workflow'), I18n.t('Processes'), I18n.t('Last run'), I18n.t('Updated'), ''], false);
        this._table.getElement().addClass('align-top');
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

        // name, description, id + version + tenant
        const name = jQuery('<div class="ft-cell"/>');

        name.append(jQuery('<div/>').append(Html.link(wf.name, open).addClass('fw-semibold')));

        if (wf.description !== undefined && wf.description !== '') {
            name.append(jQuery('<div class="small ft-cell-text"/>').text(wf.description));
        }

        name.append(jQuery('<div class="small text-body-secondary"/>').append(
            jQuery('<span class="font-monospace"/>').text(wf.id),
            document.createTextNode(` · v${wf.version}${wf.versions > 1 ? ` (${I18n.t('%d versions', wf.versions)})` : ''}${wf.tenant === null ? '' : ` · ${wf.tenant}`}`)
        ));

        // triggers of the latest version
        if (wf.triggers !== undefined && wf.triggers.length > 0) {
            const badges = jQuery('<div class="d-flex flex-wrap gap-1 mt-1"/>');

            for (const trigger of wf.triggers) {
                badges.append(Workflows._triggerBadge(trigger));
            }

            name.append(badges);
        }

        // active / failed processes, linked to the filtered process list
        const processes = jQuery('<div class="ft-cell small"/>');
        const canRead = Session.hasRight(Right.process_read);
        const count = (text: string, filter: ProcessStatus[], css: string): void => {
            const line = jQuery('<div/>').addClass(css);

            if (canRead) {
                line.append(Html.link(text, (): void => {
                    Nav.load(new Processes({workflow: wf.id, status: filter})).then();
                }));
            } else {
                line.text(text);
            }

            processes.append(line);
        };

        if (wf.processes > 0) {
            count(I18n.t('%d active', wf.processes - wf.failed), [ProcessStatus.new, ProcessStatus.running, ProcessStatus.waiting], '');
        }

        if (wf.failed > 0) {
            count(I18n.t('%d failed', wf.failed), [ProcessStatus.failed], 'text-danger');
        }

        if (wf.processes === 0 && wf.failed === 0) {
            processes.append(Html.muted(I18n.t('none active')));
        }

        // start button beside the menu
        const actions = jQuery('<div class="d-flex gap-1 justify-content-end"/>');

        if (Session.canControlProcesses()) {
            const start = new ButtonDefault2({title: I18n.t('Start'), icon: 'fa-play', btnClass: ButtonClass2.success, shape: 'btn-sm'});

            start.setOnClickFn((): void => {
                this._start(wf).then();
            });
            start.appendTo(actions);
        }

        actions.append(menu.getElement());

        const tr = table.addRow([
            name,
            processes,
            Format.dateTimeShort(wf.lastRun),
            Format.dateTimeShort(wf.updated),
            actions
        ]).getElement();

        tr.addClass('ft-row-click').on('click', (event: JQuery.ClickEvent): void => {
            if (jQuery(event.target).closest('a, button, input, select, .dropdown-menu').length === 0) {
                open();
            }
        });
    }

    /**
     * Badge of a trigger: schedule with the next run, webhook with method and path, error trigger.
     * @param {WorkflowTrigger} trigger
     * @returns {JQuery}
     * @protected
     */
    protected static _triggerBadge(trigger: WorkflowTrigger): JQuery {
        const badge = jQuery('<span class="badge text-bg-warning fw-normal"/>');

        switch (trigger.type) {
            case 'Schedule':
                badge.append(Html.icon('fa-clock'), ' ', trigger.next === null || trigger.next === undefined ?
                    I18n.t('schedule without run') : I18n.t('next %s', Format.dateTime(trigger.next)));
                break;

            case 'Webhook':
                badge.append(Html.icon('fa-globe'), ' ', `${trigger.method ?? 'POST'} /${trigger.path ?? ''}`);
                break;

            default:
                badge.append(Html.icon('fa-triangle-exclamation'), ' ', I18n.t('on errors'));
        }

        const filter = TriggerFilterText.short(trigger.filter);

        if (filter !== '') {
            badge.append(' ', Html.icon('fa-filter'), ' ', filter).attr('title', I18n.t('Starts only when the filter applies'));
        }

        return badge;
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
     * New workflow: template, id + name, then the editor with the entries of the template.
     * @protected
     */
    protected async _newWorkflow(): Promise<void> {
        let catalog: EntryTypeCatalog | null = null;

        try {
            catalog = await EntryTypeCatalog.load();
        } catch (e) {
            console.error(e);
        }

        const dialog = new FormDialog({title: Html.text(I18n.t('New workflow')), size: ModalDialogType2.large, saveTitle: I18n.t('Create')});
        const templates = WorkflowTemplates.list(catalog);
        const chosen: {template: WorkflowTemplate | undefined; imported: WorkflowDefinition | null;} = {template: templates[0], imported: null};
        const grid = jQuery('<div class="ft-pick-grid ft-pick-suggested" role="radiogroup"/>').attr('aria-label', I18n.t('Template'));

        for (const item of templates) {
            const tile = jQuery('<button type="button" class="btn btn-outline-secondary text-start ft-pick" role="radio"/>')
            .attr('aria-checked', item === chosen.template ? 'true' : 'false')
            .toggleClass('active', item === chosen.template)
            .append(
                jQuery('<div class="fw-semibold"/>').append(Html.icon(item.icon), ' ', document.createTextNode(item.title)),
                jQuery('<div class="small ft-pick-text"/>').text(item.description)
            )
            .on('click', (): void => {
                chosen.template = item;
                chosen.imported = null;
                grid.children().removeClass('active').attr('aria-checked', 'false');
                tile.addClass('active').attr('aria-checked', 'true');
            })
            .appendTo(grid);
        }

        const id = new Input2({placeholder: I18n.t('e.g. %s', 'order-import')});
        const name = new Input2({placeholder: I18n.t('Order import')});
        const fileTile = jQuery('<button type="button" class="btn btn-outline-secondary text-start ft-pick" role="radio" aria-checked="false"/>');
        const fileText = jQuery('<div class="small ft-pick-text"/>').text(I18n.t('A definition downloaded from a workflow editor (JSON).'));

        fileTile
        .append(jQuery('<div class="fw-semibold"/>').append(Html.icon('fa-file-import'), ' ', document.createTextNode(I18n.t('From file'))), fileText)
        .on('click', (): void => {
            WorkflowFile.pick().then((definition: WorkflowDefinition | null): void => {
                if (definition === null) {
                    return;
                }

                chosen.template = undefined;
                chosen.imported = definition;
                grid.children().removeClass('active').attr('aria-checked', 'false');
                fileTile.addClass('active').attr('aria-checked', 'true');
                fileText.text(I18n.t('%s: %d entries', definition.name, definition.entries.length));

                if (id.getValue().trim() === '') {
                    id.setValue(this._list.some((w: WorkflowSummary): boolean => w.id === definition.id) ? '' : definition.id);
                }

                if (name.getValue().trim() === '') {
                    name.setValue(definition.name);
                }
            }).catch((e: unknown): void => {
                Toast.error(e);
            });
        })
        .appendTo(grid);

        dialog.addGroup(I18n.t('Template'), grid);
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

            let definition: WorkflowDefinition = {format: 2, id: newId, version: 1, name: newName, entries: [], edges: []};

            if (chosen.imported !== null) {
                definition = {...structuredClone(chosen.imported), id: newId, version: 1, name: newName};
            } else if (chosen.template === undefined) {
                // a node without the basic Start: its first start type
                const start = catalog?.list().find((t): boolean => t.start);

                if (start !== undefined) {
                    definition.entries.push({id: 'start', type: start.type, typeVersion: start.version, config: {}, ui: {x: 100, y: 100}});
                }
            } else {
                definition = WorkflowTemplates.definition(chosen.template, newId, newName, catalog);
            }

            await Nav.load(new WorkflowEditor(newId, undefined, definition));

            return true;
        });

        dialog.open();
    }

}