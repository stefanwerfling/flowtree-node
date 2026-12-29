import type {MigrationInterface, QueryRunner} from 'typeorm';

/**
 * Table user.
 */
export class CreateTableUser1767000000001 implements MigrationInterface {

    public name = 'CreateTableUser1767000000001';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            'CREATE TABLE IF NOT EXISTS `user` (' +
            '  `id` varchar(36) NOT NULL,' +
            '  `username` varchar(128) NOT NULL,' +
            '  `password_hash` varchar(255) NOT NULL,' +
            '  `role` varchar(32) NOT NULL,' +
            '  `disabled` tinyint(1) NOT NULL DEFAULT 0,' +
            '  `created` bigint NOT NULL,' +
            '  PRIMARY KEY (`id`),' +
            '  UNIQUE KEY `uniq_user_username` (`username`)' +
            ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.dropTable('user', true);
    }

}