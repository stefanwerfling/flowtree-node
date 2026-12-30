import type {MigrationInterface, QueryRunner} from 'typeorm';

/**
 * Tables user_group and user_group_member.
 */
export class CreateTableUserGroup1767000000009 implements MigrationInterface {

    public name = 'CreateTableUserGroup1767000000009';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            'CREATE TABLE IF NOT EXISTS `user_group` (' +
            '  `id` varchar(36) NOT NULL,' +
            '  `name` varchar(128) NOT NULL,' +
            '  `description` varchar(255) NOT NULL DEFAULT \'\',' +
            '  `created` bigint NOT NULL,' +
            '  PRIMARY KEY (`id`),' +
            '  UNIQUE KEY `uniq_user_group_name` (`name`)' +
            ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
        );

        await queryRunner.query(
            'CREATE TABLE IF NOT EXISTS `user_group_member` (' +
            '  `group_id` varchar(36) NOT NULL,' +
            '  `user_id` varchar(36) NOT NULL,' +
            '  PRIMARY KEY (`group_id`, `user_id`),' +
            '  KEY `idx_user_group_member_user` (`user_id`)' +
            ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.dropTable('user_group_member', true);
        await queryRunner.dropTable('user_group', true);
    }

}