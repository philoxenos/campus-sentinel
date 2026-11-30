package database

import (
	"path/filepath"
	"testing"

	"campus-sentinel/backend/internal/model"
	"github.com/glebarez/sqlite"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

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

	if err := AutoMigrate(db); err != nil {
		t.Fatalf("AutoMigrate failed: %v", err)
	}
	return db
}

func TestAutoMigrateAndSeedOptionARolesAndLibraries(t *testing.T) {
	db := setupTestDB(t)
	SeedSyntheticData(db)
	EnsureDefaultSettings(db)
	EnsureCuratedLibraries(db)

	// 1. Verify all 5 canonical Option A roles exist
	expectedRoles := []model.Role{
		model.RoleAdmin,
		model.RolePrincipal,
		model.RoleCounselor,
		model.RoleTeacher,
		model.RoleStudent,
	}
	for _, role := range expectedRoles {
		var count int64
		if err := db.Model(&model.User{}).Where("role = ?", role).Count(&count).Error; err != nil {
			t.Fatalf("Failed to query role %s: %v", role, err)
		}
		if count == 0 {
			t.Fatalf("Expected at least one user with role %s, got 0", role)
		}
	}

	// 2. Verify Teacher sub-flags for GLC and SWC exist
	var glcCount, swcCount int64
	db.Model(&model.User{}).Where("role = ? AND is_glc = ?", model.RoleTeacher, true).Count(&glcCount)
	db.Model(&model.User{}).Where("role = ? AND is_swc_member = ?", model.RoleTeacher, true).Count(&swcCount)
	if glcCount == 0 || swcCount == 0 {
		t.Fatalf("Expected seeded Teachers with is_glc (%d) and is_swc_member (%d)", glcCount, swcCount)
	}

	// 3. Verify curated VerseLibrary & QuoteLibrary >= 96 entries each
	var verseCount, quoteCount int64
	db.Model(&model.VerseLibrary{}).Count(&verseCount)
	db.Model(&model.QuoteLibrary{}).Count(&quoteCount)
	if verseCount < 96 || quoteCount < 96 {
		t.Fatalf("Expected >= 96 curated verses & quotes for 12-week non-repeating rotation, got verses=%d quotes=%d", verseCount, quoteCount)
	}

	// 4. Verify all 6 emotion categories covered
	categories := []string{"ANGER", "SADNESS", "ANXIETY", "LONELINESS", "HOPELESSNESS", "GENERAL"}
	for _, cat := range categories {
		var vc, qc int64
		db.Model(&model.VerseLibrary{}).Where("emotion_category = ?", cat).Count(&vc)
		db.Model(&model.QuoteLibrary{}).Where("emotion_category = ?", cat).Count(&qc)
		if vc == 0 || qc == 0 {
			t.Fatalf("Missing curated items for category %s: verses=%d quotes=%d", cat, vc, qc)
		}
	}

	// 5. Verify Default Settings include allow_public_submissions=false
	var pubSetting model.SystemSetting
	if err := db.Where("`key` = ?", "allow_public_submissions").First(&pubSetting).Error; err != nil || pubSetting.Value != "false" {
		t.Fatalf("Expected default allow_public_submissions=false, got %q (err=%v)", pubSetting.Value, err)
	}

	// 6. Verify SeedSyntheticData idempotency
	var userCountBefore int64
	db.Model(&model.User{}).Count(&userCountBefore)
	SeedSyntheticData(db)
	EnsureCuratedLibraries(db)
	var userCountAfter int64
	db.Model(&model.User{}).Count(&userCountAfter)
	if userCountAfter != userCountBefore {
		t.Fatalf("SeedSyntheticData is not idempotent: %d -> %d", userCountBefore, userCountAfter)
	}
}

func TestMaskDSN(t *testing.T) {
	testCases := []struct {
		input    string
		expected string
	}{
		{"root:secret123@tcp(127.0.0.1:3306)/campus_sentinel?charset=utf8mb4", "root:******@tcp(127.0.0.1:3306)/campus_sentinel?charset=utf8mb4"},
		{"admin:P@ssword!@tcp(mysql-host:3306)/sentinel_db", "admin:******@tcp(mysql-host:3306)/sentinel_db"},
		{"root:@tcp(127.0.0.1:3306)/campus_sentinel?charset=utf8mb4", "root:******@tcp(127.0.0.1:3306)/campus_sentinel?charset=utf8mb4"},
	}
	for _, tc := range testCases {
		if masked := MaskDSN(tc.input); masked != tc.expected {
			t.Errorf("MaskDSN(%q) = %q, want %q", tc.input, masked, tc.expected)
		}
	}
}
