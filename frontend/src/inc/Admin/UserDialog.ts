import {InputType2, Input2, ModalDialogType2, Select2, Switch2} from 'bambooo';
import {Role, type UserEntry, type UserSaveRequest} from 'flowtree-node-schemas';
import {User as UserApi} from '../Api/User';
import {FormDialog} from '../Dialogs/FormDialog';
import {Html} from '../Utils/Html';
import {Toast} from '../Utils/Toast';

/**
 * Create / edit a user (role, disabled, password).
 */
export class UserDialog {

    /**
     * Open.
     * @param {UserEntry|null} user null: new
     * @param {Function} onDone
     */
    public static open(user: UserEntry | null, onDone: () => void): void {
        const isNew = user === null;
        const dialog = new FormDialog({title: Html.text(isNew ? 'New user' : `User ${user.username}`), size: ModalDialogType2.small});
        const username = new Input2({value: user?.username ?? ''});
        const role = new Select2({values: Object.values(Role).map((r: string): {key: string; value: string;} => ({key: r, value: r}))});
        role.setSelectedValue(user?.role ?? Role.viewer);
        const disabled = new Switch2({label: 'Login disabled', enable: user?.disabled === true});
        const password = new Input2({type: InputType2.password, placeholder: isNew ? '' : 'leave empty to keep'});
        const repeat = new Input2({type: InputType2.password});

        dialog.addGroup('User name', username);
        dialog.addGroup('Role', role, 'user: own tasks only; viewer: read; operator: + control processes, all tasks; editor: + edit workflows and credentials; admin: all.');
        dialog.addGroup('State', disabled);
        dialog.addGroup(isNew ? 'Password' : 'New password', password);
        dialog.addGroup('Repeat password', repeat);

        dialog.setOnSave(async(): Promise<boolean> => {
            const request: UserSaveRequest = {
                username: username.getValue().trim(),
                role: role.getSelectedValue() as Role,
                disabled: disabled.isEnable()
            };

            if (user !== null) {
                request.id = user.id;
            }

            if (request.username === '') {
                throw new Error('The user name is required.');
            }

            if (password.getValue() !== repeat.getValue()) {
                throw new Error('The passwords differ.');
            }

            if (password.getValue() !== '') {
                request.password = password.getValue();
            } else if (isNew) {
                throw new Error('A new user needs a password.');
            }

            await UserApi.save(request);
            Toast.success('User saved');
            onDone();

            return true;
        });

        dialog.open();
    }

}