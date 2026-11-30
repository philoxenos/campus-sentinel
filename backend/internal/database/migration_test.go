package database

import (
	"path/filepath"
	"testing"
	"time"

	"campus-sentinel/backend/internal/model"
	"github.com/glebarez/sqlite"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

func openEmptySQLiteTestDB(t *testing.T) *gorm.DB {
	dbPath := filepath.Join(t.TempDir(), "migration_test.db")
	db, err := gorm.Open(sqlite.Open(dbPath), &gorm.Config{
		Logger: logger.Default.LogMode(logger.Silent),
	})
	if err != nil {
		t.Fatalf("Failed to open test SQLite database: %v", err)
	}
	t.Cleanup(func() {
		sqlDB, err := db.DB()
		if err == nil && sqlDB != nil {
			_ = sqlDB.Close()
		}
	})
	return db
}

func TestLegacyMigrationPreservesUsersAndTOTPAndConvertsGLC(t *testing.T) {
	db := openEmptySQLiteTestDB(t)

	// Simulate pre-overhaul legacy schema tables and rows
	err := db.AutoMigrate(
		&model.User{},
		&model.Class{},
		&model.StudentProfile{},
		&model.KudosPost{},
		&model.VentThread{},
		&model.VentMessage{},
		&model.AttendanceLog{},
		&model.IncidentReport{},
		&model.AuditLog{},
	)
	if err != nil {
		t.Fatalf("Legacy automigrate failed: %v", err)
	}

	// Legacy user with custom name and enrolled TOTP secret must survive intact
	superAdmin := model.User{
		Email:       "gersanibalerwin@gmail.com",
		Role:        model.RoleAdmin,
		FirstName:   "Lerwin",
		LastName:    "Gersaniba",
		TOTPSecret:  "JBSWY3DPEHPK3PXP",
		TOTPEnabled: true,
		IsActive:    true,
	}
	legacyGLC := model.User{
		Email:     "glc.reyes@sentinel.edu",
		Role:      model.Role("GLC"),
		FirstName: "Gabriel",
		LastName:  "Reyes",
		IsActive:  true,
	}
	legacyStudent := model.User{
		Email:     "student.miguel@sentinel.edu",
		Role:      model.RoleStudent,
		FirstName: "Miguel",
		LastName:  "Bautista",
		IsActive:  true,
	}
	counselor := model.User{
		Email:     "counselor.santos@sentinel.edu",
		Role:      model.RoleCounselor,
		FirstName: "Maria",
		LastName:  "Santos",
		IsActive:  true,
	}
	db.Create(&superAdmin)
	db.Create(&legacyGLC)
	db.Create(&legacyStudent)
	db.Create(&counselor)

	cls := model.Class{GradeLevel: 9, SectionName: "Diamond", SchoolYear: "2026-2027", AdviserID: &legacyGLC.ID}
	db.Create(&cls)
	db.Create(&model.StudentProfile{
		UserID:              legacyStudent.ID,
		StudentIDNumber:     "UPIS-2026-902",
		ClassID:             cls.ID,
		ParentConsentGiven:  true,
		AssignedCounselorID: &counselor.ID,
	})

	db.Create(&model.KudosPost{SenderID: legacyStudent.ID, RecipientName: "All", Message: "Great work!", Category: "TEAMWORK"})
	thread := model.VentThread{StudentID: legacyStudent.ID, CounselorID: counselor.ID, ComfortPreference: "BIBLE_VERSE", Status: "OPEN"}
	db.Create(&thread)
	db.Create(&model.VentMessage{ThreadID: thread.ID, SenderID: legacyStudent.ID, Message: "Feeling overwhelmed"})
	db.Create(&model.AttendanceLog{StudentID: legacyStudent.ID, ClassID: cls.ID, RecordedDate: "2026-11-20", Status: "UNEXCUSED_ABSENCE", RecordedByID: legacyGLC.ID})
	db.Create(&model.IncidentReport{
		TrackingCode:    "CS-2026-TEST01",
		ReporterType:    "STUDENT",
		ReporterID:      &legacyStudent.ID,
		TargetStudentID: &legacyStudent.ID,
		IncidentDate:    time.Now(),
		Location:        "Gym",
		Category:        "BULLYING",
		Urgency:         "ELEVATED",
		Narrative:       "Test bullying narrative",
		Status:          "UNVERIFIED",
	})

	// Run full overhaul AutoMigrate + Legacy Migration
	if err := AutoMigrate(db); err != nil {
		t.Fatalf("New AutoMigrate failed: %v", err)
	}
	if err := MigrateLegacyData(db); err != nil {
		t.Fatalf("MigrateLegacyData failed: %v", err)
	}

	// 1. Verify TOTP and custom name preserved
	var reloadedAdmin model.User
	db.Where("email = ?", "gersanibalerwin@gmail.com").First(&reloadedAdmin)
	if reloadedAdmin.FirstName != "Lerwin" || reloadedAdmin.TOTPSecret != "JBSWY3DPEHPK3PXP" || !reloadedAdmin.TOTPEnabled {
		t.Fatalf("Super Admin profile/TOTP overwritten during migration: %+v", reloadedAdmin)
	}

	// 2. Verify legacy GLC converted to TEACHER + IsGLC=true
	var convertedGLC model.User
	db.Where("email = ?", "glc.reyes@sentinel.edu").First(&convertedGLC)
	if convertedGLC.Role != model.RoleTeacher || !convertedGLC.IsGLC {
		t.Fatalf("Expected legacy GLC user converted to TEACHER with IsGLC=true, got role=%s isGLC=%v", convertedGLC.Role, convertedGLC.IsGLC)
	}

	// 3. Verify ConsentRecord backfilled from ParentConsentGiven
	var consent model.ConsentRecord
	if err := db.Where("student_id = ?", legacyStudent.ID).First(&consent).Error; err != nil {
		t.Fatalf("Expected ConsentRecord backfill for student, got err: %v", err)
	}
	if consent.Status != "GIVEN" {
		t.Fatalf("Expected backfilled ConsentRecord status GIVEN, got %s", consent.Status)
	}

	// 4. Verify Kudos, Vent, Absence, ConcernReport backfilled and idempotent on second run
	var kudosCount, ventCount, absenceCount, concernCount int64
	db.Model(&model.KudosWallPost{}).Count(&kudosCount)
	db.Model(&model.VentEntry{}).Count(&ventCount)
	db.Model(&model.AbsenceLog{}).Count(&absenceCount)
	db.Model(&model.ConcernReport{}).Count(&concernCount)
	if kudosCount != 1 || ventCount != 1 || absenceCount != 1 || concernCount != 1 {
		t.Fatalf("Expected backfilled counts 1/1/1/1, got kudos=%d vent=%d absence=%d concern=%d", kudosCount, ventCount, absenceCount, concernCount)
	}

	// Second run must be strictly idempotent
	if err := MigrateLegacyData(db); err != nil {
		t.Fatalf("Second MigrateLegacyData failed: %v", err)
	}
	var kudosAfter int64
	db.Model(&model.KudosWallPost{}).Count(&kudosAfter)
	if kudosAfter != 1 {
		t.Fatalf("MigrateLegacyData duplicated records on re-run: count=%d", kudosAfter)
	}
}
