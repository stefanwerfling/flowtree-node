import {ModalDialogType2} from 'bambooo';
import type {EntryTypeInfo} from 'flowtree-node-schemas';
import {FormDialog} from '../Dialogs/FormDialog';
import {Html} from '../Utils/Html';
import {EntryForm, type EntryFormContext} from './EntryForm';
import type {EntryNodeData} from './EntryNodeMeta';

/**
 * Save handler of the entry editor: label + entry data. Return false to keep it open.
 */
export type EntryDialogSaveFn = (label: string, data: EntryNodeData) => Promise<boolean>;

/**
 * What the editor knows about the workflow around the entry.
 */
export type EntryDialogContext = EntryFormContext;

/**
 * Entry editor in a modal dialog (process view, read-only); the workflow editor uses the EntryInspector panel.
 */
export class EntryDialog {

    /**
     * Forget the cached credential list.
     */
    public static resetCredentials(): void {
        EntryForm.resetCredentials();
    }

    /**
     * Title of an entry: icon, label, type.
     * @param {string} label
     * @param {string} type
     * @returns {JQuery}
     */
    public static title(label: string, type: string): JQuery {
        return jQuery('<span/>').append(Html.icon('fa-sliders'), ' ', Html.text(label === '' ? type : label), ' ', Html.muted(`(${type})`));
    }

    /**
     * Open the dialog.
     * @param {string} entryId
     * @param {string} label
     * @param {EntryNodeData} data
     * @param {EntryTypeInfo|undefined} info
     * @param {boolean} readOnly
     * @param {EntryDialogSaveFn} onSave
     * @param {EntryDialogContext} context
     */
    public static async open(
        entryId: string,
        label: string,
        data: EntryNodeData,
        info: EntryTypeInfo | undefined,
        readOnly: boolean,
        onSave: EntryDialogSaveFn,
        context: EntryDialogContext = {}
    ): Promise<void> {
        const form = await EntryForm.create(entryId, label, data, info, readOnly, context);
        const dialog = new FormDialog({title: EntryDialog.title(label, data.type), size: ModalDialogType2.xlarge, readOnly: readOnly});

        dialog.getBody().append(form.getElement());
        dialog.setOnSave(async(): Promise<boolean> => {
            const result = form.read();

            return onSave(result.label, result.data);
        });

        dialog.open();
    }

}