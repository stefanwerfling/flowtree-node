import type {MigrationInterface, QueryRunner} from 'typeorm';

/**
 * Table process: summary columns for the list (began, ended, run time, entries reached, first error), filled on save.
 */
export class AlterTableProcessSummary1767000000013 implements MigrationInterface {

    public name = 'AlterTableProcessSummary1767000000013';

    public async up(queryRunner: QueryRunner): Promise<void> {
        if (!await queryRunner.hasColumn('process', 'began')) {
            await queryRunner.query('ALTER TABLE `process` ADD `began` bigint NULL DEFAULT NULL AFTER `wake_at`, ' +
                'ADD `ended` bigint NULL DEFAULT NULL AFTER `began`, ' +
                'ADD `run_time` bigint NOT NULL DEFAULT 0 AFTER `ended`, ' +
                'ADD `reached` int NULL DEFAULT NULL AFTER `run_time`, ' +
                'ADD `error` varchar(512) NULL DEFAULT NULL AFTER `reached`');
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('ALTER TABLE `process` DROP COLUMN `began`, DROP COLUMN `ended`, DROP COLUMN `run_time`, DROP COLUMN `reached`, DROP COLUMN `error`');
    }

}