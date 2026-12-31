import {ModalDialogType2} from 'bambooo';
import {PermissionKind, PermissionRight, Right, Role, type WorkflowPermission} from 'flowtree-node-schemas';
import {Workflow as WorkflowApi} from '../Api/Workflow';
import {FormDialog} from '../Dialogs/FormDialog';
import {Session} from '../Session';
import {Html} from '../Utils/Html';
import {Toast} from '../Utils/Toast';
import {I18n} from '../I18n/I18n';

/**
 * Start / read permissions of a workflow (user name, group name or role). Not part of the versioned definition:
 * saving applies at once. Editable with workflow_write.
 */
export class WorkflowPermissionDialog {

    /**
     * Right labels.
     */
    public static rights(): Readonly<Record<PermissionRight, string>> {
        return {
            [PermissionRight.start]: I18n.t('may start'),
            [PermissionRight.read]: I18n.t('follows all processes')
        };
    }

    /**
     * Open (loads the permissions first).
     * @param {string} workflowId
     * @param {string} name
     */
    public static async open(workflowId: string, name: string): Promise<void> {
        const list = await WorkflowApi.permissions(workflowId);
        const readOnly = !Session.hasRight(Right.workflow_write);
        const dialog = new FormDialog({
            title: jQuery('<span/>').append(Html.icon('fa-user-lock'), ' ', Html.text(I18n.t('Permissions: %s', name))),
            size: ModalDialogType2.large,
            readOnly: readOnly
        });
        const body = dialog.getBody();

        jQuery('<p class="form-text mt-0"/>').text(
            I18n.t('Who may start this workflow on the home page (with the start form of its Start entry), and who follows all of its processes there. Users with process control may start every workflow. Permissions are not versioned: saving applies at once.')
        ).appendTo(body);

        const table = jQuery('<table class="table table-sm align-middle mb-2"/>').appendTo(body);
        const head = jQuery('<tr/>').appendTo(jQuery('<thead/>').appendTo(table));

        for (const h of [I18n.t('Right'), I18n.t('For'), I18n.t('Name'), '']) {
            jQuery('<th class="small fw-normal text-body-secondary"/>').text(h).appendTo(head);
        }

        const rows = jQuery('<tbody/>').appendTo(table);
        const empty = jQuery('<div class="text-body-secondary small mb-2"/>').text(I18n.t('No permissions: only users with process control may start it.')).appendTo(body);
        const roleList = jQuery('<datalist/>').attr('id', `ft-roles-${Date.now()}`).appendTo(body);

        for (const role of Object.values(Role)) {
            jQuery('<option/>').val(role).appendTo(roleList);
        }

        const select = (values: Record<string, string>, current: string): JQuery => {
            const el = jQuery('<select class="form-select form-select-sm"/>').prop('disabled', readOnly);

            for (const [key, label] of Object.entries(values)) {
                jQuery('<option/>').val(key).text(label).appendTo(el);
            }

            return el.val(current);
        };

        const refresh = (): void => {
            empty.toggleClass('d-none', rows.children().length > 0);
        };

        const add = (p: WorkflowPermission): void => {
            const tr = jQuery('<tr/>').appendTo(rows);
            const right = select(WorkflowPermissionDialog.rights(), p.right);
            const kind = select({[PermissionKind.user]: I18n.t('user'), [PermissionKind.group]: I18n.t('group'), [PermissionKind.role]: I18n.t('role')}, p.kind);
            const value = jQuery('<input type="text" class="form-control form-control-sm"/>').val(p.value).prop('readonly', readOnly);
            const placeholder = (): void => {
                const k = `${kind.val()}`;

                const names: Record<string, string> = {[PermissionKind.role]: 'user, viewer, …', [PermissionKind.group]: I18n.t('group name'), [PermissionKind.user]: I18n.t('user name')};

                value.attr('placeholder', names[k] ?? '');
                value.attr('list', k === PermissionKind.role ? `${roleList.attr('id')}` : null);
            };

            kind.on('change', placeholder);
            placeholder();

            tr.data('read', (): WorkflowPermission => ({kind: `${kind.val()}` as PermissionKind, value: `${value.val()}`.trim(), right: `${right.val()}` as PermissionRight}));
            jQuery('<td/>').append(right).appendTo(tr);
            jQuery('<td/>').append(kind).appendTo(tr);
            jQuery('<td/>').append(value).appendTo(tr);

            const actions = jQuery('<td class="text-end"/>').appendTo(tr);

            if (!readOnly) {
                jQuery('<button type="button" class="btn btn-sm btn-link px-1 text-danger"/>').attr('title', I18n.t('Remove')).append(Html.icon('fa-trash')).appendTo(actions).on('click', (): void => {
                    tr.remove();
                    refresh();
                });
            }
        };

        for (const p of list) {
            add(p);
        }

        refresh();

        if (!readOnly) {
            jQuery('<button type="button" class="btn btn-sm btn-outline-primary"/>').append(Html.icon('fa-plus'), ' ', I18n.t('Add')).appendTo(body).on('click', (): void => {
                add({kind: PermissionKind.role, value: Role.user, right: PermissionRight.start});
                refresh();
            });
        }

        dialog.setOnSave(async(): Promise<boolean> => {
            const result = rows.children().toArray().map((tr: HTMLElement): WorkflowPermission => (jQuery(tr).data('read') as () => WorkflowPermission)());
            const missing = result.find((p: WorkflowPermission): boolean => p.value === '');

            if (missing !== undefined) {
                const texts: Record<string, string> = {
                    [PermissionKind.role]: I18n.t('A role name is missing.'),
                    [PermissionKind.group]: I18n.t('A group name is missing.'),
                    [PermissionKind.user]: I18n.t('A user name is missing.')
                };

                throw new Error(texts[missing.kind] ?? I18n.t('A user name is missing.'));
            }

            await WorkflowApi.savePermissions(workflowId, result);
            Toast.success(I18n.t('Permissions saved'));

            return true;
        });

        dialog.open();
    }

}