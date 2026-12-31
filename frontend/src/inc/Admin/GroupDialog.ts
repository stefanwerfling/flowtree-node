import {Input2, Textarea2} from 'bambooo';
import type {GroupEntry, GroupSaveRequest, UserEntry} from 'flowtree-node-schemas';
import {Group as GroupApi} from '../Api/Group';
import {FormDialog} from '../Dialogs/FormDialog';
import {Html} from '../Utils/Html';
import {Toast} from '../Utils/Toast';
import {I18n} from '../I18n/I18n';

/**
 * Create / edit a user group (name used in task assignees, members).
 */
export class GroupDialog {

    /**
     * Open.
     * @param {GroupEntry|null} group null: new
     * @param {UserEntry[]} users
     * @param {Function} onDone
     */
    public static open(group: GroupEntry | null, users: UserEntry[], onDone: () => void): void {
        const dialog = new FormDialog({title: Html.text(group === null ? I18n.t('New group') : I18n.t('Group %s', group.name))});
        const name = new Input2({value: group?.name ?? ''});
        const description = new Textarea2({rows: 2, value: group?.description ?? ''});
        const members = jQuery('<div class="border rounded p-2" style="max-height: 240px; overflow-y: auto"/>');
        const selected = new Set(group?.members ?? []);

        for (const user of [...users].sort((a, b): number => a.username.localeCompare(b.username))) {
            const id = `ft-group-member-${user.id}`;
            const row = jQuery('<div class="form-check"/>').appendTo(members);

            jQuery('<input type="checkbox" class="form-check-input"/>').attr('id', id).val(user.id).prop('checked', selected.has(user.id)).appendTo(row);
            jQuery('<label class="form-check-label"/>').attr('for', id).append(Html.text(user.username), ' ', Html.muted(`(${user.role})`)).appendTo(row);
        }

        if (users.length === 0) {
            members.append(Html.muted(I18n.t('No users')));
        }

        dialog.addGroup(I18n.t('Name'), name, I18n.t('Used in the assignees of user tasks.'));
        dialog.addGroup(I18n.t('Description'), description);
        dialog.addGroup(I18n.t('Members'), members);

        dialog.setOnSave(async(): Promise<boolean> => {
            const request: GroupSaveRequest = {
                name: name.getValue().trim(),
                description: description.getValue().trim(),
                members: members.find('input:checked').toArray().map((el: HTMLElement): string => `${jQuery(el).val()}`)
            };

            if (group !== null) {
                request.id = group.id;
            }

            if (request.name === '') {
                throw new Error(I18n.t('The name is required.'));
            }

            await GroupApi.save(request);
            Toast.success(I18n.t('Group saved'));
            onDone();

            return true;
        });

        dialog.open();
    }

}