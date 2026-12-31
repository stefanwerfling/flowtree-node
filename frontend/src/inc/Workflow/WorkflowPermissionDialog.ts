import {ModalDialogType2} from 'bambooo';
import {PermissionKind, PermissionRight, Right, Role, type WorkflowPermission} from 'flowtree-node-schemas';
import {Workflow as WorkflowApi} from '../Api/Workflow';
import {FormDialog} from '../Dialogs/FormDialog';
import {Session} from '../Session';
import {Html} from '../Utils/Html';
import {Toast} from '../Utils/Toast';

/**
 * Start / read permissions of a workflow (user name, group name or role). Not part of the versioned definition:
 * saving applies at once. Editable with workflow_write.
 */
export class WorkflowPermissionDialog {

    /**
     * Right labels.
     */
    public static readonly RIGHTS: Readonly<Record<PermissionRight, string>> = {
        [PermissionRight.start]: 'may start',
        [PermissionRight.read]: 'follows all processes'
    };

    /**
     * Open (loads the permissions first).
     * @param {string} workflowId
     * @param {string} name
     */
    public static async open(workflowId: string, name: string): Promise<void> {
        const list = await WorkflowApi.permissions(workflowId);
        const readOnly = !Session.hasRight(Right.workflow_write);
        const dialog = new FormDialog({
            title: jQuery('<span/>').append(Html.icon('fa-user-lock'), ' Permissions: ', Html.text(name)),
            size: ModalDialogType2.large,
            readOnly: readOnly
        });
        const body = dialog.getBody();

        jQuery('<p class="form-text mt-0"/>').text(
            'Who may start this workflow on the home page (with the start form of its Start entry), and who follows all of ' +
            'its processes there. Users with process control may start every workflow. Permissions are not versioned: ' +
            'saving applies at once.'
        ).appendTo(body);

        const table = jQuery('<table class="table table-sm align-middle mb-2"/>').appendTo(body);
        const head = jQuery('<tr/>').appendTo(jQuery('<thead/>').appendTo(table));

        for (const h of ['Right', 'For', 'Name', '']) {
            jQuery('<th class="small fw-normal text-body-secondary"/>').text(h).appendTo(head);
        }

        const rows = jQuery('<tbody/>').appendTo(table);
        const empty = jQuery('<div class="text-body-secondary small mb-2"/>').text('No permissions: only users with process control may start it.').appendTo(body);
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
            const right = select(WorkflowPermissionDialog.RIGHTS, p.right);
            const kind = select({[PermissionKind.user]: 'user', [PermissionKind.group]: 'group', [PermissionKind.role]: 'role'}, p.kind);
            const value = jQuery('<input type="text" class="form-control form-control-sm"/>').val(p.value).prop('readonly', readOnly);
            const placeholder = (): void => {
                const k = `${kind.val()}`;

                value.attr('placeholder', k === PermissionKind.role ? 'user, viewer, …' : `${k} name`);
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
                jQuery('<button type="button" class="btn btn-sm btn-link px-1 text-danger" title="Remove"/>').append(Html.icon('fa-trash')).appendTo(actions).on('click', (): void => {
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
            jQuery('<button type="button" class="btn btn-sm btn-outline-primary"/>').append(Html.icon('fa-plus'), ' Add').appendTo(body).on('click', (): void => {
                add({kind: PermissionKind.role, value: Role.user, right: PermissionRight.start});
                refresh();
            });
        }

        dialog.setOnSave(async(): Promise<boolean> => {
            const result = rows.children().toArray().map((tr: HTMLElement): WorkflowPermission => (jQuery(tr).data('read') as () => WorkflowPermission)());
            const missing = result.find((p: WorkflowPermission): boolean => p.value === '');

            if (missing !== undefined) {
                throw new Error(`A ${missing.kind} name is missing.`);
            }

            await WorkflowApi.savePermissions(workflowId, result);
            Toast.success('Permissions saved');

            return true;
        });

        dialog.open();
    }

}