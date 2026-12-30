import type {MigrationInterface, QueryRunner} from 'typeorm';

/**
 * Tables task (index of the user tasks of waiting tokens, kept for the audit) and task_candidate.
 */
export class CreateTableTask1767000000010 implements MigrationInterface {

    public name = 'CreateTableTask1767000000010';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            'CREATE TABLE IF NOT EXISTS `task` (' +
            '  `id` varchar(36) NOT NULL,' +
            '  `process_id` varchar(64) NOT NULL,' +
            '  `token_id` varchar(64) NOT NULL,' +
            '  `entry_id` varchar(128) NOT NULL,' +
            '  `workflow_id` varchar(128) NOT NULL,' +
            '  `tenant` varchar(128) NULL,' +
            '  `title` varchar(255) NOT NULL,' +
            '  `priority` varchar(8) NOT NULL,' +
            '  `due` bigint NULL,' +
            '  `created` bigint NOT NULL,' +
            '  `status` varchar(16) NOT NULL,' +
            '  `claimed_by` varchar(36) NULL,' +
            '  `claimed_at` bigint NULL,' +
            '  `completed_by` varchar(36) NULL,' +
            '  `completed_at` bigint NULL,' +
            '  `outcome` varchar(64) NULL,' +
            '  `updated` bigint NOT NULL,' +
            '  PRIMARY KEY (`id`),' +
            '  UNIQUE KEY `uniq_task_token` (`process_id`, `token_id`, `created`),' +
            '  KEY `idx_task_status` (`status`),' +
            '  KEY `idx_task_claimed` (`claimed_by`),' +
            '  KEY `idx_task_due` (`due`),' +
            '  KEY `idx_task_workflow` (`workflow_id`)' +
            ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
        );

        await queryRunner.query(
            'CREATE TABLE IF NOT EXISTS `task_candidate` (' +
            '  `task_id` varchar(36) NOT NULL,' +
            '  `kind` varchar(8) NOT NULL,' +
            '  `value` varchar(128) NOT NULL,' +
            '  PRIMARY KEY (`task_id`, `kind`, `value`),' +
            '  KEY `idx_task_candidate_value` (`kind`, `value`)' +
            ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.dropTable('task_candidate', true);
        await queryRunner.dropTable('task', true);
    }

}