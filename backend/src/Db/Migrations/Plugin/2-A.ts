import type {MigrationInterface, QueryRunner} from 'typeorm';

/**
 * Table plugin: column isolated (steps in own worker threads).
 */
export class AlterTablePluginIsolated1767000000008 implements MigrationInterface {

    public name = 'AlterTablePluginIsolated1767000000008';

    public async up(queryRunner: QueryRunner): Promise<void> {
        if (!await queryRunner.hasColumn('plugin', 'isolated')) {
            await queryRunner.query('ALTER TABLE `plugin` ADD `isolated` tinyint(1) NOT NULL DEFAULT 0 AFTER `enabled`');
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.dropColumn('plugin', 'isolated');
    }

}