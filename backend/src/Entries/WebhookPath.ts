// New: paths of the built-in Webhook entry ("orders/:id"), moved here from the flowtree core

/**
 * WebhookPath - path of a webhook below the hook URL of its workflow: segments of letters, digits, ".", "_", "~", "-",
 * or ":name" for a value taken from the called path (route params). Matching ignores slashes at the ends; a path
 * without params wins over one with params.
 */
export class WebhookPath {

    /**
     * A fixed segment.
     */
    public static readonly SEGMENT = /^[A-Za-z0-9._~-]+$/u;

    /**
     * A param segment.
     */
    public static readonly PARAM = /^:[A-Za-z_][A-Za-z0-9_]*$/u;

    /**
     * Path without slashes at the ends and doubled slashes.
     * @param {string} path
     * @returns {string}
     */
    public static normalize(path: string): string {
        return path.split('/').filter((s: string): boolean => s !== '').join('/');
    }

    /**
     * Problem of a path (null: valid).
     * @param {string} path
     * @returns {string|null}
     */
    public static check(path: string): string | null {
        const segments = WebhookPath.normalize(path).split('/').filter((s: string): boolean => s !== '');

        if (segments.length === 0) {
            return 'enter a path, e.g. orders or orders/:id';
        }

        const names = new Set<string>();

        for (const segment of segments) {
            if (WebhookPath.PARAM.test(segment)) {
                if (names.has(segment)) {
                    return `param ${segment} is used twice`;
                }

                names.add(segment);
            } else if (!WebhookPath.SEGMENT.test(segment)) {
                return `"${segment}": letters, digits, ".", "_", "~", "-" or :name only`;
            }
        }

        return null;
    }

    /**
     * Match a called path.
     * @param {string} pattern path of the webhook
     * @param {string} path called path
     * @returns {Record<string, string>|null} route params, null: no match
     */
    public static match(pattern: string, path: string): Record<string, string> | null {
        const want = WebhookPath.normalize(pattern).split('/');
        const got = WebhookPath.normalize(path).split('/');

        if (want.length !== got.length) {
            return null;
        }

        const params: Record<string, string> = {};

        for (let i = 0; i < want.length; i++) {
            const segment = want[i];

            if (WebhookPath.PARAM.test(segment)) {
                try {
                    params[segment.slice(1)] = decodeURIComponent(got[i]);
                } catch {
                    return null;
                }
            } else if (segment.toLowerCase() !== got[i].toLowerCase()) {
                return null;
            }
        }

        return params;
    }

    /**
     * Fixed segments (more wins when several paths match).
     * @param {string} pattern
     * @returns {number}
     */
    public static fixedSegments(pattern: string): number {
        return WebhookPath.normalize(pattern).split('/').filter((s: string): boolean => !WebhookPath.PARAM.test(s)).length;
    }

}