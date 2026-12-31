import {ButtonClass2, DialogConfirm2, ModalDialogType2} from 'bambooo';
import {I18n} from '../I18n/I18n';

/**
 * Yes/no question as a promise.
 */
export class Confirm {

    /**
     * Ask.
     * @param {string} title
     * @param {string|JQuery} message plain strings are escaped
     * @param {string} okTitle
     * @param {boolean} danger red ok button
     * @returns {Promise<boolean>}
     */
    public static async ask(title: string, message: string | JQuery, okTitle: string = I18n.t('Ok'), danger: boolean = false): Promise<boolean> {
        return new Promise<boolean>((resolve: (ok: boolean) => void): void => {
            let answered = false;
            const dialog = new DialogConfirm2({
                title: jQuery('<span/>').text(title),
                modalType: ModalDialogType2.small,
                buttonType: danger ? ButtonClass2.danger : ButtonClass2.primary,
                message: typeof message === 'string' ? jQuery('<span/>').text(message) : message,
                buttonOkTitle: okTitle,
                clickOk: (): void => {
                    answered = true;
                    resolve(true);
                    dialog.hide();
                },
                onHidden: async(): Promise<void> => {
                    if (!answered) {
                        resolve(false);
                    }

                    dialog.destroy();
                }
            });

            dialog.show();
        });
    }

}