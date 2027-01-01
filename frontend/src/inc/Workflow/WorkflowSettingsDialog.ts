import {InputType2, Input2, ModalDialogType2, Select2, Switch2, Textarea2} from 'bambooo';
import {TraceMode, type WorkflowDefinition, type WorkflowLimits, type WorkflowRetention, type WorkflowSettings} from '@stefanwerfling/flowtree/schemas';
import {Process as ProcessApi} from '../Api/Process';
import {FormDialog} from '../Dialogs/FormDialog';
import {Html} from '../Utils/Html';
import {I18n} from '../I18n/I18n';

/**
 * Save handler: the changed definition head (entries/edges untouched).
 */
export type WorkflowSettingsSaveFn = (definition: WorkflowDefinition) => void;

/**
 * Workflow settings: id (only before the first save), name, description, tenant, auto adopt, limits, retention,
 * error workflow.
 */
export class WorkflowSettingsDialog {

    /**
     * Workflow ids: letters, digits, "_", "-", ".", ":".
     */
    public static readonly ID_PATTERN = /^[A-Za-z0-9_.:-]+$/u;

    /**
     * Open.
     * @param {WorkflowDefinition} definition
     * @param {boolean} idEditable
     * @param {boolean} readOnly
     * @param {WorkflowSettingsSaveFn} onSave
     */
    public static open(definition: WorkflowDefinition, idEditable: boolean, readOnly: boolean, onSave: WorkflowSettingsSaveFn): void {
        const dialog = new FormDialog({title: Html.text(I18n.t('Workflow settings')), size: ModalDialogType2.large, readOnly: readOnly, saveTitle: I18n.t('Apply')});
        const settings: WorkflowSettings = definition.settings ?? {};
        const limits: WorkflowLimits = settings.limits ?? {};
        const num = (value: number | null | undefined, placeholder: string): Input2 => new Input2({
            type: InputType2.number,
            value: value === undefined || value === null ? '' : `${value}`,
            placeholder: placeholder,
            readOnly: readOnly
        });

        const id = new Input2({value: definition.id, readOnly: readOnly || !idEditable});
        const name = new Input2({value: definition.name, readOnly: readOnly});
        const description = new Textarea2({value: definition.description ?? '', rows: 3, readOnly: readOnly});
        const tenant = new Input2({value: definition.tenant ?? '', placeholder: I18n.t('all tenants'), readOnly: readOnly});
        const autoAdopt = new Switch2({label: I18n.t('Processes follow new versions automatically'), enable: settings.autoAdopt === true, readOnly: readOnly});
        const errorWorkflow = new Input2({value: settings.errorWorkflow ?? '', placeholder: I18n.t('workflow id'), readOnly: readOnly});
        const maxSteps = num(limits.maxSteps, I18n.t('runtime default'));
        const maxRunTime = num(limits.maxRunTime, I18n.t('runtime default'));
        const maxTokens = num(limits.maxTokens, I18n.t('runtime default'));
        const deadline = num(limits.deadline, I18n.t('none'));
        const keepDays = num(settings.retention?.days, I18n.t('node default'));
        const keepFailedDays = num(settings.retention?.failedDays, I18n.t('node default'));

        // the node defaults as placeholders (workflow_read is enough; without the value the generic text stays)
        ProcessApi.retention().then((defaults): void => {
            const text = (days: number): string => I18n.t('node default: %s', days === 0 ? I18n.t('forever') : I18n.t('%d days', days));

            keepDays.setPlaceholder(text(defaults.days));
            keepFailedDays.setPlaceholder(text(defaults.failedDays));
        }).catch((): void => {
            // placeholders stay generic
        });
        const trace = new Select2({
            values: [
                {key: TraceMode.off, value: I18n.t('Off')},
                {key: TraceMode.steps, value: I18n.t('Steps (entry, ports, duration, message)')},
                {key: TraceMode.params, value: I18n.t('Steps with input and output data')}
            ],
            readOnly: readOnly
        });
        trace.setSelectedValue(settings.trace ?? TraceMode.off);

        dialog.addGroup(I18n.t('Id'), id, idEditable ? I18n.t('Stable id, can not be changed after the first save.') : undefined);
        dialog.addGroup(I18n.t('Name'), name);
        dialog.addGroup(I18n.t('Description'), description);
        dialog.addGroup(I18n.t('Tenant'), tenant);
        dialog.addGroup(I18n.t('Versions'), autoAdopt);
        dialog.addGroup(I18n.t('Error workflow'), errorWorkflow, I18n.t('Started when a process of this workflow fails.'));
        dialog.addGroup(I18n.t('Run data'), trace, I18n.t('Recorded per step and shown in the process detail (click an entry). Data may contain personal data; the newest records are kept.'));
        dialog.addGroup(I18n.t('Max steps per run'), maxSteps);
        dialog.addGroup(I18n.t('Max run time per run (ms)'), maxRunTime);
        dialog.addGroup(I18n.t('Max tokens per process'), maxTokens);
        dialog.addGroup(I18n.t('Process deadline (unix ms)'), deadline);
        dialog.addGroup(I18n.t('Keep ended processes (days)'), keepDays, I18n.t('Ended and aborted processes are deleted after these days with their sub-processes and tasks; 0 keeps them. Empty: the node default (process_days).'));
        dialog.addGroup(I18n.t('Keep failed processes (days)'), keepFailedDays, I18n.t('Failed processes can be retried until they are deleted. Empty: the node default (process_failed_days).'));

        dialog.setOnSave(async(): Promise<boolean> => {
            const read = (input: Input2, field: string): number | undefined => {
                const text = input.getValue().trim();

                if (text === '') {
                    return undefined;
                }

                const value = Number(text);

                if (Number.isNaN(value)) {
                    throw new Error(I18n.t('%s: "%s" is not a number', field, text));
                }

                return value;
            };

            const newId = id.getValue().trim();

            if (!WorkflowSettingsDialog.ID_PATTERN.test(newId)) {
                throw new Error(I18n.t('Id: letters, digits, "_", "-", ".", ":" only.'));
            }

            if (name.getValue().trim() === '') {
                throw new Error(I18n.t('Name is required.'));
            }

            const result: WorkflowDefinition = {...structuredClone(definition), id: newId, name: name.getValue().trim()};

            if (description.getValue().trim() === '') {
                delete result.description;
            } else {
                result.description = description.getValue().trim();
            }

            if (tenant.getValue().trim() === '') {
                delete result.tenant;
            } else {
                result.tenant = tenant.getValue().trim();
            }

            const newLimits: WorkflowLimits = {};
            const steps = read(maxSteps, I18n.t('Max steps'));
            const runTime = read(maxRunTime, I18n.t('Max run time'));
            const tokens = read(maxTokens, I18n.t('Max tokens'));
            const until = read(deadline, I18n.t('Deadline'));

            if (steps !== undefined) {
                newLimits.maxSteps = steps;
            }

            if (runTime !== undefined) {
                newLimits.maxRunTime = runTime;
            }

            if (tokens !== undefined) {
                newLimits.maxTokens = tokens;
            }

            if (until !== undefined) {
                newLimits.deadline = until;
            }

            const newRetention: WorkflowRetention = {};
            const days = read(keepDays, I18n.t('Keep ended processes'));
            const failedDays = read(keepFailedDays, I18n.t('Keep failed processes'));

            for (const [field, value] of [[I18n.t('Keep ended processes'), days], [I18n.t('Keep failed processes'), failedDays]] as const) {
                if (value !== undefined && (!Number.isInteger(value) || value < 0)) {
                    throw new Error(I18n.t('%s: whole days from 0', field));
                }
            }

            if (days !== undefined) {
                newRetention.days = days;
            }

            if (failedDays !== undefined) {
                newRetention.failedDays = failedDays;
            }

            const newSettings: WorkflowSettings = {};

            if (autoAdopt.isEnable()) {
                newSettings.autoAdopt = true;
            }

            if (Object.keys(newLimits).length > 0) {
                newSettings.limits = newLimits;
            }

            if (Object.keys(newRetention).length > 0) {
                newSettings.retention = newRetention;
            }

            if (errorWorkflow.getValue().trim() !== '') {
                newSettings.errorWorkflow = errorWorkflow.getValue().trim();
            }

            const traceMode = trace.getSelectedValue();

            if (traceMode === TraceMode.steps || traceMode === TraceMode.params) {
                newSettings.trace = traceMode;
            }

            if (Object.keys(newSettings).length > 0) {
                result.settings = newSettings;
            } else {
                delete result.settings;
            }

            onSave(result);

            return true;
        });

        dialog.open();
    }

}