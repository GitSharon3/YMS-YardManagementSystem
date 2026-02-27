using Microsoft.EntityFrameworkCore;

using Yms.Core.Entities;

namespace Yms.Infrastructure.Data;

public sealed class YmsDbContext : DbContext
{
    public YmsDbContext(DbContextOptions<YmsDbContext> options) : base(options)
    {
    }

    public DbSet<Role> Roles => Set<Role>();
    public DbSet<User> Users => Set<User>();
    public DbSet<Yard> Yards => Set<Yard>();
    public DbSet<YardSection> YardSections => Set<YardSection>();
    public DbSet<Dock> Docks => Set<Dock>();
    public DbSet<Driver> Drivers => Set<Driver>();
    public DbSet<Vehicle> Vehicles => Set<Vehicle>();
    public DbSet<VehicleAssignment> VehicleAssignments => Set<VehicleAssignment>();
    public DbSet<Appointment> Appointments => Set<Appointment>();
    public DbSet<AppointmentHistoryItem> AppointmentHistoryItems => Set<AppointmentHistoryItem>();
    public DbSet<GateOperationEvent> GateOperationEvents => Set<GateOperationEvent>();
    public DbSet<VehicleAuditLog> VehicleAuditLogs => Set<VehicleAuditLog>();
    public DbSet<ExceptionEntry> ExceptionEntries => Set<ExceptionEntry>();
    public DbSet<PasswordResetOtp> PasswordResetOtps => Set<PasswordResetOtp>();
    public DbSet<TwoFactorCode> TwoFactorCodes => Set<TwoFactorCode>();
    public DbSet<DockWorkSession> DockWorkSessions => Set<DockWorkSession>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        modelBuilder.Entity<Role>(entity =>
        {
            entity.ToTable("Roles");
            entity.HasKey(x => x.Id);

            entity.Property(x => x.Name).IsRequired().HasMaxLength(50);

            entity.HasIndex(x => x.Name).IsUnique();
        });

