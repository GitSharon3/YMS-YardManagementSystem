using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

using Yms.Infrastructure.Data;

#nullable disable

namespace Yms.Infrastructure.Migrations;

[DbContext(typeof(YmsDbContext))]
[Migration("20260116123000_AddAppointmentGateName")]
public partial class AddAppointmentGateName : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql(@"
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'Appointments' AND column_name = 'GateName'
    ) THEN
        ALTER TABLE ""Appointments"" ADD COLUMN ""GateName"" character varying(80) NULL;
    END IF;
END $$;
");
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql(@"
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'Appointments' AND column_name = 'GateName'
    ) THEN
        ALTER TABLE ""Appointments"" DROP COLUMN ""GateName"";
    END IF;
END $$;
");
    }
}
