package service

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
	"time"

	"campus-sentinel/backend/internal/database"
	"campus-sentinel/backend/internal/model"
	"github.com/glebarez/sqlite"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

func setupServiceTestDB(t *testing.T) *gorm.DB {
	dbPath := filepath.Join(t.TempDir(), "service_test.db")
	db, err := gorm.Open(sqlite.Open(dbPath), &gorm.Config{
		Logger: logger.Default.LogMode(logger.Silent),
	})
	if err != nil {
		t.Fatalf("Failed to open test SQLite DB: %v", err)
	}
	t.Cleanup(func() {
		sqlDB, err := db.DB()
		if err == nil && sqlDB != nil {
			_ = sqlDB.Close()
		}
	})
	if err := database.AutoMigrate(db); err != nil {
		t.Fatalf("AutoMigrate failed: %v", err)
	}
	database.EnsureDefaultSettings(db)
	return db
}

func TestVerifyGoogleTokenServerSide(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/tokeninfo":
			idTok := r.URL.Query().Get("id_token")
			if idTok == "valid-id-token" {
				_ = json.NewEncoder(w).Encode(map[string]interface{}{
					"sub":            "google-uid-123",
					"email":          "student.juan@sentinel.edu",
					"email_verified": "true",
					"aud":            "expected-client-id",
					"given_name":     "Juan",
					"family_name":    "Dela Cruz",
					"picture":        "https://example.com/p.png",
				})
				return
			}
			if idTok == "wrong-aud-token" {
				_ = json.NewEncoder(w).Encode(map[string]interface{}{
					"sub":            "google-uid-999",
					"email":          "attacker@gmail.com",
					"email_verified": "true",
					"aud":            "other-client-id",
				})
				return
			}
			w.WriteHeader(http.StatusBadRequest)
		case "/userinfo":
			auth := r.Header.Get("Authorization")
			if auth == "Bearer valid-access-token" {
				_ = json.NewEncoder(w).Encode(map[string]interface{}{
					"sub":            "google-uid-456",
					"email":          "counselor.santos@sentinel.edu",
					"email_verified": true,
					"given_name":     "Maria",
					"family_name":    "Santos",
				})
				return
			}
			w.WriteHeader(http.StatusUnauthorized)
		}
	}))
	defer srv.Close()

	verifier := NewGoogleVerifierWithEndpoints(srv.Client(), srv.URL+"/tokeninfo", srv.URL+"/userinfo")

	// Valid ID Token
	id, err := verifier.Verify(context.Background(), "valid-id-token", "", "expected-client-id")
	if err != nil {
		t.Fatalf("Expected valid ID token verification to succeed, got %v", err)
	}
	if id.Email != "student.juan@sentinel.edu" || id.GoogleID != "google-uid-123" {
		t.Fatalf("Unexpected identity: %+v", id)
	}

	// Wrong audience must fail
	if _, err := verifier.Verify(context.Background(), "wrong-aud-token", "", "expected-client-id"); err == nil {
		t.Fatal("Expected wrong audience ID token to fail verification")
	}

	// Valid Access Token
	id2, err := verifier.Verify(context.Background(), "", "valid-access-token", "expected-client-id")
	if err != nil || id2.Email != "counselor.santos@sentinel.edu" {
		t.Fatalf("Expected valid access token verification to pass, got id=%+v err=%v", id2, err)
	}

	// Empty tokens fail
	if _, err := verifier.Verify(context.Background(), "", "", "expected-client-id"); err == nil {
		t.Fatal("Expected empty credentials to fail verification")
	}
}

func TestAnalyzeContentRedFlagBullyingAndEmotions(t *testing.T) {
	red := AnalyzeContent("I want to end my life and bring a knife tomorrow")
	if !red.IsRedFlag {
		t.Fatalf("Expected self-harm/weapon text to trigger IsRedFlag=true, got %+v", red)
	}

	bully := AnalyzeContent("Stop calling Miguel an idiot and loser at lunch")
	if !bully.IsBullying || !bully.MentionsConflict {
		t.Fatalf("Expected bullying text to trigger IsBullying & MentionsConflict, got %+v", bully)
	}

	anxious := AnalyzeContent("I am terrified and panicking about my grades and can't breathe")
	if anxious.MatchedEmotion != "ANXIETY" {
		t.Fatalf("Expected ANXIETY emotion category, got %s", anxious.MatchedEmotion)
	}

	lonely := AnalyzeContent("Nobody talks to me anymore, I feel completely alone and left out")
	if lonely.MatchedEmotion != "LONELINESS" {
		t.Fatalf("Expected LONELINESS emotion category, got %s", lonely.MatchedEmotion)
	}

	clean := AnalyzeContent("Thank you so much for tutoring our group today!")
	if clean.IsRedFlag || clean.IsBullying {
		t.Fatalf("Expected encouraging text to be clean, got %+v", clean)
	}
}

