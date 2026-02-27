using Microsoft.EntityFrameworkCore;
using Yms.Api;
using Yms.Infrastructure;
using Yms.Infrastructure.Auth;
using Yms.Infrastructure.Data;
using Yms.Infrastructure.Jobs;
using static Yms.Application.DependencyInjection;

var builder = WebApplication.CreateBuilder(args);

// Add API services (controllers, auth, swagger, cors)
builder.Services.AddApiServices(builder.Configuration);

// Add Application and Infrastructure services
builder.Services
    .AddApplication()
    .AddInfrastructure(builder.Configuration);

builder.Services.AddHostedService<AutoMissedAppointmentsService>();

var app = builder.Build();

// Configure the HTTP request pipeline.
if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

if (!app.Environment.IsDevelopment())
{
    app.UseHttpsRedirection();
}

app.UseCors("DevCors");
app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();

await using (var scope = app.Services.CreateAsyncScope())
{
    var db = scope.ServiceProvider.GetRequiredService<YmsDbContext>();
    if (app.Environment.IsDevelopment())
    {
        await db.Database.MigrateAsync(CancellationToken.None);
    }

    async Task Exec(string sql)
    {
        try
        {
            await db.Database.ExecuteSqlRawAsync(sql, CancellationToken.None);
        }
        catch (Npgsql.PostgresException ex) when (ex.SqlState == "42P01")
        {
        }
    }

    await Exec("ALTER TABLE \"Users\" ADD COLUMN IF NOT EXISTS \"UpdatedAt\" timestamp with time zone;");
    await Exec("ALTER TABLE \"Drivers\" ADD COLUMN IF NOT EXISTS \"UserId\" uuid;");
    await Exec("CREATE UNIQUE INDEX IF NOT EXISTS \"IX_Drivers_UserId\" ON \"Drivers\" (\"UserId\");");

    await Exec(@"
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'Yards') THEN
        -- Ensure only one Main Yard exists. If multiple exist, keep only the first one.
        IF (SELECT COUNT(*) FROM ""Yards"" WHERE lower(""Name"") = 'main yard') > 1 THEN
            DELETE FROM ""Yards""
            WHERE ""Id"" NOT IN (
                SELECT MIN(""Id"") 
                FROM ""Yards"" 
                WHERE lower(""Name"") = 'main yard'
            )
            AND lower(""Name"") = 'main yard';
        END IF;
        
        -- Insert Main Yard if none exists
        IF NOT EXISTS (SELECT 1 FROM ""Yards"" WHERE lower(""Name"") = 'main yard') THEN
            INSERT INTO ""Yards"" (""Id"", ""Name"", ""CreatedAtUtc"") VALUES (gen_random_uuid(), 'Main Yard', now());
        END IF;
    END IF;
END $$;
");

    // Drop audit columns from Roles table FIRST (before seeding), then seed 6 roles
    await Exec(@"
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'Roles' AND column_name = 'CreatedAtUtc') THEN
        ALTER TABLE ""Roles"" DROP COLUMN ""CreatedAtUtc"";
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'Roles' AND column_name = 'UpdatedAt') THEN
        ALTER TABLE ""Roles"" DROP COLUMN ""UpdatedAt"";
    END IF;
END $$;
");

    await Exec(@"
DO $$
DECLARE
    r RECORD;
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'Roles') THEN
        -- Deterministic roles table:
        -- Keep exactly 6 roles with normal UUIDs.
        -- 1) Detach existing references.
        IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'Users' AND column_name = 'RoleId') THEN
            UPDATE ""Users"" SET ""RoleId"" = NULL;
        END IF;

        -- 2) Recreate role rows.
        DELETE FROM ""Roles"";

        INSERT INTO ""Roles"" (""Id"", ""Name"") VALUES
            (gen_random_uuid(), 'Admin'),
            (gen_random_uuid(), 'YardManager'),
            (gen_random_uuid(), 'YardJockey'),
            (gen_random_uuid(), 'GateSecurity'),
            (gen_random_uuid(), 'Driver'),
            (gen_random_uuid(), 'ViewOnly');

        -- 3) Remap Users.RoleId from legacy Users.Role string.
        -- Normalize by trimming and removing spaces.
        IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'Users' AND column_name = 'Role')
           AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'Users' AND column_name = 'RoleId') THEN
            FOR r IN SELECT ""Id"" AS role_id, ""Name"" AS role_name FROM ""Roles"" LOOP
                UPDATE ""Users"" u
                SET ""RoleId"" = r.role_id
                WHERE u.""RoleId"" IS NULL
                  AND lower(regexp_replace(trim(coalesce(u.""Role"", '')), '\\s+', '', 'g'))
                      = lower(regexp_replace(trim(r.role_name), '\\s+', '', 'g'));
            END LOOP;
        END IF;
    END IF;
