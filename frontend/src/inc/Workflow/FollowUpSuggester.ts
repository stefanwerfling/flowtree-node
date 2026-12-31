// New: suggestions on a free port (U7 of flowtree docs/ui-roadmap.md)
import type {FollowUp} from 'flowtree-node-schemas';

/**
 * FollowUpSuggester - which entry types to offer first on a free port: what follows this port of this type in the
 * stored workflows, then what follows a port of this name, then defaults by the port name.
 */
export class FollowUpSuggester {

    /**
     * Defaults of ports that end a branch (error, timeout, empty list).
     */
    public static readonly END_PORTS: readonly string[] = ['error', 'timeout', 'empty', 'no', 'false'];

    /**
     * Statistics.
     * @protected
     */
    protected _stats: FollowUp[];

    /**
     * Constructor.
     * @param {FollowUp[]} stats
     */
    public constructor(stats: FollowUp[]) {
        this._stats = stats;
    }

    /**
     * Suggested types, best first.
     * @param {string} type entry type at the port
     * @param {string} port port name
     * @param {'in'|'out'} dir out: what follows the port, in: what comes before an input
     * @param {string[]} allowed types that fit the port
     * @param {number} limit
     * @returns {string[]}
     */
    public suggest(type: string, port: string, dir: 'in' | 'out', allowed: string[], limit: number = 4): string[] {
        const fits = new Set(allowed);
        const result: string[] = [];
        const add = (candidate: string): void => {
            if (fits.has(candidate) && !result.includes(candidate) && result.length < limit) {
                result.push(candidate);
            }
        };

        if (dir === 'out') {
            this._ranked((f: FollowUp): boolean => f.from === type && f.port === port, (f: FollowUp): string => f.to).forEach(add);
            this._ranked((f: FollowUp): boolean => f.port === port, (f: FollowUp): string => f.to).forEach(add);
            this._ranked((f: FollowUp): boolean => f.from === type, (f: FollowUp): string => f.to).forEach(add);

            const defaults = FollowUpSuggester.END_PORTS.includes(port) ? ['End', 'Set', 'UserTask'] : ['Condition', 'Set', 'UserTask', 'End'];

            defaults.forEach(add);
        } else {
            this._ranked((f: FollowUp): boolean => f.to === type, (f: FollowUp): string => f.from).forEach(add);
            ['Start', 'Set', 'Condition'].forEach(add);
        }

        return result;
    }

    /**
     * Types of matching statistics, most frequent first.
     * @param {(f: FollowUp) => boolean} match
     * @param {(f: FollowUp) => string} pick
     * @returns {string[]}
     * @protected
     */
    protected _ranked(match: (f: FollowUp) => boolean, pick: (f: FollowUp) => string): string[] {
        const counts = new Map<string, number>();

        for (const f of this._stats) {
            if (match(f)) {
                counts.set(pick(f), (counts.get(pick(f)) ?? 0) + f.count);
            }
        }

        return [...counts.entries()].sort((a, b): number => b[1] - a[1]).map(([t]): string => t);
    }

}