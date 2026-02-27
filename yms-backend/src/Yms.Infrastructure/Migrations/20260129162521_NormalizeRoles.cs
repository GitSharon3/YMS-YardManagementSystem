using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Yms.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class NormalizeRoles : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(@"
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'Roles') THEN
        CREATE TABLE ""Roles"" (
            ""Id"" uuid NOT NULL,
            ""Name"" character varying(50) NOT NULL,
            ""CreatedAtUtc"" timestamp with time zone NOT NULL,
            ""UpdatedAt"" timestamp with time zone NULL,
            CONSTRAINT ""PK_Roles"" PRIMARY KEY (""Id""),
            CONSTRAINT ""AK_Roles_Name"" UNIQUE (""Name"")
        );
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'Users') THEN
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_name = 'Users' AND column_name = 'RoleId'
        ) THEN
            ALTER TABLE ""Users"" ADD COLUMN ""RoleId"" uuid;
        END IF;

        IF NOT EXISTS (
            SELECT 1 FROM pg_indexes
            WHERE schemaname = current_schema() AND indexname = 'IX_Users_RoleId'
        ) THEN
            CREATE INDEX ""IX_Users_RoleId"" ON ""Users"" (""RoleId"");
        END IF;
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'Users')
       AND EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'Roles') THEN
        IF NOT EXISTS (
            SELECT 1
            FROM information_schema.table_constraints tc
            WHERE tc.constraint_type = 'FOREIGN KEY'
              AND tc.table_name = 'Users'
              AND tc.constraint_name = 'FK_Users_Roles_RoleId'
        ) THEN
            ALTER TABLE ""Users""
            ADD CONSTRAINT ""FK_Users_Roles_RoleId"" FOREIGN KEY (""RoleId"")
            REFERENCES ""Roles"" (""Id"") ON DELETE SET NULL;
        END IF;
    END IF;
END $$;
");

            migrationBuilder.Sql(@"
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'Roles') THEN
        INSERT INTO ""Roles"" (""Id"", ""Name"", ""CreatedAtUtc"")
        SELECT '00000000-0000-0000-0000-000000000001'::uuid, 'Admin', now()
        WHERE NOT EXISTS (SELECT 1 FROM ""Roles"" WHERE ""Name"" = 'Admin');

        INSERT INTO ""Roles"" (""Id"", ""Name"", ""CreatedAtUtc"")
        SELECT '00000000-0000-0000-0000-000000000002'::uuid, 'GateOperator', now()
        WHERE NOT EXISTS (SELECT 1 FROM ""Roles"" WHERE ""Name"" = 'GateOperator');

        INSERT INTO ""Roles"" (""Id"", ""Name"", ""CreatedAtUtc"")
        SELECT '00000000-0000-0000-0000-000000000003'::uuid, 'Manager', now()
        WHERE NOT EXISTS (SELECT 1 FROM ""Roles"" WHERE ""Name"" = 'Manager');

        INSERT INTO ""Roles"" (""Id"", ""Name"", ""CreatedAtUtc"")
        SELECT '00000000-0000-0000-0000-000000000004'::uuid, 'Driver', now()
        WHERE NOT EXISTS (SELECT 1 FROM ""Roles"" WHERE ""Name"" = 'Driver');
    END IF;
END $$;
");

            migrationBuilder.Sql(@"
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'Users' AND column_name = 'Role')
       AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'Users' AND column_name = 'RoleId')
       AND EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'Roles') THEN
        UPDATE ""Users"" u
        SET ""RoleId"" = r.""Id""
        FROM ""Roles"" r
        WHERE u.""RoleId"" IS NULL
          AND trim(coalesce(u.""Role"", '')) <> ''
          AND lower(r.""Name"") = lower(trim(u.""Role""));
    END IF;
END $$;
");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(@"
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.table_constraints tc
        WHERE tc.constraint_type = 'FOREIGN KEY'
          AND tc.table_name = 'Users'
          AND tc.constraint_name = 'FK_Users_Roles_RoleId'
    ) THEN
        ALTER TABLE ""Users"" DROP CONSTRAINT ""FK_Users_Roles_RoleId"";
    END IF;

    IF EXISTS (
        SELECT 1 FROM pg_indexes
        WHERE schemaname = current_schema() AND indexname = 'IX_Users_RoleId'
    ) THEN
        DROP INDEX ""IX_Users_RoleId"";
    END IF;

    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'Users' AND column_name = 'RoleId'
    ) THEN
        ALTER TABLE ""Users"" DROP COLUMN ""RoleId"";
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'Roles') THEN
        DROP TABLE ""Roles"";
    END IF;
END $$;
");
        }
    }
}
