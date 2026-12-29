import type {MigrationInterface, QueryRunner} from 'typeorm';

/**
 * Table process.
 */
export class CreateTableProcess1767000000003 implements MigrationInterface {

    public name = 'CreateTableProcess1767000000003';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            'CREATE TABLE IF NOT EXISTS `process` (' +
            '  `id` varchar(64) NOT NULL,' +
            '  `workflow_id` varchar(128) NOT NULL,' +
            '  `version` int NOT NULL,' +
            '  `status` varchar(16) NOT NULL,' +
            '  `tenant` varchar(128) NULL,' +
            '  `parent_id` varchar(64) NULL,' +
            '  `root_id` varchar(64) NULL,' +
            '  `trigger_source` varchar(128) NULL,' +
            '  `wake_at` bigint NULL,' +
            '  `revision` int NOT NULL,' +
            '  `tokens` int NOT NULL,' +
            '  `created` bigint NOT NULL,' +
            '  `updated` bigint NOT NULL,' +
            '  `state` longtext NOT NULL,' +
            '  PRIMARY KEY (`id`),' +
            '  KEY `idx_process_workflow` (`workflow_id`),' +
            '  KEY `idx_process_status` (`status`),' +
            '  KEY `idx_process_parent` (`parent_id`),' +
            '  KEY `idx_process_root` (`root_id`),' +
            '  KEY `idx_process_wake` (`wake_at`)' +
            ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.dropTable('process', true);
    }

}