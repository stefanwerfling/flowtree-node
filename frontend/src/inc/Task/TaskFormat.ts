import {Badge2, BadgeType2} from 'bambooo';
import {TaskStatus} from 'flowtree-node-schemas';
import {I18n} from '../I18n/I18n';

/**
 * Display helpers of tasks (status / priority badges, due date).
 */
export class TaskFormat {

    /**
     * States in which a task still waits for a person.
     */
    public static readonly ACTIVE: readonly string[] = [TaskStatus.open, TaskStatus.claimed];

    /**
     * Badge type per status.
     */
    public static readonly STATUS: Readonly<Record<string, BadgeType2>> = {
        [TaskStatus.open]: BadgeType2.primary,
        [TaskStatus.claimed]: BadgeType2.info,
        [TaskStatus.done]: BadgeType2.success,
        [TaskStatus.expired]: BadgeType2.warning,
        [TaskStatus.cancelled]: BadgeType2.secondary
    };

    /**
     * Badge type per priority.
     */
    public static readonly PRIORITY: Readonly<Record<string, BadgeType2>> = {
        low: BadgeType2.secondary,
        normal: BadgeType2.light,
        high: BadgeType2.danger
    };

    /**
     * Status badge.
     * @param {string} status
     * @returns {JQuery}
     */
    public static status(status: string): JQuery {
        return new Badge2({text: TaskFormat.statusLabel(status), type: TaskFormat.STATUS[status] ?? BadgeType2.secondary}).getElement();
    }

    /**
     * Label of a task status (unknown values as they are).
     * @param {string} status
     * @returns {string}
     */
    public static statusLabel(status: string): string {
        switch (status) {
            case TaskStatus.open:
                return I18n.t('open');

            case TaskStatus.claimed:
                return I18n.t('claimed');

            case TaskStatus.done:
                return I18n.t('done');

            case TaskStatus.expired:
                return I18n.t('expired');

            case TaskStatus.cancelled:
                return I18n.t('cancelled');
        }

        return status;
    }

    /**
     * Label of a task priority (unknown values as they are).
     * @param {string} priority
     * @returns {string}
     */
    public static priorityLabel(priority: string): string {
        switch (priority) {
            case 'low':
                return I18n.t('low');

            case 'normal':
                return I18n.t('normal');

            case 'high':
                return I18n.t('high');
        }

        return priority;
    }

    /**
     * Priority badge.
     * @param {string} priority
     * @returns {JQuery}
     */
    public static priority(priority: string): JQuery {
        return new Badge2({text: TaskFormat.priorityLabel(priority), type: TaskFormat.PRIORITY[priority] ?? BadgeType2.light}).getElement();
    }

    /**
     * Whether an active task is overdue.
     * @param {number|null} due
     * @param {string} status
     * @param {number} [now]
     * @returns {boolean}
     */
    public static isOverdue(due: number | null, status: string, now: number = Date.now()): boolean {
        return due !== null && due <= now && TaskFormat.ACTIVE.includes(status);
    }

    /**
     * Due date (red when an active task is overdue).
     * @param {number|null} due
     * @param {string} status
     * @returns {JQuery}
     */
    public static due(due: number | null, status: string): JQuery {
        if (due === null) {
            return jQuery('<span class="text-body-secondary"/>').text('—');
        }

        const el = jQuery('<span/>').text(new Date(due).toLocaleString(I18n.locale()));

        if (TaskFormat.isOverdue(due, status)) {
            el.addClass('text-danger fw-semibold').attr('title', I18n.t('overdue'));
        }

        return el;
    }

}