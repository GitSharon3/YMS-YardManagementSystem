using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

using Yms.Infrastructure.Data;

#nullable disable

namespace Yms.Infrastructure.Migrations;

[DbContext(typeof(YmsDbContext))]
[Migration("20260122133000_AddGateOperationEvents")]
public partial class AddGateOperationEvents : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "GateOperationEvents",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                AppointmentId = table.Column<Guid>(type: "uuid", nullable: false),
                ActionType = table.Column<int>(type: "integer", nullable: false),
                Decision = table.Column<int>(type: "integer", nullable: false),
                Reason = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: true),
                Notes = table.Column<string>(type: "character varying(2000)", maxLength: 2000, nullable: true),
                ActorUserId = table.Column<Guid>(type: "uuid", nullable: false),
                ActorRole = table.Column<string>(type: "character varying(50)", maxLength: 50, nullable: false),
                GateNameSnapshot = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                OccurredAtUtc = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                CreatedAtUtc = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                UpdatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_GateOperationEvents", x => x.Id);
                table.ForeignKey(
                    name: "FK_GateOperationEvents_Appointments_AppointmentId",
                    column: x => x.AppointmentId,
                    principalTable: "Appointments",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateIndex(name: "IX_GateOperationEvents_AppointmentId", table: "GateOperationEvents", column: "AppointmentId");
        migrationBuilder.CreateIndex(name: "IX_GateOperationEvents_OccurredAtUtc", table: "GateOperationEvents", column: "OccurredAtUtc");
        migrationBuilder.CreateIndex(
            name: "IX_GateOperationEvents_AppointmentId_ActionType",
            table: "GateOperationEvents",
            columns: new[] { "AppointmentId", "ActionType" },
            unique: true);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(name: "GateOperationEvents");
    }
}
