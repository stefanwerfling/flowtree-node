import {ButtonClass2, SidePanel2} from 'bambooo';
import type {EntryTypeInfo} from 'flowtree-node-schemas';
import {Confirm} from '../Dialogs/Confirm';
import {I18n} from '../I18n/I18n';
import {Toast} from '../Utils/Toast';
import {EntryDialog, type EntryDialogContext, type EntryDialogSaveFn} from './EntryDialog';
import {EntryForm} from './EntryForm';
import type {EntryNodeData} from './EntryNodeMeta';

/**
 * Entry shown in the inspector.
 */
type InspectedEntry = {
    id: string;
    label: string;
    data: EntryNodeData;
    info: EntryTypeInfo | undefined;
    readOnly: boolean;
    context: EntryDialogContext;
    form: EntryForm;
    initial: string;
    onSave: EntryDialogSaveFn;
};

/**
 * EntryInspector - the entry editor as a panel beside the graph (U4 of flowtree docs/ui-roadmap.md): the graph stays
 * visible, another entry opens with one double click; Apply writes the changes into the graph (saved with the
 * workflow), unapplied changes are asked for before switching or closing.
 */
export class EntryInspector {

    /**
     * Panel.
     * @protected
     */
    protected _panel: SidePanel2;

    /**
     * Apply button.
     * @protected
     */
    protected _apply: JQuery;

    /**
     * Current entry.
     * @protected
     */
    protected _current: InspectedEntry | null = null;

    /**
     * Called when the panel opens or closes (layout of the page).
     * @protected
     */
    protected _onToggle: (open: boolean) => void;

    /**
     * Constructor.
     * @param {(open: boolean) => void} onToggle
     */
    public constructor(onToggle: (open: boolean) => void) {
        this._onToggle = onToggle;
        this._panel = new SidePanel2({class: 'ft-inspector'});
        this._panel.setOnClose(async(): Promise<boolean> => {
            const ok = await this.confirmLeave();

            if (ok) {
                this._current = null;
                this._onToggle(false);
            }

            return ok;
        });

        const footer = this._panel.getFooter();

        jQuery('<button type="button" class="btn btn-outline-secondary btn-sm"/>')
        .text(I18n.t('Reset'))
        .attr('title', I18n.t('Discard the changes not applied yet'))
        .on('click', (): void => {
            this._reset().then();
        })
        .appendTo(footer);

        this._apply = jQuery('<button type="button"/>')
        .addClass(`btn btn-sm btn-${ButtonClass2.primary}`)
        .append(jQuery('<i class="fa-solid fa-check me-1" aria-hidden="true"/>'), document.createTextNode(I18n.t('Apply')))
        .on('click', (): void => {
            this.apply().then();
        })
        .appendTo(footer);
    }

    /**
     * Panel element.
     * @returns {JQuery}
     */
    public getElement(): JQuery {
        return this._panel.getElement();
    }

    /**
     * Id of the shown entry.
     * @returns {string|null}
     */
    public currentId(): string | null {
        return this._current?.id ?? null;
    }

    /**
     * Show an entry (asks for unapplied changes of the current one first).
     * @param {string} entryId
     * @param {string} label
     * @param {EntryNodeData} data
     * @param {EntryTypeInfo|undefined} info
     * @param {boolean} readOnly
     * @param {EntryDialogSaveFn} onSave
     * @param {EntryDialogContext} context
     */
    public async show(
        entryId: string,
        label: string,
        data: EntryNodeData,
        info: EntryTypeInfo | undefined,
        readOnly: boolean,
        onSave: EntryDialogSaveFn,
        context: EntryDialogContext = {}
    ): Promise<void> {
        if (this._current !== null && this._current.id !== entryId && !await this.confirmLeave()) {
            return;
        }

        const form = await EntryForm.create(entryId, label, data, info, readOnly, context);
        const scroll = this._current?.id === entryId ? this._panel.getBody().scrollTop() ?? 0 : 0;

        this._panel.setTitle(EntryDialog.title(label, data.type));
        this._panel.getBody().empty().append(form.getElement()).scrollTop(scroll);
        this._apply.toggleClass('d-none', readOnly);
        this._current = {
            id: entryId,
            label: label,
            data: data,
            info: info,
            readOnly: readOnly,
            context: context,
            form: form,
            initial: EntryInspector._snapshot(form),
            onSave: onSave
        };

        if (!this._panel.isOpen()) {
            this._panel.open();
            this._onToggle(true);
        }
    }

    /**
     * Apply the changes into the graph.
     * @returns {Promise<boolean>} applied
     */
    public async apply(): Promise<boolean> {
        const current = this._current;

        if (current === null) {
            return true;
        }

        try {
            const result = current.form.read();

            if (!await current.onSave(result.label, result.data)) {
                return false;
            }

            current.initial = JSON.stringify(result);
            current.label = result.label;
            current.data = result.data;
            this._panel.setTitle(EntryDialog.title(result.label, result.data.type));
            Toast.success(I18n.t('Applied - save the workflow to keep it.'));

            return true;
        } catch (e) {
            Toast.error(e);

            return false;
        }
    }

    /**
     * Changes not applied yet.
     * @returns {boolean}
     */
    public isDirty(): boolean {
        return this._current !== null && EntryInspector._snapshot(this._current.form) !== this._current.initial;
    }

    /**
     * Ask what to do with unapplied changes: apply them or discard them.
     * @returns {Promise<boolean>} the current entry may be left
     */
    public async confirmLeave(): Promise<boolean> {
        if (!this.isDirty()) {
            return true;
        }

        if (await Confirm.ask(I18n.t('Unapplied changes'), I18n.t('Apply the changes of this entry first?'), I18n.t('Apply'))) {
            return this.apply();
        }

        return true;
    }

    /**
     * Close without asking (entry deleted, page left).
     */
    public close(): void {
        this._current = null;

        if (this._panel.isOpen()) {
            this._panel.close();
            this._onToggle(false);
        }
    }

    /**
     * Discard unapplied changes: rebuild the form from the last applied state.
     * @protected
     */
    protected async _reset(): Promise<void> {
        const current = this._current;

        if (current === null) {
            return;
        }

        await this.show(current.id, current.label, current.data, current.info, current.readOnly, current.onSave, current.context);
    }

    /**
     * Comparable state of a form (invalid input counts as a change).
     * @param {EntryForm} form
     * @returns {string}
     * @protected
     */
    protected static _snapshot(form: EntryForm): string {
        try {
            return JSON.stringify(form.read());
        } catch {
            return `invalid:${Date.now()}`;
        }
    }

}