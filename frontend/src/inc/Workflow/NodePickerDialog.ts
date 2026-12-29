import {ModalDialogType2, Select2, type SelectOption2} from 'bambooo';
import type {WorkflowNodeType} from 'jsngraph/workflow';
import {FormDialog} from '../Dialogs/FormDialog';
import {Html} from '../Utils/Html';
import {EntryTypeCatalog} from './EntryTypeCatalog';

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
        const dialog = new FormDialog({title: Html.text('Add entry'), size: ModalDialogType2.small, saveTitle: 'Add'});
        const options = types
        .filter((t: WorkflowNodeType): boolean => !t.type.includes(EntryTypeCatalog.SEP))
        .sort((a: WorkflowNodeType, b: WorkflowNodeType): number => a.label.localeCompare(b.label))
        .map((t: WorkflowNodeType): SelectOption2 => ({key: t.type, value: t.label}));

        if (options.length === 0) {
            dialog.getBody().append(Html.text('No entry type fits this port.', 'div', 'text-muted'));
            dialog.open();
            return;
        }

        const select = new Select2({values: options});
        select.setSelectedValue(options[0].key);
        dialog.addGroup('Entry type', select);

        dialog.setOnSave(async(): Promise<boolean> => {
            onPick(select.getSelectedValue());

            return true;
        });

        dialog.open();
    }

}