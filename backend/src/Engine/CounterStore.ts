// New: store of the SharedCounter entry (table counter)
import {DBHelper} from '@stefanwerfling/figtree';
import type {EntityManager} from 'typeorm';
import {CounterEntity} from '../Db/Entities/CounterEntity.js';

/**
 * Counters shared by processes (SharedCounter; replaced in tests).
 */
export type SharedCounters = {

    /**
     * Count and give the new value.
     * @param {string} tenant '' = without tenant
     * @param {string} name
     * @param {number} step
     * @param {number} start
     * @param {boolean} reset
     * @returns {Promise<number>}
     */
    count(tenant: string, name: string, step: number, start: number, reset: boolean): Promise<number>;
};

/**
 * CounterStore - SharedCounter on MariaDB: one row per tenant and name, counted in a transaction with the row locked
 * (SELECT ... FOR UPDATE), so parallel processes on all nodes of the cluster get distinct values.
 */
export class CounterStore implements SharedCounters {

    public async count(tenant: string, name: string, step: number, start: number, reset: boolean): Promise<number> {
        const source = await DBHelper.getDataSource();

        return source.transaction(async(manager: EntityManager): Promise<number> => {
            await manager.query('INSERT IGNORE INTO `counter` (`tenant`, `name`, `value`, `updated`) VALUES (?, ?, ?, ?)', [tenant, name, start, 0]);

            // a new row holds start: the first run gives start + step
            const rows = await manager.query('SELECT `value` FROM `counter` WHERE `tenant` = ? AND `name` = ? FOR UPDATE', [tenant, name]) as {value: number;}[];
            const before = Number(rows[0]?.value ?? start);
            const value = reset ? start : before + step;

            await manager.update(CounterEntity, {tenant: tenant, name: name}, {value: value, updated: Date.now()});

            return value;
        });
    }

}