        modelBuilder.Entity<User>(entity =>
        {
            entity.ToTable("Users");
            entity.HasKey(x => x.Id);

            entity.Property(x => x.FullName).IsRequired().HasMaxLength(100);
            entity.Property(x => x.Email).IsRequired().HasMaxLength(254);
            entity.Property(x => x.Phone).IsRequired().HasMaxLength(20);
            entity.Property(x => x.Username).IsRequired().HasMaxLength(50);
            entity.Property(x => x.Role).IsRequired().HasMaxLength(50);
            entity.Property(x => x.RoleId);
            entity.Property(x => x.PasswordHash).IsRequired();
            entity.Property(x => x.PasswordSalt).IsRequired();
            entity.Property(x => x.PasswordIterations).IsRequired();
            entity.Property(x => x.IsTwoFactorEnabled).IsRequired();
            entity.Property(x => x.TwoFactorSecret).HasMaxLength(100);
            entity.Property(x => x.CreatedAtUtc).IsRequired();
            entity.Property(x => x.UpdatedAt);

            entity.HasIndex(x => x.Email).IsUnique();
            entity.HasIndex(x => x.Username).IsUnique();

            entity.HasOne(x => x.RoleEntity)
                .WithMany()
                .HasForeignKey(x => x.RoleId)
                .OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<PasswordResetOtp>(entity =>
        {
            entity.ToTable("PasswordResetOtps");
            entity.HasKey(x => x.Id);

            entity.Property(x => x.Email).IsRequired().HasMaxLength(254);
            entity.Property(x => x.OtpHash).IsRequired();
            entity.Property(x => x.OtpSalt).IsRequired();
            entity.Property(x => x.ExpiresAtUtc).IsRequired();
            entity.Property(x => x.VerifiedAtUtc);
            entity.Property(x => x.ConsumedAtUtc);
            entity.Property(x => x.AttemptCount).IsRequired();
            entity.Property(x => x.CreatedAtUtc).IsRequired();
            entity.Property(x => x.UpdatedAt);

            entity.HasIndex(x => new { x.Email, x.CreatedAtUtc });
            entity.HasIndex(x => new { x.Email, x.ConsumedAtUtc, x.ExpiresAtUtc });
        });

        modelBuilder.Entity<TwoFactorCode>(entity =>
        {
            entity.ToTable("TwoFactorCodes");
            entity.HasKey(x => x.Id);

            entity.Property(x => x.UserId).IsRequired();
            entity.Property(x => x.Code).IsRequired().HasMaxLength(10);
            entity.Property(x => x.CodeHash).IsRequired();
            entity.Property(x => x.CodeSalt).IsRequired();
            entity.Property(x => x.ExpiresAtUtc).IsRequired();
            entity.Property(x => x.VerifiedAtUtc);
            entity.Property(x => x.ConsumedAtUtc);
            entity.Property(x => x.AttemptCount).IsRequired();
            entity.Property(x => x.CreatedAtUtc).IsRequired();
            entity.Property(x => x.UpdatedAt);

            entity.HasIndex(x => x.UserId);
            entity.HasIndex(x => new { x.UserId, x.ConsumedAtUtc, x.ExpiresAtUtc });

            entity.HasOne(x => x.User)
                .WithMany()
                .HasForeignKey(x => x.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<Yard>(entity =>
        {
            entity.ToTable("Yards");
            entity.HasKey(x => x.Id);

            entity.Property(x => x.Name).IsRequired().HasMaxLength(200);
            entity.Property(x => x.Address).HasMaxLength(500);
            entity.Property(x => x.CreatedAtUtc).IsRequired();

            entity.HasMany(x => x.Sections)
                .WithOne(x => x.Yard)
                .HasForeignKey(x => x.YardId)
                .OnDelete(DeleteBehavior.Cascade);

            entity.HasMany(x => x.Docks)
                .WithOne(x => x.Yard)
                .HasForeignKey(x => x.YardId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<YardSection>(entity =>
        {
            entity.ToTable("YardSections");
            entity.HasKey(x => x.Id);

            entity.Property(x => x.Name).IsRequired().HasMaxLength(100);
            entity.Property(x => x.Capacity).IsRequired();
            entity.Property(x => x.CreatedAtUtc).IsRequired();

            entity.HasIndex(x => new { x.YardId, x.Name }).IsUnique();
        });

        modelBuilder.Entity<Dock>(entity =>
        {
            entity.ToTable("Docks");
            entity.HasKey(x => x.Id);

            entity.Property(x => x.Name).IsRequired().HasMaxLength(100);
            entity.Property(x => x.Status).IsRequired();
            entity.Property(x => x.CreatedAtUtc).IsRequired();

            entity.HasIndex(x => new { x.YardId, x.Name }).IsUnique();
            entity.HasIndex(x => x.Status);
        });

        modelBuilder.Entity<Vehicle>(entity =>
        {
            entity.ToTable("Vehicles");
            entity.Property(x => x.IsTemporary).HasDefaultValue(false);
            entity.Property(x => x.CarrierName).HasMaxLength(160);
        });

        modelBuilder.Entity<GateOperationEvent>(entity =>
        {
            entity.ToTable("GateOperationEvents");
            entity.HasKey(x => x.Id);

            entity.Property(x => x.AppointmentId).IsRequired();
            entity.Property(x => x.ActionType).IsRequired();
            entity.Property(x => x.Decision).IsRequired();
            entity.Property(x => x.Reason).HasMaxLength(200);
            entity.Property(x => x.Notes).HasMaxLength(2000);
            entity.Property(x => x.ActorUserId).IsRequired();
            entity.Property(x => x.ActorRole).IsRequired().HasMaxLength(50);
            entity.Property(x => x.GateNameSnapshot).IsRequired().HasMaxLength(80);
            entity.Property(x => x.OccurredAtUtc).IsRequired();
            entity.Property(x => x.CreatedAtUtc).IsRequired();
            entity.Property(x => x.UpdatedAt);

            entity.HasIndex(x => x.AppointmentId);
            entity.HasIndex(x => x.OccurredAtUtc);
            entity.HasIndex(x => new { x.AppointmentId, x.ActionType }).IsUnique();

            entity.HasOne(x => x.Appointment)
                .WithMany()
                .HasForeignKey(x => x.AppointmentId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<Driver>(entity =>
        {
            entity.ToTable("Drivers");
            entity.HasKey(x => x.Id);

            entity.Property(x => x.UserId);
            entity.Property(x => x.FirstName).IsRequired().HasMaxLength(80);
            entity.Property(x => x.LastName).IsRequired().HasMaxLength(80);
            entity.Property(x => x.Phone).HasMaxLength(30);
            entity.Property(x => x.CreatedAtUtc).IsRequired();

            entity.HasIndex(x => x.Phone);
            entity.HasIndex(x => x.UserId).IsUnique();

            entity.HasOne(x => x.User)
                .WithMany()
                .HasForeignKey(x => x.UserId)
                .OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<Vehicle>(entity =>
        {
            entity.ToTable("Vehicles");
            entity.HasKey(x => x.Id);

            entity.Property(x => x.VehicleNumber).IsRequired().HasMaxLength(40);
            entity.Property(x => x.LicensePlate).HasMaxLength(30);
            entity.Property(x => x.TrailerNumber).HasMaxLength(60);
            entity.Property(x => x.Type).IsRequired();
            entity.Property(x => x.Status).IsRequired();
            entity.Property(x => x.IsOnHold).IsRequired();
            entity.Property(x => x.HoldReason).HasMaxLength(250);
            entity.Property(x => x.CreatedAtUtc).IsRequired();

            entity.HasIndex(x => x.VehicleNumber).IsUnique();
            entity.HasIndex(x => x.Status);
            entity.HasIndex(x => x.YardSectionId);
            entity.HasIndex(x => x.DockId);
            entity.HasIndex(x => x.DriverId);

            entity.HasOne(x => x.YardSection)
                .WithMany(x => x.Vehicles)
                .HasForeignKey(x => x.YardSectionId)
                .OnDelete(DeleteBehavior.SetNull);

            entity.HasOne(x => x.Dock)
                .WithMany()
                .HasForeignKey(x => x.DockId)
                .OnDelete(DeleteBehavior.SetNull);

            entity.HasOne(x => x.Driver)
                .WithMany()
                .HasForeignKey(x => x.DriverId)
                .OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<VehicleAssignment>(entity =>
        {
            entity.ToTable("VehicleAssignments");
            entity.HasKey(x => x.Id);

            entity.Property(x => x.VehicleId).IsRequired();
            entity.Property(x => x.UserId).IsRequired();
            entity.Property(x => x.AssignmentRole).IsRequired().HasMaxLength(30);
            entity.Property(x => x.IsActive).IsRequired();
            entity.Property(x => x.AssignedAtUtc).IsRequired();

            entity.HasIndex(x => x.VehicleId);
            entity.HasIndex(x => x.UserId);
            entity.HasIndex(x => x.IsActive);

            entity.HasOne(x => x.Vehicle)
                .WithMany()
                .HasForeignKey(x => x.VehicleId)
                .OnDelete(DeleteBehavior.Cascade);

            entity.HasOne(x => x.User)
                .WithMany()
                .HasForeignKey(x => x.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<Appointment>(entity =>
        {
            entity.ToTable("Appointments");
            entity.HasKey(x => x.Id);

            entity.Property(x => x.Code).IsRequired().HasMaxLength(20);
            entity.Property(x => x.GateName).HasMaxLength(80);
            entity.Property(x => x.CargoType).IsRequired().HasMaxLength(80);
            entity.Property(x => x.Priority).IsRequired();
            entity.Property(x => x.Notes).HasMaxLength(1000);
            entity.Property(x => x.ScheduledStartUtc).IsRequired();
            entity.Property(x => x.ScheduledEndUtc).IsRequired();
            entity.Property(x => x.Status).IsRequired();
            entity.Property(x => x.CreatedAtUtc).IsRequired();

            entity.HasIndex(x => x.Code).IsUnique();
            entity.HasIndex(x => x.ScheduledStartUtc);
            entity.HasIndex(x => x.ScheduledEndUtc);
            entity.HasIndex(x => x.Status);
            entity.HasIndex(x => x.Priority);
            entity.HasIndex(x => x.VehicleId);

            entity.HasOne(x => x.Vehicle)
                .WithMany()
                .HasForeignKey(x => x.VehicleId)
                .OnDelete(DeleteBehavior.SetNull);

            entity.HasMany(x => x.History)
                .WithOne(x => x.Appointment)
                .HasForeignKey(x => x.AppointmentId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<AppointmentHistoryItem>(entity =>
        {
            entity.ToTable("AppointmentHistoryItems");
            entity.HasKey(x => x.Id);

            entity.Property(x => x.AppointmentId).IsRequired();
            entity.Property(x => x.Status).IsRequired();
            entity.Property(x => x.AtUtc).IsRequired();
            entity.Property(x => x.Note).HasMaxLength(1000);
            entity.Property(x => x.CreatedAtUtc).IsRequired();

            entity.HasIndex(x => x.AppointmentId);
            entity.HasIndex(x => x.AtUtc);
            entity.HasIndex(x => x.Status);
        });

        modelBuilder.Entity<VehicleAuditLog>(entity =>
        {
            entity.ToTable("VehicleAuditLogs");
            entity.HasKey(x => x.Id);

            entity.Property(x => x.VehicleId).IsRequired();
            entity.Property(x => x.ActorUserId).IsRequired();
            entity.Property(x => x.ActorRole).IsRequired().HasMaxLength(50);
            entity.Property(x => x.EventType).IsRequired().HasMaxLength(80);
            entity.Property(x => x.DetailsJson);
            entity.Property(x => x.OccurredAtUtc).IsRequired();
            entity.Property(x => x.CreatedAtUtc).IsRequired();

            entity.HasIndex(x => x.VehicleId);
            entity.HasIndex(x => x.OccurredAtUtc);
            entity.HasIndex(x => x.EventType);

            entity.HasOne(x => x.Vehicle)
                .WithMany()
                .HasForeignKey(x => x.VehicleId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<DockWorkSession>(entity =>
        {
            entity.ToTable("DockWorkSessions");
            entity.HasKey(x => x.Id);

            entity.Property(x => x.DockId).IsRequired();
            entity.Property(x => x.VehicleId).IsRequired();
            entity.Property(x => x.AllocatedMinutes);
            entity.Property(x => x.StartedAtUtc);
            entity.Property(x => x.CompletedAtUtc);
            entity.Property(x => x.IsReadyForExit).IsRequired();
            entity.Property(x => x.Status).IsRequired();
            entity.Property(x => x.CreatedAtUtc).IsRequired();
            entity.Property(x => x.UpdatedAt);

            entity.HasIndex(x => x.DockId);
            entity.HasIndex(x => x.VehicleId);
            entity.HasIndex(x => x.Status);
            entity.HasIndex(x => x.IsReadyForExit);

            // Only one active session per dock/vehicle. Completed sessions can still be stored historically.
            entity.HasIndex(x => new { x.DockId, x.VehicleId, x.CompletedAtUtc });

            entity.HasOne(x => x.Dock)
                .WithMany()
                .HasForeignKey(x => x.DockId)
                .OnDelete(DeleteBehavior.Cascade);

            entity.HasOne(x => x.Vehicle)
                .WithMany()
                .HasForeignKey(x => x.VehicleId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<ExceptionEntry>(entity =>
        {
            entity.ToTable("ExceptionEntries");
            entity.HasKey(x => x.Id);

            entity.Property(x => x.AppointmentId).IsRequired();
            entity.Property(x => x.CreatedByUserId).IsRequired();
            entity.Property(x => x.CreatedByRole).IsRequired().HasMaxLength(50);

            entity.Property(x => x.GateNameSnapshot).HasMaxLength(80);

            entity.Property(x => x.VehicleNumber).HasMaxLength(40);
            entity.Property(x => x.DriverName).HasMaxLength(160);
            entity.Property(x => x.DriverMobile).HasMaxLength(30);
            entity.Property(x => x.DriverIdProof).HasMaxLength(120);

            entity.Property(x => x.Reason).IsRequired().HasMaxLength(80);
            entity.Property(x => x.Notes).IsRequired().HasMaxLength(2000);

            entity.Property(x => x.IsClosed).IsRequired();
            entity.Property(x => x.ClosureOutcome).HasMaxLength(120);
            entity.Property(x => x.ClosureRemarks).HasMaxLength(2000);
            entity.Property(x => x.ClosedByRole).HasMaxLength(50);
            entity.Property(x => x.CreatedAtUtc).IsRequired();
            entity.Property(x => x.UpdatedAt);

            entity.HasIndex(x => x.AppointmentId).IsUnique();
            entity.HasIndex(x => x.CreatedAtUtc);
            entity.HasIndex(x => x.IsClosed);

            entity.HasOne(x => x.Appointment)
                .WithMany()
                .HasForeignKey(x => x.AppointmentId)
                .OnDelete(DeleteBehavior.Cascade);
        });
    }
}