END $$;
");

    await Exec("ALTER TABLE \"Docks\" ADD COLUMN IF NOT EXISTS \"UpdatedAt\" timestamp with time zone;");

    await Exec(@"
DO $$
DECLARE
    y RECORD;
    i INTEGER;
    dock_name TEXT;
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'Yards')
       AND EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'Docks') THEN

        FOR y IN
            SELECT ""Id"" AS yard_id
            FROM ""Yards""
            WHERE lower(""Name"") = 'main yard'
        LOOP
            FOR i IN 1..10 LOOP
                dock_name := 'Dock ' || lpad(i::text, 2, '0');
                IF NOT EXISTS (
                    SELECT 1
                    FROM ""Docks""
                    WHERE ""YardId"" = y.yard_id AND lower(""Name"") = lower(dock_name)
                ) THEN
                    INSERT INTO ""Docks"" (""Id"", ""YardId"", ""Name"", ""Status"", ""CreatedAtUtc"")
                    VALUES (gen_random_uuid(), y.yard_id, dock_name, 1, now());
                END IF;
            END LOOP;
        END LOOP;
    END IF;
END $$;
");

    await Exec(@"
DO $$
DECLARE
    y RECORD;
    row_letter TEXT;
    slot_num INTEGER;
    section_name TEXT;
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'Yards')
       AND EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'YardSections') THEN

        FOR y IN
            SELECT ""Id"" AS yard_id
            FROM ""Yards""
            WHERE lower(""Name"") = 'main yard'
        LOOP
            FOREACH row_letter IN ARRAY ARRAY['A','B','C'] LOOP
                FOR slot_num IN 1..10 LOOP
                    section_name := row_letter || '-' || lpad(slot_num::text, 2, '0');
                    IF NOT EXISTS (
                        SELECT 1
                        FROM ""YardSections""
                        WHERE ""YardId"" = y.yard_id AND lower(""Name"") = lower(section_name)
                    ) THEN
                        INSERT INTO ""YardSections"" (""Id"", ""YardId"", ""Name"", ""Capacity"", ""CreatedAtUtc"")
                        VALUES (gen_random_uuid(), y.yard_id, section_name, 1, now());
                    END IF;
                END LOOP;
            END LOOP;
        END LOOP;
    END IF;
