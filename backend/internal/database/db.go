package database

import (
	"fmt"
	"log"
	"os"
	"strings"
	"time"

	"campus-sentinel/backend/internal/model"
	"github.com/glebarez/sqlite"
	"gorm.io/driver/mysql"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

var DB *gorm.DB

// MaskDSN masks the password in a MySQL connection string to prevent credential leakage in logs.
func MaskDSN(dsn string) string {
	slashIdx := strings.Index(dsn, "/")
	targetPrefix := dsn
	if slashIdx != -1 {
		targetPrefix = dsn[:slashIdx]
	}
	atIdx := strings.LastIndex(targetPrefix, "@")
	if atIdx != -1 {
		colonIdx := strings.Index(targetPrefix[:atIdx], ":")
		if colonIdx != -1 {
			return targetPrefix[:colonIdx+1] + "******" + dsn[atIdx:]
		}
	}
	return dsn
}

// InitDB initializes MySQL (or SQLite fallback), runs AutoMigrate, idempotent legacy ETL, and default seeds.
func InitDB() *gorm.DB {
	var err error
	dsn := os.Getenv("MYSQL_DSN")
	if dsn == "" {
		dsn = "root:@tcp(127.0.0.1:3306)/campus_sentinel?charset=utf8mb4&parseTime=True&loc=Local"
	}

	log.Println("[Database] Attempting connection to MySQL at:", MaskDSN(dsn))
	db, err := gorm.Open(mysql.Open(dsn), &gorm.Config{
		Logger: logger.Default.LogMode(logger.Warn),
	})

	if err != nil {
		log.Printf("[Database Warning] Could not connect to MySQL (%v). Falling back to SQLite local storage.\n", err)
		sqliteDBPath := os.Getenv("SQLITE_PATH")
		if sqliteDBPath == "" {
			sqliteDBPath = "campus_sentinel.db"
		}
		db, err = gorm.Open(sqlite.Open(sqliteDBPath), &gorm.Config{
			Logger: logger.Default.LogMode(logger.Warn),
		})
		if err != nil {
			log.Fatalf("[Database Fatal] Failed to open fallback SQLite database: %v", err)
		}
		log.Println("[Database] Successfully connected to SQLite storage at:", sqliteDBPath)
	} else {
		log.Println("[Database] Successfully connected to MySQL database!")
	}

	DB = db

	log.Println("[Database] Running auto-migrations...")
	if err := AutoMigrate(db); err != nil {
		log.Fatalf("[Database Fatal] Auto-migration failed: %v", err)
	}

	if err := MigrateLegacyData(db); err != nil {
		log.Printf("[Database Warning] Legacy data migration encountered issues: %v\n", err)
	}

	EnsureDefaultSettings(db)
	EnsureCuratedLibraries(db)
	SeedSyntheticData(db)
	EnsureSuperAdmin(db)

	return db
}

// AutoMigrate runs schema auto-migrations for all Campus Sentinel models.
func AutoMigrate(db *gorm.DB) error {
	return db.AutoMigrate(
		&model.User{},
		&model.Class{},
		&model.StudentProfile{},
		&model.EnrollmentHistory{},
		&model.ConsentRecord{},
		&model.KudosWallPost{},
		&model.VentThread{},
		&model.VentEntry{},
		&model.VerseLibrary{},
		&model.QuoteLibrary{},
		&model.DailyWidgetResponse{},
		&model.AbsenceLog{},
		&model.TeacherMoodCheckIn{},
		&model.DailyMood{},
		&model.BehavioralObservation{},
		&model.ConcernReport{},
		&model.ConcernReportReporter{},
		&model.FormalIncident{},
		&model.CounselingCase{},
		&model.CaseEncounter{},
		&model.RiskEvaluation{},
		&model.RiskSnapshot{},
		&model.ClinicalAuditLog{},
		&model.SecurityAuditLog{},
		&model.SystemSetting{},
	)
}

// MigrateLegacyData idempotently preserves existing live records (e.g., sentinel_mysql_data) into the refactored schema.
func MigrateLegacyData(db *gorm.DB) error {
	// 1. Convert legacy standalone GLC role users into TEACHER + IsGLC = true preserving TOTPSecret and profile names
	var legacyGLCs []model.User
	if err := db.Where("role = ?", "GLC").Find(&legacyGLCs).Error; err == nil {
		for _, u := range legacyGLCs {
			defaultGrade := 9
			var cls model.Class
			if err := db.Where("adviser_id = ?", u.ID).First(&cls).Error; err == nil {
				defaultGrade = cls.GradeLevel
			}
			u.Role = model.RoleTeacher
			u.IsGLC = true
			if u.GLCGradeLevel == nil {
				u.GLCGradeLevel = &defaultGrade
			}
			db.Save(&u)
		}
	}

	// 2. Backfill ConsentRecords for any existing STUDENT user lacking one (including accounts without StudentProfile)
	var studentUsers []model.User
	if err := db.Preload("StudentProfile").Where("role = ?", model.RoleStudent).Find(&studentUsers).Error; err == nil {
		for _, su := range studentUsers {
			var existing model.ConsentRecord
			if err := db.Where("student_id = ?", su.ID).First(&existing).Error; err != nil {
				status := "PENDING"
				var dateGiven *time.Time
				if su.StudentProfile != nil && su.StudentProfile.ParentConsentGiven {
					status = "GIVEN"
					now := time.Now()
					dateGiven = &now
				}
				db.Create(&model.ConsentRecord{
					StudentID:     su.ID,
					Status:        status,
					GivenBy:       "Parent/Guardian on file",
					Relationship:  "Parent/Guardian",
					NoticeVersion: "v1.0-RA10173",
					DateGiven:     dateGiven,
					StudentAssent: status == "GIVEN",
				})
			}
		}
	}

	// Backfill initial EnrollmentHistory for profiles lacking one
	var profiles []model.StudentProfile
	if err := db.Find(&profiles).Error; err == nil {
		for _, p := range profiles {

			// Backfill initial EnrollmentHistory if absent
			var histCount int64
			db.Model(&model.EnrollmentHistory{}).Where("student_id = ?", p.UserID).Count(&histCount)
			if histCount == 0 {
				var cls model.Class
				if err := db.First(&cls, p.ClassID).Error; err == nil {
					db.Create(&model.EnrollmentHistory{
						StudentID:    p.UserID,
						AcademicYear: cls.SchoolYear,
						GradeLevel:   cls.GradeLevel,
						SectionName:  cls.SectionName,
						AdviserID:    cls.AdviserID,
						CreatedAt:    p.CreatedAt,
					})
				}
			}
		}
	}

	// 3. Migrate legacy KudosPost -> KudosWallPost when KudosWallPost is empty
	if db.Migrator().HasTable(&model.KudosPost{}) {
		var oldCount, newCount int64
		db.Table("kudos_posts").Count(&oldCount)
		db.Model(&model.KudosWallPost{}).Count(&newCount)
		if oldCount > 0 && newCount == 0 {
			var oldPosts []model.KudosPost
			db.Find(&oldPosts)
			for _, op := range oldPosts {
				db.Create(&model.KudosWallPost{
					SenderID:      op.SenderID,
					RecipientName: op.RecipientName,
					Message:       op.Message,
					Category:      op.Category,
					Visibility:    "PUBLIC",
					CreatedAt:     op.CreatedAt,
				})
			}
		}
	}

	// 4. Migrate legacy VentMessage -> VentEntry when VentEntry is empty
	if db.Migrator().HasTable(&model.VentMessage{}) {
		var oldCount, newCount int64
		db.Table("vent_messages").Count(&oldCount)
		db.Model(&model.VentEntry{}).Count(&newCount)
		if oldCount > 0 && newCount == 0 {
			var oldMsgs []model.VentMessage
			db.Find(&oldMsgs)
			for _, m := range oldMsgs {
				var th model.VentThread
				if err := db.First(&th, m.ThreadID).Error; err == nil {
					db.Create(&model.VentEntry{
						ThreadID:       m.ThreadID,
						SenderID:       m.SenderID,
						StudentID:      th.StudentID,
						Content:        m.Message,
						MatchedEmotion: "GENERAL",
						Source:         "VENT_DIRECT",
						CreatedAt:      m.CreatedAt,
					})
				}
			}
		}
	}

	// 5. Migrate legacy AttendanceLog absences -> AbsenceLog when AbsenceLog is empty
	if db.Migrator().HasTable(&model.AttendanceLog{}) {
		var oldCount, newCount int64
		db.Table("attendance_logs").Where("status IN ('UNEXCUSED_ABSENCE', 'CUTTING_CLASS', 'EXCUSED_ABSENCE')").Count(&oldCount)
		db.Model(&model.AbsenceLog{}).Count(&newCount)
		if oldCount > 0 && newCount == 0 {
			var logs []model.AttendanceLog
			db.Where("status IN ('UNEXCUSED_ABSENCE', 'CUTTING_CLASS', 'EXCUSED_ABSENCE')").Find(&logs)
			for _, l := range logs {
				db.Create(&model.AbsenceLog{
					StudentID:   l.StudentID,
					ClassID:     l.ClassID,
					TeacherID:   l.RecordedByID,
					AbsenceDate: l.RecordedDate,
					Reason:      l.Remarks,
					IsExcused:   l.Status == "EXCUSED_ABSENCE",
					CreatedAt:   l.CreatedAt,
				})
			}
		}
	}

	// 6. Migrate legacy IncidentReport -> ConcernReport + ConcernReportReporter when ConcernReport is empty
	if db.Migrator().HasTable(&model.IncidentReport{}) {
		var oldCount, newCount int64
		db.Table("incident_reports").Count(&oldCount)
		db.Model(&model.ConcernReport{}).Count(&newCount)
		if oldCount > 0 && newCount == 0 {
			var oldIncidents []model.IncidentReport
			db.Find(&oldIncidents)
			for _, inc := range oldIncidents {
				var gradePtr *int
				if inc.TargetStudentID != nil {
					var sp model.StudentProfile
					if err := db.Preload("Class").Where("user_id = ?", *inc.TargetStudentID).First(&sp).Error; err == nil && sp.Class != nil {
						g := sp.Class.GradeLevel
						gradePtr = &g
					}
				}
				repType := "EXTERNAL"
				switch inc.ReporterType {
				case "STUDENT":
					repType = "PEER"
				case "TEACHER":
					repType = "TEACHER"
				case "BYSTANDER_ANONYMOUS":
					repType = "PUBLIC_GUEST"
				}
				status := "UNDER_REVIEW"
				if inc.Status == "CLOSED" || inc.Status == "SUBSTANTIATED" {
					status = "RESOLVED"
				} else if inc.Status == "UNVERIFIED" {
					status = "SUBMITTED"
				}
				cr := model.ConcernReport{
					TrackingCode:        inc.TrackingCode,
					SubjectStudentID:    inc.TargetStudentID,
					SubjectGradeLevel:   gradePtr,
					ReporterType:        repType,
					Category:            inc.Category,
					ObservationDetails:  inc.Narrative,
					Location:            inc.Location,
					Status:              status,
					AssignedCounselorID: inc.AssignedCounselorID,
					CreatedAt:           inc.CreatedAt,
					UpdatedAt:           inc.CreatedAt,
				}
				if err := db.Create(&cr).Error; err == nil {
					db.Create(&model.ConcernReportReporter{
						ReportID:             cr.ID,
						ReporterUserID:       inc.ReporterID,
						ExternalReporterName: inc.ReporterContact,
						ExternalContact:      inc.ReporterContact,
						CreatedAt:            inc.CreatedAt,
					})
				}
			}
		}
	}

	// 7. Migrate legacy AuditLog -> SecurityAuditLog when SecurityAuditLog is empty
	if db.Migrator().HasTable(&model.AuditLog{}) {
		var oldCount, newCount int64
		db.Table("audit_logs").Count(&oldCount)
		db.Model(&model.SecurityAuditLog{}).Count(&newCount)
		if oldCount > 0 && newCount == 0 {
			var oldLogs []model.AuditLog
			db.Order("id asc").Limit(200).Find(&oldLogs)
			for _, l := range oldLogs {
				db.Create(&model.SecurityAuditLog{
					ActorID:        l.ActorID,
					ActorEmail:     l.ActorEmail,
					ActorRole:      l.ActorRole,
					ActionType:     l.ActionType,
					TargetResource: l.TargetResource,
					TargetID:       l.TargetID,
					IPAddress:      l.IPAddress,
					UserAgent:      l.UserAgent,
					Metadata:       l.Metadata,
					CreatedAt:      l.CreatedAt,
				})
			}
		}
	}

	// 8. Normalize legacy RiskLevel names (MODERATE -> MEDIUM, HIGH_CRITICAL -> CRITICAL)
	db.Model(&model.RiskEvaluation{}).Where("risk_level = ?", "MODERATE").Update("risk_level", "MEDIUM")
	db.Model(&model.RiskEvaluation{}).Where("risk_level = ?", "HIGH_CRITICAL").Update("risk_level", "CRITICAL")

	return nil
}

// GetSetting reads a runtime SystemSetting value or returns fallback.
func GetSetting(db *gorm.DB, key, fallback string) string {
	var s model.SystemSetting
	if err := db.Where("`key` = ?", key).First(&s).Error; err != nil || strings.TrimSpace(s.Value) == "" {
		return fallback
	}
	return s.Value
}

// GetSettingInt reads a positive integer setting or returns fallback.
func GetSettingInt(db *gorm.DB, key string, fallback int) int {
	val := GetSetting(db, key, "")
	if val == "" {
		return fallback
	}
	var parsed int
	if _, err := fmt.Sscanf(val, "%d", &parsed); err != nil {
		return fallback
	}
	return parsed
}
