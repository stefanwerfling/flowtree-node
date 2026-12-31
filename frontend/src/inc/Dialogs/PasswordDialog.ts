import {InputType2, Input2, ModalDialogType2} from 'bambooo';
import {Login as LoginApi} from '../Api/Login';
import {Html} from '../Utils/Html';
import {Toast} from '../Utils/Toast';
import {FormDialog} from './FormDialog';
import {I18n} from '../I18n/I18n';

/**
 * Change the own password (login/password).
 */
export class PasswordDialog {

    /**
     * Open the dialog.
     */
    public static open(): void {
        const dialog = new FormDialog({title: Html.text(I18n.t('Change password')), size: ModalDialogType2.small});
        const current = new Input2({type: InputType2.password});
        const password = new Input2({type: InputType2.password});
        const repeat = new Input2({type: InputType2.password});

        dialog.addGroup(I18n.t('Current password'), current);
        dialog.addGroup(I18n.t('New password'), password);
        dialog.addGroup(I18n.t('Repeat new password'), repeat);

        dialog.setOnSave(async(): Promise<boolean> => {
            if (password.getValue() === '') {
                throw new Error(I18n.t('The new password is empty.'));
            }

            if (password.getValue() !== repeat.getValue()) {
                throw new Error(I18n.t('The new passwords differ.'));
            }

            await LoginApi.changePassword(current.getValue(), password.getValue());
            Toast.success(I18n.t('Password changed'));

            return true;
        });

        dialog.open();
    }

}