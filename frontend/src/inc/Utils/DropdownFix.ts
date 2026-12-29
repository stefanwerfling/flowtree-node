/**
 * Row menus (Bootstrap dropdowns) inside a scrolling table container get clipped. Before Bootstrap creates
 * the dropdown on the first click, switch its Popper to strategy fixed (positioned to the viewport).
 */
export class DropdownFix {

    /**
     * Installed.
     * @protected
     */
    protected static _installed: boolean = false;

    /**
     * Install once (window capture phase runs before Bootstrap's document handlers).
     */
    public static install(): void {
        if (DropdownFix._installed) {
            return;
        }

        DropdownFix._installed = true;

        const prepare = (target: EventTarget | null): void => {
            if (!(target instanceof Element)) {
                return;
            }

            const toggle = target.closest('[data-bs-toggle="dropdown"]');

            if (toggle !== null && !toggle.hasAttribute('data-bs-popper-config') && toggle.closest('.table-responsive, .table-wrapper') !== null) {
                toggle.setAttribute('data-bs-popper-config', '{"strategy":"fixed"}');
            }
        };

        window.addEventListener('click', (event: MouseEvent): void => {
            prepare(event.target);
        }, true);

        window.addEventListener('keydown', (event: KeyboardEvent): void => {
            prepare(event.target);
        }, true);
    }

}