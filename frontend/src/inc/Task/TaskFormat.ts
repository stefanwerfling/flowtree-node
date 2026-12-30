import {Badge2, BadgeType2} from 'bambooo';
import {TaskStatus} from 'flowtree-node-schemas';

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
        return new Badge2({text: status, type: TaskFormat.STATUS[status] ?? BadgeType2.secondary}).getElement();
    }

    /**
     * Priority badge.
     * @param {string} priority
     * @returns {JQuery}
     */
    public static priority(priority: string): JQuery {
        return new Badge2({text: priority, type: TaskFormat.PRIORITY[priority] ?? BadgeType2.light}).getElement();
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

        const el = jQuery('<span/>').text(new Date(due).toLocaleString());

        if (TaskFormat.isOverdue(due, status)) {
            el.addClass('text-danger fw-semibold').attr('title', 'overdue');
        }

        return el;
    }

}