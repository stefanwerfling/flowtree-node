import {Input2, ModalDialogType2, Select2, Switch2, Textarea2} from 'bambooo';
import type {CredentialEntry, CredentialSaveRequest} from 'flowtree-node-schemas';
import {Credential as CredentialApi} from '../Api/Credential';
import {FormDialog} from '../Dialogs/FormDialog';
import {Html} from '../Utils/Html';
import {JsonText} from '../Utils/JsonText';
import {Toast} from '../Utils/Toast';

/**
 * Create / edit a credential. The value is write only: empty on edit keeps the stored value.
 */
export class CredentialDialog {

    /**
     * Open.
     * @param {CredentialEntry|null} credential null: new
     * @param {Function} onDone
     */
    public static open(credential: CredentialEntry | null, onDone: () => void): void {
        const isNew = credential === null;
        const dialog = new FormDialog({title: Html.text(isNew ? 'New credential' : `Credential ${credential.id}`), size: ModalDialogType2.large});

        const id = new Input2({value: credential?.id ?? '', placeholder: 'e.g. smtp-main', readOnly: !isNew});
        const type = new Input2({value: credential?.type ?? '', placeholder: 'e.g. smtp, oauth2, api'});
        const name = new Input2({value: credential?.name ?? ''});
        const allTenants = new Switch2({label: 'All tenants', enable: credential === null || credential.tenants === null});
        const tenants = new Input2({value: credential?.tenants?.join(', ') ?? '', placeholder: 'tenant-a, tenant-b'});
        const format = new Select2({values: [{key: 'json', value: 'JSON'}, {key: 'text', value: 'Text'}]});
        format.setSelectedValue('json');
        const value = new Textarea2({rows: 6, class: 'ft-mono', placeholder: isNew ? '{"user": "...", "password": "..."}' : 'leave empty to keep the stored value'});

        dialog.addGroup('Id', id, 'Entries reference the credential by this id.');
        dialog.addGroup('Type', type, 'Must match the credential type an entry slot declares.');
        dialog.addGroup('Name', name);
        dialog.addGroup('Tenants', [allTenants, tenants]);
        dialog.addGroup('Value format', format);
        dialog.addGroup(isNew ? 'Value' : 'New value (write only)', value, 'Values are stored encrypted and are never sent back to the browser.');

        const syncTenants = (all: boolean): void => {
            tenants.setReadOnly(all);
        };

        allTenants.setChangeFn(syncTenants);
        syncTenants(allTenants.isEnable());

        dialog.setOnSave(async(): Promise<boolean> => {
            const request: CredentialSaveRequest = {
                id: id.getValue().trim(),
                type: type.getValue().trim(),
                name: name.getValue().trim(),
                tenants: allTenants.isEnable() ? null : tenants.getValue().split(',').map((t: string): string => t.trim()).filter((t: string): boolean => t !== '')
            };

            if (request.id === '' || request.type === '') {
                throw new Error('Id and type are required.');
            }

            if (request.name === '') {
                request.name = request.id;
            }

            const text = value.getValue();

            if (text.trim() !== '') {
                request.value = format.getSelectedValue() === 'json' ? JsonText.parse(text, 'value') : text;
            } else if (isNew) {
                throw new Error('A new credential needs a value.');
            }

            await CredentialApi.save(request);
            Toast.success('Credential saved');
            onDone();

            return true;
        });

        dialog.open();
    }

}