END $$;
");

    await Exec(
        "CREATE TABLE IF NOT EXISTS \"VehicleAuditLogs\" (" +
        "\"Id\" uuid NOT NULL," +
        "\"VehicleId\" uuid NOT NULL," +
        "\"ActorUserId\" uuid NOT NULL," +
        "\"ActorRole\" varchar(50) NOT NULL," +
        "\"EventType\" varchar(80) NOT NULL," +
        "\"FromStatus\" int," +
        "\"ToStatus\" int," +
        "\"FromIsOnHold\" boolean," +
        "\"ToIsOnHold\" boolean," +
        "\"FromDockId\" uuid," +
        "\"ToDockId\" uuid," +
        "\"FromYardSectionId\" uuid," +
        "\"ToYardSectionId\" uuid," +
        "\"DetailsJson\" text," +
        "\"OccurredAtUtc\" timestamp with time zone NOT NULL," +
        "\"CreatedAtUtc\" timestamp with time zone NOT NULL," +
        "\"UpdatedAt\" timestamp with time zone," +
        "CONSTRAINT \"PK_VehicleAuditLogs\" PRIMARY KEY (\"Id\")," +
        "CONSTRAINT \"FK_VehicleAuditLogs_Vehicles_VehicleId\" FOREIGN KEY (\"VehicleId\") REFERENCES \"Vehicles\"(\"Id\") ON DELETE CASCADE" +
        ");");
    await Exec("CREATE INDEX IF NOT EXISTS \"IX_VehicleAuditLogs_VehicleId\" ON \"VehicleAuditLogs\" (\"VehicleId\");");
    await Exec("CREATE INDEX IF NOT EXISTS \"IX_VehicleAuditLogs_OccurredAtUtc\" ON \"VehicleAuditLogs\" (\"OccurredAtUtc\");");
    await Exec("CREATE INDEX IF NOT EXISTS \"IX_VehicleAuditLogs_EventType\" ON \"VehicleAuditLogs\" (\"EventType\");");

    await Exec(
        "CREATE TABLE IF NOT EXISTS \"DockWorkSessions\" (" +
        "\"Id\" uuid NOT NULL," +
        "\"DockId\" uuid NOT NULL," +
        "\"VehicleId\" uuid NOT NULL," +
        "\"AllocatedMinutes\" int," +
        "\"StartedAtUtc\" timestamp with time zone," +
        "\"CompletedAtUtc\" timestamp with time zone," +
        "\"IsReadyForExit\" boolean NOT NULL DEFAULT false," +
        "\"Status\" int NOT NULL DEFAULT 1," +
        "\"CreatedAtUtc\" timestamp with time zone NOT NULL," +
        "\"UpdatedAt\" timestamp with time zone," +
        "CONSTRAINT \"PK_DockWorkSessions\" PRIMARY KEY (\"Id\")," +
        "CONSTRAINT \"FK_DockWorkSessions_Docks_DockId\" FOREIGN KEY (\"DockId\") REFERENCES \"Docks\"(\"Id\") ON DELETE CASCADE," +
        "CONSTRAINT \"FK_DockWorkSessions_Vehicles_VehicleId\" FOREIGN KEY (\"VehicleId\") REFERENCES \"Vehicles\"(\"Id\") ON DELETE CASCADE" +
        ");");
    await Exec("CREATE INDEX IF NOT EXISTS \"IX_DockWorkSessions_DockId\" ON \"DockWorkSessions\" (\"DockId\");");
    await Exec("CREATE INDEX IF NOT EXISTS \"IX_DockWorkSessions_VehicleId\" ON \"DockWorkSessions\" (\"VehicleId\");");
    await Exec("CREATE INDEX IF NOT EXISTS \"IX_DockWorkSessions_Status\" ON \"DockWorkSessions\" (\"Status\");");
    await Exec("CREATE INDEX IF NOT EXISTS \"IX_DockWorkSessions_IsReadyForExit\" ON \"DockWorkSessions\" (\"IsReadyForExit\");");

    await Exec(
        "CREATE TABLE IF NOT EXISTS \"ExceptionEntries\" (" +
        "\"Id\" uuid NOT NULL," +
        "\"AppointmentId\" uuid NOT NULL," +
        "\"CreatedByUserId\" uuid NOT NULL," +
        "\"CreatedByRole\" varchar(50) NOT NULL," +
        "\"GateNameSnapshot\" varchar(80)," +
        "\"VehicleRegistered\" boolean," +
        "\"VehicleNumber\" varchar(40)," +
        "\"VehicleType\" int," +
        "\"DriverVerified\" boolean," +
        "\"DriverName\" varchar(160)," +
        "\"DriverMobile\" varchar(30)," +
        "\"DriverIdProof\" varchar(120)," +
        "\"Reason\" varchar(80) NOT NULL," +
        "\"Notes\" varchar(2000) NOT NULL," +
        "\"IsClosed\" boolean NOT NULL," +
        "\"ClosedAtUtc\" timestamp with time zone," +
        "\"ClosedByUserId\" uuid," +
        "\"ClosedByRole\" varchar(50)," +
        "\"ClosureOutcome\" varchar(120)," +
        "\"ConvertToPermanent\" boolean," +
        "\"ClosureRemarks\" varchar(2000)," +
        "\"CreatedAtUtc\" timestamp with time zone NOT NULL," +
        "\"UpdatedAt\" timestamp with time zone," +
        "CONSTRAINT \"PK_ExceptionEntries\" PRIMARY KEY (\"Id\")," +
        "CONSTRAINT \"FK_ExceptionEntries_Appointments_AppointmentId\" FOREIGN KEY (\"AppointmentId\") REFERENCES \"Appointments\"(\"Id\") ON DELETE CASCADE" +
        ");");
    await Exec("CREATE UNIQUE INDEX IF NOT EXISTS \"IX_ExceptionEntries_AppointmentId\" ON \"ExceptionEntries\" (\"AppointmentId\");");
    await Exec("CREATE INDEX IF NOT EXISTS \"IX_ExceptionEntries_CreatedAtUtc\" ON \"ExceptionEntries\" (\"CreatedAtUtc\");");
    await Exec("CREATE INDEX IF NOT EXISTS \"IX_ExceptionEntries_IsClosed\" ON \"ExceptionEntries\" (\"IsClosed\");");

    await Exec("ALTER TABLE \"Appointments\" ADD COLUMN IF NOT EXISTS \"UpdatedAt\" timestamp with time zone;");

    await Exec("ALTER TABLE \"Vehicles\" ADD COLUMN IF NOT EXISTS \"IsTemporary\" boolean NOT NULL DEFAULT false;");

    await Exec("ALTER TABLE \"Vehicles\" ADD COLUMN IF NOT EXISTS \"CarrierName\" varchar(160);");

    await Exec(@"
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'Vehicles' AND column_name = 'IsTemporary')
       AND EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'ExceptionEntries') THEN
        UPDATE ""Vehicles"" v
        SET ""IsTemporary"" = true
        WHERE v.""IsTemporary"" = false
          AND EXISTS (
              SELECT 1
              FROM ""ExceptionEntries"" e
              WHERE (e.""VehicleRegistered"" IS NULL OR e.""VehicleRegistered"" = false)
                AND e.""VehicleNumber"" IS NOT NULL
                AND lower(e.""VehicleNumber"") = lower(v.""VehicleNumber"")
          );
    END IF;
