import {FormGroup2, ModalDialog2, ModalDialogType2} from 'bambooo';
import type {UiContent} from '../Types/UiContent';
import {ErrorText} from '../Utils/ErrorText';
import {I18n} from '../I18n/I18n';

/**
 * Save handler: true closes the dialog, false keeps it open; a thrown error is shown in the dialog.
 */
export type FormDialogSaveFn = () => Promise<boolean>;

/**
 * Options of a form dialog.
 */
export type FormDialogOptions = {
    title: UiContent;
    size?: ModalDialogType2;
    saveTitle?: string;
    closeTitle?: string;
    readOnly?: boolean;
    onSave?: FormDialogSaveFn;
};

/**
 * Modal dialog with form groups, an error box and save/close buttons (removed from the DOM when hidden).
 */
export class FormDialog {

    /**
     * Modal.
     * @protected
     */
    protected _modal: ModalDialog2;

    /**
     * Error box.
     * @protected
     */
    protected _error: JQuery;

    /**
     * Save handler.
     * @protected
     */
    protected _onSave: FormDialogSaveFn | null = null;

    /**
     * Constructor.
     * @param {FormDialogOptions} options
     */
    public constructor(options: FormDialogOptions) {
        this._modal = new ModalDialog2({
            title: options.title,
            modalType: options.size ?? ModalDialogType2.large,
            buttonClose: {title: options.closeTitle ?? I18n.t('Close')},
            onHidden: async(): Promise<void> => {
                this._modal.destroy();
            }
        });

        this._error = jQuery('<div class="alert alert-danger d-none ft-dialog-error" role="alert"/>').appendTo(this._modal.getBody());

        if (options.readOnly !== true) {
            this._modal.addButtonSave(options.saveTitle ?? I18n.t('Save'), true);
            this._modal.setOnSave(async(): Promise<void> => {
                await this._save();
            });
        }

        if (options.onSave !== undefined) {
            this._onSave = options.onSave;
        }
    }

    /**
     * Body element.
     * @returns {JQuery}
     */
    public getBody(): JQuery {
        return this._modal.getBody();
    }

    /**
     * Footer element (extra buttons).
     * @returns {JQuery}
     */
    public getFooter(): JQuery {
        return this._modal.getFooter();
    }

    /**
     * Append a labeled form group.
     * @param {UiContent} label
     * @param {UiContent|UiContent[]} content
     * @param {string} [help] help text under the field
     * @returns {FormGroup2}
     */
    public addGroup(label: UiContent, content: UiContent | UiContent[], help?: string): FormGroup2 {
        const group = new FormGroup2({label: label});
        const items = Array.isArray(content) ? content : [content];

        for (const item of items) {
            group.append(item);
        }

        if (help !== undefined && help !== '') {
            group.append(jQuery('<div class="form-text"/>').text(help));
        }

        group.appendTo(this._modal.getBody());

        return group;
    }

    /**
     * Set the save handler.
     * @param {FormDialogSaveFn} fn
     */
    public setOnSave(fn: FormDialogSaveFn): void {
        this._onSave = fn;
    }

    /**
     * Show an error in the dialog.
     * @param {unknown} e
     */
    public showError(e: unknown): void {
        this._error.text(typeof e === 'string' ? e : ErrorText.of(e)).removeClass('d-none');
    }

    /**
     * Hide the error box.
     */
    public clearError(): void {
        this._error.text('').addClass('d-none');
    }

    /**
     * Open.
     */
    public open(): void {
        this._modal.show();
    }

    /**
     * Close (the dialog is removed afterwards).
     */
    public close(): void {
        this._modal.hide();
    }

    /**
     * Run the save handler.
     * @protected
     */
    protected async _save(): Promise<void> {
        if (this._onSave === null) {
            this.close();
            return;
        }

        this.clearError();

        try {
            if (await this._onSave()) {
                this.close();
            }
        } catch (e) {
            this.showError(e);
        }
    }

}