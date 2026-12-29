/**
 * Debounced call: many triggers within the delay run the function once.
 */
export class Debounce {

    /**
     * Timer.
     * @protected
     */
    protected _timer: number | null = null;

    /**
     * Constructor.
     * @param {Function} fn
     * @param {number} delay ms
     */
    public constructor(protected readonly _fn: () => void, protected readonly _delay: number) {
    }

    /**
     * Trigger.
     */
    public trigger(): void {
        this.cancel();
        this._timer = window.setTimeout((): void => {
            this._timer = null;
            this._fn();
        }, this._delay);
    }

    /**
     * Cancel a pending call.
     */
    public cancel(): void {
        if (this._timer !== null) {
            window.clearTimeout(this._timer);
            this._timer = null;
        }
    }

}