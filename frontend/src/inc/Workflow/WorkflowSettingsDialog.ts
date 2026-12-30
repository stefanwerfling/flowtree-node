import {InputType2, Input2, ModalDialogType2, Select2, Switch2, Textarea2} from 'bambooo';
import {TraceMode, type WorkflowDefinition, type WorkflowLimits, type WorkflowSettings} from '@stefanwerfling/flowtree/schemas';
import {FormDialog} from '../Dialogs/FormDialog';
import {Html} from '../Utils/Html';

/**
 * Save handler: the changed definition head (entries/edges untouched).
 */
export type WorkflowSettingsSaveFn = (definition: WorkflowDefinition) => void;

/**
 * Workflow settings: id (only before the first save), name, description, tenant, auto adopt, limits,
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
        const dialog = new FormDialog({title: Html.text('Workflow settings'), size: ModalDialogType2.large, readOnly: readOnly, saveTitle: 'Apply'});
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
        const tenant = new Input2({value: definition.tenant ?? '', placeholder: 'all tenants', readOnly: readOnly});
        const autoAdopt = new Switch2({label: 'Processes follow new versions automatically', enable: settings.autoAdopt === true, readOnly: readOnly});
        const errorWorkflow = new Input2({value: settings.errorWorkflow ?? '', placeholder: 'workflow id', readOnly: readOnly});
        const maxSteps = num(limits.maxSteps, 'runtime default');
        const maxRunTime = num(limits.maxRunTime, 'runtime default');
        const maxTokens = num(limits.maxTokens, 'runtime default');
        const deadline = num(limits.deadline, 'none');
        const trace = new Select2({
            values: [
                {key: TraceMode.off, value: 'Off'},
                {key: TraceMode.steps, value: 'Steps (entry, ports, duration, message)'},
                {key: TraceMode.params, value: 'Steps with input and output data'}
            ],
            readOnly: readOnly
        });
        trace.setSelectedValue(settings.trace ?? TraceMode.off);

        dialog.addGroup('Id', id, idEditable ? 'Stable id, can not be changed after the first save.' : undefined);
        dialog.addGroup('Name', name);
        dialog.addGroup('Description', description);
        dialog.addGroup('Tenant', tenant);
        dialog.addGroup('Versions', autoAdopt);
        dialog.addGroup('Error workflow', errorWorkflow, 'Started when a process of this workflow fails.');
        dialog.addGroup('Run data', trace, 'Recorded per step and shown in the process detail (click an entry). Data may contain personal data; the newest records are kept.');
        dialog.addGroup('Max steps per run', maxSteps);
        dialog.addGroup('Max run time per run (ms)', maxRunTime);
        dialog.addGroup('Max tokens per process', maxTokens);
        dialog.addGroup('Process deadline (unix ms)', deadline);

        dialog.setOnSave(async(): Promise<boolean> => {
            const read = (input: Input2, field: string): number | undefined => {
                const text = input.getValue().trim();

                if (text === '') {
                    return undefined;
                }

                const value = Number(text);

                if (Number.isNaN(value)) {
                    throw new Error(`${field}: "${text}" is not a number`);
                }

                return value;
            };

            const newId = id.getValue().trim();

            if (!WorkflowSettingsDialog.ID_PATTERN.test(newId)) {
                throw new Error('Id: letters, digits, "_", "-", ".", ":" only.');
            }

            if (name.getValue().trim() === '') {
                throw new Error('Name is required.');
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
            const steps = read(maxSteps, 'Max steps');
            const runTime = read(maxRunTime, 'Max run time');
            const tokens = read(maxTokens, 'Max tokens');
            const until = read(deadline, 'Deadline');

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

            const newSettings: WorkflowSettings = {};

            if (autoAdopt.isEnable()) {
                newSettings.autoAdopt = true;
            }

            if (Object.keys(newLimits).length > 0) {
                newSettings.limits = newLimits;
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