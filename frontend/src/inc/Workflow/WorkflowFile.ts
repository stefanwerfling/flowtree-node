// New: workflow definitions as JSON files (export from the editor, import into a new workflow)
import {SchemaWorkflowDefinition, type WorkflowDefinition} from '@stefanwerfling/flowtree/schemas';
import {SchemaCompiler, type SchemaErrors} from 'vts';
import {I18n} from '../I18n/I18n';

/**
 * WorkflowFile - download a definition as <id>-v<version>.json and read one back from a file picked by the user
 * (checked against the definition schema; the server compiles it on save).
 */
export class WorkflowFile {

    /**
     * Download a definition.
     * @param {WorkflowDefinition} definition
     */
    public static download(definition: WorkflowDefinition): void {
        const blob = new Blob([JSON.stringify(definition, null, 2)], {type: 'application/json'});
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');

        link.href = url;
        link.download = `${WorkflowFile.fileName(definition.id)}-v${definition.version}.json`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout((): void => URL.revokeObjectURL(url), 1000);
    }

    /**
     * File name part of a workflow id (":" and other characters not allowed in file names become "_").
     * @param {string} id
     * @returns {string}
     */
    public static fileName(id: string): string {
        return id.replace(/[^A-Za-z0-9_.-]/gu, '_');
    }

    /**
     * Parse and check the text of a definition file.
     * @param {string} text
     * @returns {WorkflowDefinition}
     * @throws {Error} no JSON or not a workflow definition (format 2)
     */
    public static parse(text: string): WorkflowDefinition {
        let value: unknown;

        try {
            value = JSON.parse(text);
        } catch {
            throw new Error(I18n.t('The file is no JSON.'));
        }

        const errors: SchemaErrors = [];

        if (!SchemaCompiler.validate(SchemaWorkflowDefinition, value, errors)) {
            throw new Error(I18n.t('The file is no workflow definition (format 2): %s', WorkflowFile._messages(errors).slice(0, 3).join('; ')));
        }

        return value as WorkflowDefinition;
    }

    /**
     * Let the user pick a .json file and read the definition in it.
     * @returns {Promise<WorkflowDefinition|null>} null: nothing picked
     */
    public static pick(): Promise<WorkflowDefinition | null> {
        return new Promise<WorkflowDefinition | null>((resolve, reject): void => {
            const input = jQuery('<input type="file" accept=".json,application/json" class="d-none"/>').appendTo(document.body);

            input.on('change', (): void => {
                const file = (input[0] as HTMLInputElement).files?.[0];

                input.remove();

                if (file === undefined) {
                    resolve(null);
                    return;
                }

                file.text().then((text: string): void => {
                    resolve(WorkflowFile.parse(text));
                }).catch(reject);
            });

            input.trigger('click');
        });
    }

    /**
     * Flat messages of schema errors ("path: message").
     * @param {SchemaErrors} errors
     * @param {string} path
     * @returns {string[]}
     * @protected
     */
    protected static _messages(errors: SchemaErrors, path: string = ''): string[] {
        const result: string[] = [];

        for (const error of errors) {
            if (typeof error === 'string') {
                result.push(path === '' ? error : `${path}: ${error}`);
            } else {
                for (const [key, sub] of Object.entries(error)) {
                    result.push(...WorkflowFile._messages(sub, path === '' ? key : `${path}.${key}`));
                }
            }
        }

        return result;
    }

}