import {Input2, ModalDialogType2, Select2, type SelectOption2, Textarea2} from 'bambooo';
import type {WorkflowDefinition} from '@stefanwerfling/flowtree/schemas';
import type {ProcessStartRequest, WorkflowVersion} from 'flowtree-node-schemas';
import {Process as ProcessApi} from '../Api/Process';
import {FormDialog} from '../Dialogs/FormDialog';
import {Html} from '../Utils/Html';
import {JsonText} from '../Utils/JsonText';
import {Toast} from '../Utils/Toast';
import type {EntryTypeCatalog} from './EntryTypeCatalog';
import {I18n} from '../I18n/I18n';

/**
 * Called with the id of the started process.
 */
export type StartProcessDoneFn = (processId: string) => void;

/**
 * Start a process: version, start entry, tenant, params (JSON object).
 */
export class StartProcessDialog {

    /**
     * Open.
     * @param {string} workflowId
     * @param {WorkflowVersion[]} versions
     * @param {WorkflowDefinition|null} definition definition shown (start entries)
     * @param {EntryTypeCatalog|null} catalog
     * @param {StartProcessDoneFn} onDone
     */
    public static open(
        workflowId: string,
        versions: WorkflowVersion[],
        definition: WorkflowDefinition | null,
        catalog: EntryTypeCatalog | null,
        onDone: StartProcessDoneFn
    ): void {
        const dialog = new FormDialog({title: jQuery('<span/>').append(Html.icon('fa-play'), ' ', Html.text(I18n.t('Start process: %s', workflowId))), size: ModalDialogType2.large, saveTitle: I18n.t('Start')});

        const versionOptions: SelectOption2[] = [{key: '', value: I18n.t('latest')}];

        for (const v of [...versions].sort((a, b): number => b.version - a.version)) {
            versionOptions.push({key: `${v.version}`, value: `v${v.version}`});
        }

        const version = new Select2({values: versionOptions});
        version.setSelectedValue(definition === null ? '' : `${definition.version}`);

        const startOptions: SelectOption2[] = [{key: '', value: I18n.t('first start entry')}];

        for (const entry of definition?.entries ?? []) {
            if (catalog?.isStart(entry.type) === true) {
                startOptions.push({key: entry.id, value: `${entry.name ?? entry.type} (${entry.id})`});
            }
        }

        const start = new Select2({values: startOptions});
        start.setSelectedValue('');

        const tenant = new Input2({value: definition?.tenant ?? '', placeholder: I18n.t('none')});
        const params = new Textarea2({rows: 8, value: '{\n}', class: 'ft-mono'});

        dialog.addGroup(I18n.t('Version'), version);
        dialog.addGroup(I18n.t('Start entry'), start, I18n.t('Start entries of the version shown in the editor.'));
        dialog.addGroup(I18n.t('Tenant'), tenant);
        dialog.addGroup(I18n.t('Params (JSON object)'), params);

        dialog.setOnSave(async(): Promise<boolean> => {
            const request: ProcessStartRequest = {
                workflow: workflowId,
                params: JsonText.parseObject(params.getValue(), 'params')
            };

            if (version.getSelectedValue() !== '') {
                request.version = Number(version.getSelectedValue());
            }

            if (start.getSelectedValue() !== '') {
                request.start = start.getSelectedValue();
            }

            if (tenant.getValue().trim() !== '') {
                request.tenant = tenant.getValue().trim();
            }

            const id = await ProcessApi.start(request);
            Toast.success(I18n.t('Process %s started', id));
            onDone(id);

            return true;
        });

        dialog.open();
    }

}