func TestAddWorkingDaysSLA30(t *testing.T) {
	// Monday Dec 7, 2026 + 30 working days = 6 full weeks = Monday Jan 18, 2027
	start := time.Date(2026, 12, 7, 9, 0, 0, 0, time.UTC)
	due := AddWorkingDays(start, 30)
	expected := time.Date(2027, 1, 18, 9, 0, 0, 0, time.UTC)
	if !due.Equal(expected) {
		t.Fatalf("Expected 30 working days from %s to be %s, got %s", start.Format("2006-01-02"), expected.Format("2006-01-02"), due.Format("2006-01-02"))
	}
}

func TestConsecutiveSchoolDayAbsencesSkipWeekendAndRiskScoring(t *testing.T) {
	db := setupServiceTestDB(t)

	counselor := model.User{Email: "c@sentinel.edu", Role: model.RoleCounselor, FirstName: "C", LastName: "L", IsActive: true}
	teacher := model.User{Email: "t@sentinel.edu", Role: model.RoleTeacher, FirstName: "T", LastName: "A", IsActive: true}
	student := model.User{Email: "s@sentinel.edu", Role: model.RoleStudent, FirstName: "S", LastName: "T", IsActive: true}
	db.Create(&counselor)
	db.Create(&teacher)
	db.Create(&student)

	cls := model.Class{GradeLevel: 9, SectionName: "A", SchoolYear: "2026-2027", AdviserID: &teacher.ID}
	db.Create(&cls)
	db.Create(&model.StudentProfile{UserID: student.ID, StudentIDNumber: "UPIS-99", ClassID: cls.ID, AssignedCounselorID: &counselor.ID})

	// Pick recent Fri -> Mon -> Tue relative to today so it falls within rolling 30-day window
	now := time.Now()
	tue := now
	for tue.Weekday() != time.Tuesday {
		tue = tue.AddDate(0, 0, -1)
	}
	mon := tue.AddDate(0, 0, -1)
	fri := tue.AddDate(0, 0, -4) // previous Friday across weekend gap

	db.Create(&model.AbsenceLog{StudentID: student.ID, ClassID: cls.ID, TeacherID: teacher.ID, AbsenceDate: fri.Format("2006-01-02"), IsExcused: false})
	db.Create(&model.AbsenceLog{StudentID: student.ID, ClassID: cls.ID, TeacherID: teacher.ID, AbsenceDate: mon.Format("2006-01-02"), IsExcused: false})
	db.Create(&model.AbsenceLog{StudentID: student.ID, ClassID: cls.ID, TeacherID: teacher.ID, AbsenceDate: tue.Format("2006-01-02"), IsExcused: false})

	// Add POSITIVE_GROWTH observation (must score 0) and an unverified ConcernReport (must score 0)
	db.Create(&model.BehavioralObservation{StudentID: student.ID, ObserverID: teacher.ID, ObservationDate: tue.Format("2006-01-02"), Category: "POSITIVE_GROWTH", Severity: "URGENT", Details: "Helped peer"})
	db.Create(&model.ConcernReport{TrackingCode: "CNR-1", SubjectStudentID: &student.ID, ReporterType: "PEER", Category: "BULLYING", ObservationDetails: "Unverified peer note", Status: "SUBMITTED"})

	eval, err := EvaluateStudentRisk(db, student.ID)
	if err != nil {
		t.Fatalf("EvaluateStudentRisk failed: %v", err)
	}

	var countFlagged int64
	db.Model(&model.AbsenceLog{}).Where("student_id = ? AND flagged = ?", student.ID, true).Count(&countFlagged)
	if countFlagged == 0 {
		t.Fatal("Expected Fri -> Mon -> Tue unexcused absences to trigger Flagged=true across weekend gap")
	}

	// Score = absence flag (25) + 0 (POSITIVE_GROWTH) + 0 (ConcernReport) = 25 -> MEDIUM
	if eval.TotalScore != 25 || eval.RiskLevel != "MEDIUM" {
		t.Fatalf("Expected score=25 & RiskLevel=MEDIUM, got score=%d level=%s breakdown=%s", eval.TotalScore, eval.RiskLevel, eval.BreakdownJSON)
	}

	// Resolving flags must drop score back to 0 / LOW
	resolvedEval, err := ResolveStudentFlags(db, student.ID, counselor.ID)
	if err != nil {
		t.Fatalf("ResolveStudentFlags failed: %v", err)
	}
	if resolvedEval.TotalScore != 0 || resolvedEval.RiskLevel != "LOW" {
		t.Fatalf("Expected score=0 & LOW after flag review, got score=%d level=%s", resolvedEval.TotalScore, resolvedEval.RiskLevel)
	}
}
