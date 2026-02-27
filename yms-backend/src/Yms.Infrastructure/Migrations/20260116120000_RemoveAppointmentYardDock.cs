using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

using Yms.Infrastructure.Data;

#nullable disable

namespace Yms.Infrastructure.Migrations;

[DbContext(typeof(YmsDbContext))]
[Migration("20260116120000_RemoveAppointmentYardDock")]
public partial class RemoveAppointmentYardDock : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        // Drop FK constraints first (if they exist)
        migrationBuilder.Sql(@"
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.table_constraints
        WHERE constraint_name = 'FK_Appointments_Docks_DockId'
    ) THEN
        ALTER TABLE ""Appointments"" DROP CONSTRAINT ""FK_Appointments_Docks_DockId"";
    END IF;

    IF EXISTS (
        SELECT 1
        FROM information_schema.table_constraints
        WHERE constraint_name = 'FK_Appointments_Yards_YardId'
    ) THEN
        ALTER TABLE ""Appointments"" DROP CONSTRAINT ""FK_Appointments_Yards_YardId"";
    END IF;
END $$;
");

        // Drop indexes (if they exist)
        migrationBuilder.Sql(@"
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_indexes
        WHERE schemaname = current_schema() AND indexname = 'IX_Appointments_DockId'
    ) THEN
        DROP INDEX ""IX_Appointments_DockId"";
    END IF;

    IF EXISTS (
        SELECT 1 FROM pg_indexes
        WHERE schemaname = current_schema() AND indexname = 'IX_Appointments_YardId'
    ) THEN
        DROP INDEX ""IX_Appointments_YardId"";
    END IF;
END $$;
");

        // Drop columns (if they exist)
        migrationBuilder.Sql(@"
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'Appointments' AND column_name = 'DockId'
    ) THEN
        ALTER TABLE ""Appointments"" DROP COLUMN ""DockId"";
    END IF;

    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'Appointments' AND column_name = 'YardId'
    ) THEN
        ALTER TABLE ""Appointments"" DROP COLUMN ""YardId"";
    END IF;
END $$;
");
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        // Best-effort rollback: re-add columns and indexes/FKs.
        // NOTE: We cannot safely recreate original values. These will be empty.
        migrationBuilder.Sql(@"
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'Appointments' AND column_name = 'YardId'
    ) THEN
        ALTER TABLE ""Appointments"" ADD COLUMN ""YardId"" uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'Appointments' AND column_name = 'DockId'
    ) THEN
        ALTER TABLE ""Appointments"" ADD COLUMN ""DockId"" uuid NULL;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_indexes
        WHERE schemaname = current_schema() AND indexname = 'IX_Appointments_YardId'
    ) THEN
        CREATE INDEX ""IX_Appointments_YardId"" ON ""Appointments"" (""YardId"");
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_indexes
        WHERE schemaname = current_schema() AND indexname = 'IX_Appointments_DockId'
    ) THEN
        CREATE INDEX ""IX_Appointments_DockId"" ON ""Appointments"" (""DockId"");
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.table_constraints
        WHERE constraint_name = 'FK_Appointments_Docks_DockId'
    ) THEN
        ALTER TABLE ""Appointments"" ADD CONSTRAINT ""FK_Appointments_Docks_DockId"" FOREIGN KEY (""DockId"") REFERENCES ""Docks""(""Id"") ON DELETE SET NULL;
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.table_constraints
        WHERE constraint_name = 'FK_Appointments_Yards_YardId'
    ) THEN
        ALTER TABLE ""Appointments"" ADD CONSTRAINT ""FK_Appointments_Yards_YardId"" FOREIGN KEY (""YardId"") REFERENCES ""Yards""(""Id"") ON DELETE CASCADE;
    END IF;
END $$;
");
    }
}
