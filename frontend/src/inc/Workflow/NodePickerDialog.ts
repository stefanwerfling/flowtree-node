import {ModalDialogType2, Select2, type SelectOption2} from 'bambooo';
import type {WorkflowNodeType} from 'jsngraph/workflow';
import {FormDialog} from '../Dialogs/FormDialog';
import {Html} from '../Utils/Html';
import {EntryTypeCatalog} from './EntryTypeCatalog';
import {I18n} from '../I18n/I18n';

/**
 * Called with the picked node type.
 */
export type NodePickerFn = (type: string) => void;

/**
 * Picker for "+" on a free port (jsNGraph addRequest / insertRequest).
 */
export class NodePickerDialog {

    /**
     * Open.
     * @param {WorkflowNodeType[]} types compatible node types
     * @param {NodePickerFn} onPick
     */
    public static open(types: WorkflowNodeType[], onPick: NodePickerFn): void {
        const dialog = new FormDialog({title: Html.text(I18n.t('Add entry')), size: ModalDialogType2.small, saveTitle: I18n.t('Add')});
        const options = types
        .filter((t: WorkflowNodeType): boolean => !t.type.includes(EntryTypeCatalog.SEP))
        .sort((a: WorkflowNodeType, b: WorkflowNodeType): number => a.label.localeCompare(b.label))
        .map((t: WorkflowNodeType): SelectOption2 => ({key: t.type, value: t.label}));

        if (options.length === 0) {
            dialog.getBody().append(Html.text(I18n.t('No entry type fits this port.'), 'div', 'text-muted'));
            dialog.open();
            return;
        }

        const select = new Select2({values: options});
        select.setSelectedValue(options[0].key);
        dialog.addGroup(I18n.t('Entry type'), select);

        dialog.setOnSave(async(): Promise<boolean> => {
            onPick(select.getSelectedValue());

            return true;
        });

        dialog.open();
    }

}