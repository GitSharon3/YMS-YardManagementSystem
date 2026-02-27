using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

using Yms.Infrastructure.Data;

#nullable disable

namespace Yms.Infrastructure.Migrations;

[DbContext(typeof(YmsDbContext))]
[Migration("20260122121000_DropGateOperations")]
public partial class DropGateOperations : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql(@"
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'GateOperations') THEN
        DROP TABLE ""GateOperations"";
    END IF;
END $$;
");
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql(@"
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'GateOperations') THEN
        CREATE TABLE ""GateOperations"" (
            ""Id"" uuid NOT NULL,
            ""AppointmentId"" uuid NULL,
            ""VehicleId"" uuid NOT NULL,
            ""OperationType"" integer NOT NULL,
            ""FromLocation"" character varying(160) NULL,
            ""ToLocation"" character varying(160) NULL,
            ""Notes"" character varying(2000) NULL,
            ""PerformedByUserId"" uuid NOT NULL,
            ""CreatedAt"" timestamp with time zone NOT NULL,
            ""CreatedAtUtc"" timestamp with time zone NOT NULL,
            ""UpdatedAt"" timestamp with time zone NULL,
            CONSTRAINT ""PK_GateOperations"" PRIMARY KEY (""Id""),
            CONSTRAINT ""FK_GateOperations_Appointments_AppointmentId"" FOREIGN KEY (""AppointmentId"") REFERENCES ""Appointments"" (""Id"") ON DELETE SET NULL,
            CONSTRAINT ""FK_GateOperations_Vehicles_VehicleId"" FOREIGN KEY (""VehicleId"") REFERENCES ""Vehicles"" (""Id"") ON DELETE CASCADE
        );

        CREATE INDEX ""IX_GateOperations_VehicleId"" ON ""GateOperations"" (""VehicleId"");
        CREATE INDEX ""IX_GateOperations_AppointmentId"" ON ""GateOperations"" (""AppointmentId"");
        CREATE INDEX ""IX_GateOperations_OperationType"" ON ""GateOperations"" (""OperationType"");
        CREATE INDEX ""IX_GateOperations_CreatedAt"" ON ""GateOperations"" (""CreatedAt"");
    END IF;
END $$;
");
    }
}
