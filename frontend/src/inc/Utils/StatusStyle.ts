import {BadgeType2} from 'bambooo';
import {ProcessStatus} from '@stefanwerfling/flowtree/schemas';

/**
 * Badge styles of process states.
 */
export class StatusStyle {

    /**
     * Badge type of a process status.
     * @param {string} status
     * @returns {BadgeType2}
     */
    public static process(status: string): BadgeType2 {
        switch (status) {
            case ProcessStatus.running:
                return BadgeType2.primary;

            case ProcessStatus.waiting:
                return BadgeType2.warning;

            case ProcessStatus.ended:
                return BadgeType2.success;

            case ProcessStatus.failed:
                return BadgeType2.danger;

            case ProcessStatus.aborted:
                return BadgeType2.dark;
        }

        return BadgeType2.secondary;
    }

}