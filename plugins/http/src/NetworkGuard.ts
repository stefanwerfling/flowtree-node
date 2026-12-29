import {lookup} from 'node:dns/promises';
import {BlockList, isIP} from 'node:net';

/**
 * NetworkGuard - refuses URLs whose host resolves to loopback, private, link-local, CGNAT, multicast or unspecified
 * addresses (SSRF protection for workflow editors). Checked before the request; DNS rebinding between check and
 * connect is not covered.
 */
export class NetworkGuard {

    protected static _blocked: BlockList | null = null;

    /**
     * Blocked ranges.
     * @returns {BlockList}
     */
    protected static _list(): BlockList {
        if (NetworkGuard._blocked === null) {
            const list = new BlockList();

            for (const [net, prefix] of [
                ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
                ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4]
            ] as const) {
                list.addSubnet(net, prefix, 'ipv4');
            }

            for (const [net, prefix] of [['::', 128], ['::1', 128], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]] as const) {
                list.addSubnet(net, prefix, 'ipv6');
            }

            NetworkGuard._blocked = list;
        }

        return NetworkGuard._blocked;
    }

    /**
     * Address is in a blocked range (IPv4-mapped IPv6 checked as IPv4).
     * @param {string} address
     * @returns {boolean}
     */
    public static isPrivate(address: string): boolean {
        const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/iu.exec(address);

        if (mapped !== null) {
            return NetworkGuard._list().check(mapped[1] ?? '', 'ipv4');
        }

        const family = isIP(address);

        if (family === 0) {
            return true;
        }

        return NetworkGuard._list().check(address, family === 4 ? 'ipv4' : 'ipv6');
    }

    /**
     * Throw when the host of the URL is private.
     * @param {URL} url
     * @throws {Error}
     */
    public static async assertPublic(url: URL): Promise<void> {
        const host = url.hostname.replace(/^\[|\]$/gu, '');
        const addresses = isIP(host) === 0 ? (await lookup(host, {all: true})).map((a: {address: string;}): string => a.address) : [host];

        if (addresses.length === 0 || addresses.some((a: string): boolean => NetworkGuard.isPrivate(a))) {
            throw new Error(`HttpRequest: ${url.hostname} is a private network address (allowPrivateNetwork is off)`);
        }
    }

}