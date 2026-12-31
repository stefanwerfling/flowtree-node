import type {MigrationInterface, QueryRunner} from 'typeorm';

/**
 * Table process: column started_by (user id of a start from the start page, "my processes").
 */
export class AlterTableProcessStartedBy1767000000012 implements MigrationInterface {

    public name = 'AlterTableProcessStartedBy1767000000012';

    public async up(queryRunner: QueryRunner): Promise<void> {
        if (!await queryRunner.hasColumn('process', 'started_by')) {
            await queryRunner.query('ALTER TABLE `process` ADD `started_by` varchar(36) NULL DEFAULT NULL AFTER `trigger_source`');
            await queryRunner.query('ALTER TABLE `process` ADD KEY `idx_process_started_by` (`started_by`)');
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('ALTER TABLE `process` DROP KEY `idx_process_started_by`');
        await queryRunner.dropColumn('process', 'started_by');
    }

}