END $$;
");

    await Exec(@"
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'Users') THEN
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_name = 'Users' AND column_name = 'RoleId'
        ) THEN
            ALTER TABLE ""Users"" ADD COLUMN ""RoleId"" uuid;
        END IF;
    END IF;
END $$;
");

    await Exec(@"
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'Roles') THEN
        CREATE TABLE ""Roles"" (
            ""Id"" uuid NOT NULL,
            ""Name"" character varying(50) NOT NULL,
            CONSTRAINT ""PK_Roles"" PRIMARY KEY (""Id""),
            CONSTRAINT ""AK_Roles_Name"" UNIQUE (""Name"")
        );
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

    // Keep schema aligned with EF model (Yms.Core.Entities.Yard): Name, Address, CreatedAtUtc, UpdatedAt.
    // Do not create an incompatible Yards table definition.
    await Exec(@"
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'Yards') THEN
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_name = 'Yards' AND column_name = 'Address'
        ) THEN
            ALTER TABLE ""Yards"" ADD COLUMN ""Address"" varchar(500);
        END IF;

        -- If an older schema used Location, migrate it into Address when Address is empty.
        IF EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_name = 'Yards' AND column_name = 'Location'
        ) THEN
            UPDATE ""Yards""
            SET ""Address"" = COALESCE(""Address"", ""Location"")
            WHERE (""Address"" IS NULL OR ""Address"" = '') AND ""Location"" IS NOT NULL;
        END IF;
    END IF;
END $$;
");

    // Add 2FA columns to Users table
    await Exec("ALTER TABLE \"Users\" ADD COLUMN IF NOT EXISTS \"IsTwoFactorEnabled\" boolean NOT NULL DEFAULT false;");
    await Exec("ALTER TABLE \"Users\" ADD COLUMN IF NOT EXISTS \"TwoFactorSecret\" varchar(100);");

    // Create TwoFactorCodes table
    await Exec(@"CREATE TABLE IF NOT EXISTS ""TwoFactorCodes"" (
    ""Id"" uuid NOT NULL,
    ""UserId"" uuid NOT NULL,
    ""Code"" varchar(10) NOT NULL,
    ""CodeHash"" bytea NOT NULL,
    ""CodeSalt"" bytea NOT NULL,
    ""ExpiresAtUtc"" timestamp with time zone NOT NULL,
    ""VerifiedAtUtc"" timestamp with time zone,
    ""ConsumedAtUtc"" timestamp with time zone,
    ""AttemptCount"" integer NOT NULL DEFAULT 0,
    ""CreatedAtUtc"" timestamp with time zone NOT NULL,
    ""UpdatedAt"" timestamp with time zone,
    CONSTRAINT ""PK_TwoFactorCodes"" PRIMARY KEY (""Id""),
    CONSTRAINT ""FK_TwoFactorCodes_Users_UserId"" FOREIGN KEY (""UserId"") REFERENCES ""Users""(""Id"") ON DELETE CASCADE
);");
    await Exec("CREATE INDEX IF NOT EXISTS \"IX_TwoFactorCodes_UserId\" ON \"TwoFactorCodes\" (\"UserId\");");
    await Exec("CREATE INDEX IF NOT EXISTS \"IX_TwoFactorCodes_UserId_ConsumedAtUtc_ExpiresAtUtc\" ON \"TwoFactorCodes\" (\"UserId\", \"ConsumedAtUtc\", \"ExpiresAtUtc\");");

    var seeder = scope.ServiceProvider.GetRequiredService<AdminSeeder>();
    await seeder.EnsureSeededAsync(CancellationToken.None);
}

app.Run();
