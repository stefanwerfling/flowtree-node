import {I18n} from '../I18n/I18n';

/**
 * Formatting of dates and durations.
 */
export class Format {

    /**
     * Unix ms as local date time.
     * @param {number|null|undefined} ms
     * @returns {string}
     */
    public static dateTime(ms: number | null | undefined): string {
        if (ms === null || ms === undefined || ms <= 0) {
            return '-';
        }

        return new Date(ms).toLocaleString(I18n.locale());
    }

    /**
     * Unix ms as local time with milliseconds (e.g. 21:46:02.123).
     * @param {number} ms
     * @returns {string}
     */
    public static timeMs(ms: number): string {
        const date = new Date(ms);

        return `${date.toLocaleTimeString(I18n.locale())}.${String(date.getMilliseconds()).padStart(3, '0')}`;
    }

    /**
     * Unix ms as a compact local date time for table cells: the time today, day + month + time this year,
     * the date in other years. The full date time is the title.
     * @param {number|null|undefined} ms
     * @returns {JQuery|null}
     */
    public static dateTimeShort(ms: number | null | undefined): JQuery | null {
        if (ms === null || ms === undefined || ms <= 0) {
            return null;
        }

        const date = new Date(ms);
        const now = new Date();
        let text: string;

        if (date.toDateString() === now.toDateString()) {
            text = date.toLocaleTimeString(I18n.locale());
        } else if (date.getFullYear() === now.getFullYear()) {
            text = `${date.toLocaleDateString(I18n.locale(), {day: '2-digit', month: '2-digit'})} ${date.toLocaleTimeString(I18n.locale(), {hour: '2-digit', minute: '2-digit'})}`;
        } else {
            text = date.toLocaleDateString(I18n.locale());
        }

        return jQuery('<span/>').text(text).attr('title', date.toLocaleString(I18n.locale()));
    }

    /**
     * Seconds as a short duration (e.g. 2d 3h 4m).
     * @param {number} seconds
     * @returns {string}
     */
    public static duration(seconds: number): string {
        let rest = Math.max(0, Math.floor(seconds));
        const days = Math.floor(rest / 86400);
        rest -= days * 86400;
        const hours = Math.floor(rest / 3600);
        rest -= hours * 3600;
        const minutes = Math.floor(rest / 60);
        const secs = rest - (minutes * 60);
        const parts: string[] = [];

        if (days > 0) {
            parts.push(`${days}d`);
        }

        if (hours > 0) {
            parts.push(`${hours}h`);
        }

        if (minutes > 0) {
            parts.push(`${minutes}m`);
        }

        if (parts.length === 0 || secs > 0) {
            parts.push(`${secs}s`);
        }

        return parts.join(' ');
    }

    /**
     * Milliseconds as a short duration.
     * @param {number} ms
     * @returns {string}
     */
    public static ms(ms: number): string {
        if (ms < 1000) {
            return `${Math.round(ms)} ms`;
        }

        return Format.duration(ms / 1000);
    }

}