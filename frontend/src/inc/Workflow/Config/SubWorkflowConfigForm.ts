// New: form of SubWorkflow (flowtree E5): child workflow from the list, its outcomes as ports
import type {WorkflowSummary} from 'flowtree-node-schemas';
import {Workflow} from '../../Api/Workflow';
import {I18n} from '../../I18n/I18n';

/**
 * SubWorkflowConfigForm - the child workflow is picked from the workflow list; the outcomes of its End entries are
 * offered as checkboxes (each checked outcome becomes a port of the entry). Version, start entry and result name stay
 * plain fields.
 */
export class SubWorkflowConfigForm {

    /**
     * Entry type.
     */
    public static readonly TYPE = 'SubWorkflow';

    /**
     * Root element.
     * @protected
     */
    protected _element: JQuery;

    /**
     * Read the config.
     * @protected
     */
    protected _read: () => Record<string, unknown>;

    /**
     * Constructor.
     * @param {Record<string, unknown>} config
     * @param {boolean} readOnly
     */
    public constructor(config: Record<string, unknown>, readOnly: boolean) {
        const ro = readOnly;
        const str = (value: unknown): string => typeof value === 'string' ? value : '';
        const chosen = new Set<string>(Array.isArray(config.outcomes) ? config.outcomes.map(String) : []);
        const row = (label: string, control: JQuery, help?: string): JQuery => {
            const box = jQuery('<div class="mb-3"/>').appendTo(this._element);

            jQuery('<label class="form-label"/>').text(label).appendTo(box);
            box.append(control);

            if (help !== undefined) {
                jQuery('<div class="form-text"/>').text(help).appendTo(box);
            }

            return box;
        };

        this._element = jQuery('<div class="ft-subworkflow-form"/>');

        const workflow = jQuery('<select class="form-select"/>').prop('disabled', ro);
        const current = str(config.workflow);

        workflow.append(jQuery('<option/>').attr('value', '').text(I18n.t('Choose a workflow')));

        if (current !== '') {
            workflow.append(jQuery('<option/>').attr('value', current).text(current));
        }

        workflow.val(current);
        row(I18n.t('Workflow'), workflow);

        const version = jQuery('<input type="number" min="1" step="1" class="form-control"/>')
        .val(typeof config.version === 'number' ? String(config.version) : '')
        .attr('placeholder', I18n.t('latest'))
        .prop('readonly', ro);

        row(I18n.t('Version'), version, I18n.t('Empty: the latest version when the entry runs.'));

        const start = jQuery('<input type="text" class="form-control"/>').val(str(config.start)).attr('placeholder', I18n.t('default: the first start')).prop('readonly', ro);

        row(I18n.t('Start entry'), start);

        const as = jQuery('<input type="text" class="form-control"/>').val(str(config.as)).attr('placeholder', I18n.t('default: merged into the params')).prop('readonly', ro);

        row(I18n.t('Result name'), as);

        const outcomes = jQuery('<div/>');

        row(I18n.t('Outcomes as ports'), outcomes, I18n.t('Each checked outcome of the child (the outcome of the End it reached) gets a port of its own; other ends continue on action.'));

        let summaries: WorkflowSummary[] = [];
        const showOutcomes = (): void => {
            const known = summaries.find((s: WorkflowSummary): boolean => s.id === workflow.val())?.outcomes ?? [];
            const names = [...known, ...[...chosen].filter((o: string): boolean => !known.includes(o))];

            outcomes.empty();

            if (names.length === 0) {
                jQuery('<div class="text-body-secondary small"/>').text(I18n.t('The workflow has no End with an outcome.')).appendTo(outcomes);
                return;
            }

            for (const name of names) {
                const id = `ft-outcome-${Math.random().toString(36).slice(2)}`;
                const check = jQuery('<div class="form-check"/>').appendTo(outcomes);

                jQuery('<input type="checkbox" class="form-check-input"/>')
                .attr('id', id)
                .attr('value', name)
                .prop('checked', chosen.has(name))
                .prop('disabled', ro)
                .on('change', (e: JQuery.ChangeEvent): void => {
                    if (jQuery(e.currentTarget).prop('checked') === true) {
                        chosen.add(name);
                    } else {
                        chosen.delete(name);
                    }
                })
                .appendTo(check);

                jQuery('<label class="form-check-label"/>').attr('for', id).text(known.includes(name) ? name : `${name} (${I18n.t('not in the workflow')})`).appendTo(check);
            }
        };

        workflow.on('change', showOutcomes);
        showOutcomes();

        Workflow.list().then((list: WorkflowSummary[]): void => {
            summaries = list;
            workflow.find('option[value!=""]').remove();

            for (const s of list) {
                workflow.append(jQuery('<option/>').attr('value', s.id).text(s.name === s.id ? s.id : `${s.name} (${s.id})`));
            }

            if (current !== '' && !list.some((s: WorkflowSummary): boolean => s.id === current)) {
                workflow.append(jQuery('<option/>').attr('value', current).text(`${current} (${I18n.t('not found')})`));
            }

            workflow.val(current);
            showOutcomes();
        }).catch((): void => {
            // the current value stays selectable, outcomes are shown as configured
        });

        this._read = (): Record<string, unknown> => {
            const result: Record<string, unknown> = {workflow: String(workflow.val() ?? '')};
            const v = String(version.val() ?? '').trim();
            const s = String(start.val() ?? '').trim();
            const a = String(as.val() ?? '').trim();

            if (v !== '') {
                result.version = Number(v);
            }

            if (s !== '') {
                result.start = s;
            }

            if (a !== '') {
                result.as = a;
            }

            if (chosen.size > 0) {
                result.outcomes = [...chosen];
            }

            return result;
        };
    }

    /**
     * Root element.
     * @returns {JQuery}
     */
    public getElement(): JQuery {
        return this._element;
    }

    /**
     * Config.
     * @returns {Record<string, unknown>}
     */
    public getValue(): Record<string, unknown> {
        return this._read();
    }

}