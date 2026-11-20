package database

import (
	"path/filepath"
	"testing"

	"campus-sentinel/backend/internal/model"
	"github.com/glebarez/sqlite"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

// setupTestDB initializes an isolated SQLite test database with schema migrations
func setupTestDB(t *testing.T) *gorm.DB {
	dbPath := filepath.Join(t.TempDir(), "test_sentinel.db")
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

	err = AutoMigrate(db)
	if err != nil {
		t.Fatalf("AutoMigrate failed: %v", err)
	}

	return db
}

func TestAutoMigrateAndSeed5CleanRoles(t *testing.T) {
	db := setupTestDB(t)

	// Seed synthetic data
	SeedSyntheticData(db)

	// 1. Verify all 5 clean roles exist
	expectedRoles := []model.Role{
		model.RoleAdmin,
		model.RoleCounselor,
		model.RoleGLC,
		model.RoleTeacher,
		model.RoleStudent,
	}

	for _, role := range expectedRoles {
		var count int64
		err := db.Model(&model.User{}).Where("role = ?", role).Count(&count).Error
		if err != nil {
			t.Fatalf("Failed to query role %s: %v", role, err)
		}
		if count == 0 {
			t.Fatalf("Expected at least one user with role %s, got 0", role)
		}
	}

	// 2. Verify exact required seeded users
	type expectedUser struct {
		email       string
		firstName   string
		lastName    string
		role        model.Role
		isActive    bool
		totpEnabled bool
	}

	expectedUsers := []expectedUser{
		{
			email:       "admin@sentinel.edu",
			firstName:   "System",
			lastName:    "Administrator",
			role:        model.RoleAdmin,
			isActive:    true,
			totpEnabled: false,
		},
		{
			email:       "counselor.santos@sentinel.edu",
			firstName:   "Maria",
			lastName:    "Santos",
			role:        model.RoleCounselor,
			isActive:    true,
			totpEnabled: false,
		},
		{
			email:       "glc.reyes@sentinel.edu",
			firstName:   "Gabriel",
			lastName:    "Reyes",
			role:        model.RoleGLC,
			isActive:    true,
			totpEnabled: false,
		},
		{
			email:       "adviser.cruz@sentinel.edu",
			firstName:   "Elena",
			lastName:    "Cruz",
			role:        model.RoleTeacher,
			isActive:    true,
			totpEnabled: false,
		},
		{
			email:       "student.juan@sentinel.edu",
			firstName:   "Juan",
			lastName:    "Dela Cruz",
			role:        model.RoleStudent,
			isActive:    true,
			totpEnabled: false,
		},
		{
			email:       "student.miguel@sentinel.edu",
			firstName:   "Miguel",
			lastName:    "Bautista",
			role:        model.RoleStudent,
			isActive:    true,
			totpEnabled: false,
		},
		{
			email:       "student.althea@sentinel.edu",
			firstName:   "Althea",
			lastName:    "Mendoza",
			role:        model.RoleStudent,
			isActive:    true,
			totpEnabled: false,
		},
	}

	for _, exp := range expectedUsers {
		var u model.User
		err := db.Where("email = ?", exp.email).First(&u).Error
		if err != nil {
			t.Fatalf("Missing expected user %s: %v", exp.email, err)
		}
		if u.FirstName != exp.firstName || u.LastName != exp.lastName {
			t.Errorf("User %s name mismatch: got %s %s, want %s %s", exp.email, u.FirstName, u.LastName, exp.firstName, exp.lastName)
		}
		if u.Role != exp.role {
			t.Errorf("User %s role mismatch: got %s, want %s", exp.email, u.Role, exp.role)
		}
		if u.IsActive != exp.isActive {
			t.Errorf("User %s IsActive mismatch: got %v, want %v", exp.email, u.IsActive, exp.isActive)
		}
		if u.TOTPEnabled != exp.totpEnabled {
			t.Errorf("User %s TOTPEnabled mismatch: got %v, want %v", exp.email, u.TOTPEnabled, exp.totpEnabled)
		}
		// Passwords must be removed from seeder since authentication is Google OAuth + TOTP
		if u.PasswordHash != "" {
			t.Errorf("User %s has non-empty PasswordHash: %s (legacy passwords must be removed)", exp.email, u.PasswordHash)
		}
	}

	// 3. Verify Classes seeded
	var classCount int64
	db.Model(&model.Class{}).Count(&classCount)
	if classCount < 4 {
		t.Errorf("Expected at least 4 classes, got %d", classCount)
	}

	// 4. Verify Student Profiles seeded
	var profileCount int64
	db.Model(&model.StudentProfile{}).Count(&profileCount)
	if profileCount < 3 {
		t.Errorf("Expected at least 3 student profiles, got %d", profileCount)
	}

	// 5. Verify 14 days of Daily Mood logs
	var moodCount int64
	db.Model(&model.DailyMood{}).Count(&moodCount)
	if moodCount < 14 {
		t.Errorf("Expected at least 14 daily mood logs, got %d", moodCount)
	}

	// 6. Verify Attendance, Observations, Incidents, Kudos, Vents, Widgets, Cases
	var attCount int64
	db.Model(&model.AttendanceLog{}).Count(&attCount)
	if attCount == 0 {
		t.Errorf("Expected attendance logs to be seeded, got 0")
	}

	var obsCount int64
	db.Model(&model.BehavioralObservation{}).Count(&obsCount)
	if obsCount == 0 {
		t.Errorf("Expected behavioral observations to be seeded, got 0")
	}

	var incCount int64
	db.Model(&model.IncidentReport{}).Count(&incCount)
	if incCount == 0 {
		t.Errorf("Expected incident reports to be seeded, got 0")
	}

	var caseCount int64
	db.Model(&model.CounselingCase{}).Count(&caseCount)
	if caseCount == 0 {
		t.Errorf("Expected counseling cases to be seeded, got 0")
	}

	var widgetCount int64
	db.Model(&model.DailyWidget{}).Count(&widgetCount)
	if widgetCount == 0 {
		t.Errorf("Expected daily widgets to be seeded, got 0")
	}

	// 7. Verify Idempotency of SeedSyntheticData (should not duplicate)
	initialUserCount := int64(0)
	db.Model(&model.User{}).Count(&initialUserCount)
	SeedSyntheticData(db)
	secondUserCount := int64(0)
	db.Model(&model.User{}).Count(&secondUserCount)
	if secondUserCount != initialUserCount {
		t.Errorf("SeedSyntheticData is not idempotent: count changed from %d to %d", initialUserCount, secondUserCount)
	}
}

func TestMaskDSN(t *testing.T) {
	testCases := []struct {
		input    string
		expected string
	}{
		{
			input:    "root:secret123@tcp(127.0.0.1:3306)/campus_sentinel?charset=utf8mb4",
			expected: "root:******@tcp(127.0.0.1:3306)/campus_sentinel?charset=utf8mb4",
		},
		{
			input:    "admin:P@ssword!@tcp(mysql-host:3306)/sentinel_db",
			expected: "admin:******@tcp(mysql-host:3306)/sentinel_db",
		},
		{
			input:    "root:@tcp(127.0.0.1:3306)/campus_sentinel?charset=utf8mb4",
			expected: "root:******@tcp(127.0.0.1:3306)/campus_sentinel?charset=utf8mb4",
		},
	}

	for _, tc := range testCases {
		masked := MaskDSN(tc.input)
		if masked != tc.expected {
			t.Errorf("MaskDSN(%q) = %q, expected %q", tc.input, masked, tc.expected)
		}
	}
}
