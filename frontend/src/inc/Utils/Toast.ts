import Swal from 'sweetalert2';
import {ErrorText} from './ErrorText';

/**
 * Toast messages (sweetalert2, as bambooo's BasePage uses it).
 */
export class Toast {

    /**
     * Toast mixin.
     * @protected
     */
    protected static _toast: typeof Swal | null = null;

    /**
     * Success toast.
     * @param {string} message
     */
    public static success(message: string): void {
        Toast._get().fire({icon: 'success', title: message}).then();
    }

    /**
     * Info toast.
     * @param {string} message
     */
    public static info(message: string): void {
        Toast._get().fire({icon: 'info', title: message}).then();
    }

    /**
     * Warning toast.
     * @param {string} message
     */
    public static warning(message: string): void {
        Toast._get().fire({icon: 'warning', title: message, timer: 6000}).then();
    }

    /**
     * Error toast (message of an error).
     * @param {unknown} e
     */
    public static error(e: unknown): void {
        console.error(e);
        Toast._get().fire({icon: 'error', title: ErrorText.of(e), timer: 8000}).then();
    }

    /**
     * Mixin.
     * @returns {typeof Swal}
     * @protected
     */
    protected static _get(): typeof Swal {
        if (Toast._toast === null) {
            Toast._toast = Swal.mixin({
                toast: true,
                position: 'top-end',
                showConfirmButton: false,
                timer: 3000
            });
        }

        return Toast._toast;
    }

}