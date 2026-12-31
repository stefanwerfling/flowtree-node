import {type FormFieldError2, FormDialog2, type FormFieldSpec2} from 'bambooo';
import type {StartableWorkflow} from 'flowtree-node-schemas';
import {Start as StartApi} from '../Api/Start';
import {Html} from '../Utils/Html';

/**
 * Start a workflow from the home page: the start form of its `Start` entry (bambooo FormDialog), checked again by the
 * server; field errors come back to the form. Without a form it asks for a confirmation.
 */
export class StartDialog {

    /**
     * Open; resolves with the process id, or null when closed.
     * @param {StartableWorkflow} item
     * @returns {Promise<string|null>}
     */
    public static async open(item: StartableWorkflow): Promise<string | null> {
        let processId: string | null = null;
        const fields = (item.form?.fields ?? []) as FormFieldSpec2[];
        const intro = [item.intro ?? item.description ?? '', fields.length === 0 ? 'Start this workflow now?' : ''].filter((t: string): boolean => t !== '');

        const dialog = new FormDialog2({
            title: jQuery('<span/>').append(Html.icon('fa-play'), ' ', Html.text(item.name)),
            fields: fields,
            intro: intro.join('\n\n'),
            saveTitle: 'Start',
            validate: async(values: Record<string, unknown>): Promise<FormFieldError2[]> => {
                const result = await StartApi.run({workflow: item.workflow, start: item.start, values: values});

                if (!result.ok) {
                    return result.errors;
                }

                processId = result.id ?? null;

                return [];
            }
        });

        const values = await dialog.open();

        return values === null ? null : processId;
    }

}