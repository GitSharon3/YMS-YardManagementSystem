using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

using Yms.Infrastructure.Data;

#nullable disable

namespace Yms.Infrastructure.Migrations;

[DbContext(typeof(YmsDbContext))]
[Migration("20260202133500_AddPasswordResetOtps")]
public partial class AddPasswordResetOtps : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql(@"
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'PasswordResetOtps') THEN
        CREATE TABLE ""PasswordResetOtps"" (
            ""Id"" uuid NOT NULL,
            ""Email"" character varying(254) NOT NULL,
            ""OtpHash"" bytea NOT NULL,
            ""OtpSalt"" bytea NOT NULL,
            ""ExpiresAtUtc"" timestamp with time zone NOT NULL,
            ""VerifiedAtUtc"" timestamp with time zone NULL,
            ""ConsumedAtUtc"" timestamp with time zone NULL,
            ""AttemptCount"" integer NOT NULL,
            ""CreatedAtUtc"" timestamp with time zone NOT NULL,
            ""UpdatedAt"" timestamp with time zone NULL,
            CONSTRAINT ""PK_PasswordResetOtps"" PRIMARY KEY (""Id"")
        );
    END IF;
END $$;
");

        migrationBuilder.Sql("CREATE INDEX IF NOT EXISTS \"IX_PasswordResetOtps_Email_CreatedAtUtc\" ON \"PasswordResetOtps\" (\"Email\", \"CreatedAtUtc\");");
        migrationBuilder.Sql("CREATE INDEX IF NOT EXISTS \"IX_PasswordResetOtps_Email_ConsumedAtUtc_ExpiresAtUtc\" ON \"PasswordResetOtps\" (\"Email\", \"ConsumedAtUtc\", \"ExpiresAtUtc\");");
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql(@"
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'PasswordResetOtps') THEN
        DROP TABLE ""PasswordResetOtps"";
    END IF;
END $$;
");
    }
}
