import type {MigrationInterface, QueryRunner} from 'typeorm';

/**
 * Table notification: messages of the Notify entry to users (bell of the UI).
 */
export class CreateTableNotification1767000000015 implements MigrationInterface {

    public name = 'CreateTableNotification1767000000015';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            'CREATE TABLE IF NOT EXISTS `notification` (' +
            '  `id` varchar(36) NOT NULL,' +
            '  `user_id` varchar(36) NOT NULL,' +
            '  `title` varchar(255) NOT NULL,' +
            '  `text` text NULL,' +
            '  `level` varchar(16) NOT NULL,' +
            '  `process_id` varchar(64) NULL DEFAULT NULL,' +
            '  `workflow_id` varchar(128) NULL DEFAULT NULL,' +
            '  `created` bigint NOT NULL,' +
            '  `read_at` bigint NULL DEFAULT NULL,' +
            '  PRIMARY KEY (`id`),' +
            '  KEY `idx_user_read` (`user_id`, `read_at`, `created`),' +
            '  KEY `idx_created` (`created`)' +
            ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.dropTable('notification', true);
    }

}