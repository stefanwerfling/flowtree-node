import {ButtonClass2, ButtonDefault2, ModalDialogType2, Select2, type SelectOption2, Textarea2} from 'bambooo';
import type {ProcessAdoptRequest, WorkflowVersion} from 'flowtree-node-schemas';
import {Process as ProcessApi} from '../Api/Process';
import {FormDialog} from '../Dialogs/FormDialog';
import {Html} from '../Utils/Html';
import {JsonText} from '../Utils/JsonText';
import {Toast} from '../Utils/Toast';
import {I18n} from '../I18n/I18n';

/**
 * Adopt another definition version for a process: check first (report), then apply.
 */
export class AdoptDialog {

    /**
     * Open.
     * @param {string} processId
     * @param {number} current version of the process
     * @param {WorkflowVersion[]} versions
     * @param {Function} onDone
     */
    public static open(processId: string, current: number, versions: WorkflowVersion[], onDone: () => void): void {
        const dialog = new FormDialog({title: Html.text(I18n.t('Adopt a version: process %s', processId)), size: ModalDialogType2.large, saveTitle: I18n.t('Apply')});
        const options = [...versions].sort((a, b): number => b.version - a.version).map((v: WorkflowVersion): SelectOption2 => ({
            key: `${v.version}`,
            value: `v${v.version}${v.version === current ? ` (${I18n.t('current')})` : ''}`
        }));

        const version = new Select2({values: options});
        const latest = options.length > 0 ? options[0].key : `${current}`;
        version.setSelectedValue(latest);

        const mapping = new Textarea2({rows: 4, value: '', class: 'ft-mono', placeholder: '{"oldEntryId": "newEntryId"}'});
        const report = jQuery('<div/>');

        dialog.addGroup(I18n.t('Target version'), version);
        dialog.addGroup(I18n.t('Entry mapping (JSON, optional)'), mapping, I18n.t('Old entry id -> new entry id, for entries a token is on that do not exist in the target version.'));

        const request = (check: boolean): ProcessAdoptRequest => {
            const result: ProcessAdoptRequest = {id: processId, version: Number(version.getSelectedValue()), check: check};
            const map = JsonText.parseObject(mapping.getValue(), 'mapping');

            if (Object.keys(map).length > 0) {
                const typed: Record<string, string> = {};

                for (const [from, to] of Object.entries(map)) {
                    if (typeof to !== 'string') {
                        throw new Error(I18n.t('mapping: "%s" must map to an entry id string', from));
                    }

                    typed[from] = to;
                }

                result.mapping = typed;
            }

            return result;
        };

        const showReport = (title: string, value: unknown): void => {
            const ok = JsonText.isObject(value) && value.ok === true;
            report.empty().append(
                jQuery('<div class="alert py-2"/>').addClass(ok ? 'alert-success' : 'alert-warning').text(`${title}: ${ok ? I18n.t('ok') : I18n.t('needs attention')}`),
                Html.json(value, '300px')
            );
        };

        const checkButton = new ButtonDefault2({title: I18n.t('Check'), icon: 'fa-magnifying-glass', btnClass: ButtonClass2.info});
        checkButton.setOnClickFn((): void => {
            dialog.clearError();

            (async(): Promise<void> => {
                showReport(I18n.t('Check'), await ProcessApi.adopt(request(true)));
            })().catch((e: unknown): void => {
                dialog.showError(e);
            });
        });

        dialog.addGroup('', checkButton);
        dialog.getBody().append(report);

        dialog.setOnSave(async(): Promise<boolean> => {
            const result = await ProcessApi.adopt(request(false));
            showReport(I18n.t('Applied'), result);

            if (JsonText.isObject(result) && result.ok === true) {
                Toast.success(I18n.t('Version adopted'));
                onDone();
            } else {
                Toast.warning(I18n.t('Not adopted, see the report'));
            }

            return false;
        });

        dialog.open();
    }

}