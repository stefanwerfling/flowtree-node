import {ModalDialogType2} from 'bambooo';
import {Html} from '../Utils/Html';
import {FormDialog} from './FormDialog';

/**
 * Read-only JSON view.
 */
export class JsonViewDialog {

    /**
     * Show a value as JSON.
     * @param {string} title
     * @param {unknown} value
     */
    public static show(title: string, value: unknown): void {
        const dialog = new FormDialog({
            title: Html.text(title),
            size: ModalDialogType2.xlarge,
            readOnly: true
        });

        dialog.getBody().append(Html.json(value, '70vh'));
        dialog.open();
    }

}