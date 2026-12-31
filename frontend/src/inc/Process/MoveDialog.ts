import {ModalDialogType2, Select2, type SelectOption2} from 'bambooo';
import type {WorkflowDefinition} from '@stefanwerfling/flowtree/schemas';
import {Process as ProcessApi} from '../Api/Process';
import {FormDialog} from '../Dialogs/FormDialog';
import {Html} from '../Utils/Html';
import {Toast} from '../Utils/Toast';
import {I18n} from '../I18n/I18n';

/**
 * Move a token to another entry.
 */
export class MoveDialog {

    /**
     * Open.
     * @param {string} processId
     * @param {string} token
     * @param {string} current entry of the token
     * @param {WorkflowDefinition|null} definition
     * @param {Function} onDone
     */
    public static open(processId: string, token: string, current: string, definition: WorkflowDefinition | null, onDone: () => void): void {
        const dialog = new FormDialog({title: Html.text(I18n.t('Move token %s', token)), size: ModalDialogType2.small, saveTitle: I18n.t('Move')});
        const options: SelectOption2[] = (definition?.entries ?? []).map((e): SelectOption2 => ({
            key: e.id,
            value: `${e.name ?? e.type} (${e.id})${e.id === current ? ` - ${I18n.t('current')}` : ''}`
        }));

        if (options.length === 0) {
            dialog.getBody().append(Html.text(I18n.t('The definition of this process is not available.'), 'div', 'text-muted'));
            dialog.open();
            return;
        }

        const select = new Select2({values: options});
        select.setSelectedValue(current);
        dialog.addGroup(I18n.t('Target entry'), select, I18n.t('The token runs the target entry next.'));

        dialog.setOnSave(async(): Promise<boolean> => {
            await ProcessApi.moveTo(processId, token, select.getSelectedValue());
            Toast.success(I18n.t('Token moved'));
            onDone();

            return true;
        });

        dialog.open();
    }

}