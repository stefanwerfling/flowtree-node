import {Input2, ModalDialogType2, Textarea2} from 'bambooo';
import {Process as ProcessApi} from '../Api/Process';
import {FormDialog} from '../Dialogs/FormDialog';
import {Html} from '../Utils/Html';
import {JsonText} from '../Utils/JsonText';
import {Toast} from '../Utils/Toast';
import {I18n} from '../I18n/I18n';

/**
 * Send an event (with data merged into the params) to waiting tokens.
 */
export class ResumeDialog {

    /**
     * Open.
     * @param {string} processId
     * @param {string|undefined} token only this token, all waiting without
     * @param {string} event preset event name
     * @param {Function} onDone
     */
    public static open(processId: string, token: string | undefined, event: string, onDone: () => void): void {
        const dialog = new FormDialog({title: Html.text(token === undefined ? I18n.t('Resume waiting tokens') : I18n.t('Resume token %s', token)), size: ModalDialogType2.large, saveTitle: I18n.t('Resume')});
        const eventInput = new Input2({value: event, placeholder: I18n.t('event name')});
        const data = new Textarea2({rows: 8, value: '{\n}', class: 'ft-mono'});

        dialog.addGroup(I18n.t('Event'), eventInput);
        dialog.addGroup(I18n.t('Data (JSON object, merged into the params)'), data);

        dialog.setOnSave(async(): Promise<boolean> => {
            const name = eventInput.getValue().trim();

            if (name === '') {
                throw new Error(I18n.t('The event name is required.'));
            }

            const payload = JsonText.parseObject(data.getValue(), 'data');
            const request = {
                id: processId,
                event: name,
                ...Object.keys(payload).length > 0 ? {data: payload} : {},
                ...token === undefined ? {} : {token: token}
            };

            const count = await ProcessApi.resume(request);

            if (count === 0) {
                Toast.warning(I18n.t('No token waited for this event.'));
            } else {
                Toast.success(I18n.t('%d token(s) resumed', count));
            }

            onDone();

            return true;
        });

        dialog.open();
    }

}