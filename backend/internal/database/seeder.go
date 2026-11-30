package database

import (
	"encoding/json"
	"log"
	"os"
	"strings"
	"time"

	"campus-sentinel/backend/internal/model"
	"gorm.io/gorm"
)

func intPtr(v int) *int {
	return &v
}

// GetBootstrapSuperAdminEmail returns the configured Super Admin email from SUPER_ADMIN_EMAIL env var.
func GetBootstrapSuperAdminEmail() string {
	email := strings.TrimSpace(os.Getenv("SUPER_ADMIN_EMAIL"))
	if email == "" {
		email = "gersanibalerwin@gmail.com"
	}
	return strings.ToLower(email)
}

// SeedSyntheticData seeds rich realistic Grades 7-12 academic prototype data across all 5 Option A roles.
func SeedSyntheticData(db *gorm.DB) {
	var userCount int64
	db.Model(&model.User{}).Count(&userCount)
	if userCount > 0 {
		log.Println("[Seeder] Database already populated. Skipping synthetic data seeding.")
		return
	}

	log.Println("[Seeder] Populating Option A synthetic Grades 7-12 dataset...")
	today := time.Now()
	superEmail := GetBootstrapSuperAdminEmail()

	// 1. Staff, Counselors (grade-pair scoped), Principal, Admin, and Teachers (w/ GLC & SWC flags)
	superAdmin := model.User{
		Email:            superEmail,
		Role:             model.RoleAdmin,
		FirstName:        "System",
		LastName:         "Administrator",
		AvatarURL:        "https://api.dicebear.com/7.x/bottts/svg?seed=SuperAdmin",
		IsActive:         true,
		ProfileCompleted: true,
	}
	adminDemo := model.User{
		Email:            "admin@sentinel.edu",
		Role:             model.RoleAdmin,
		FirstName:        "System",
		LastName:         "Registrar",
		AvatarURL:        "https://api.dicebear.com/7.x/bottts/svg?seed=Registrar",
		IsActive:         true,
		ProfileCompleted: true,
	}
	principal := model.User{
		Email:            "principal@sentinel.edu",
		Role:             model.RolePrincipal,
		FirstName:        "Victoria",
		LastName:         "Bautista",
		Bio:              "School Principal — Institutional Oversight & Major Sanctions",
		AvatarURL:        "https://api.dicebear.com/7.x/avataaars/svg?seed=Victoria",
		IsActive:         true,
		ProfileCompleted: true,
	}
	// Grade-pair Counselors (Grades 7-8, Grades 9-10, Grades 11-12)
	counselor78 := model.User{
		Email:              "counselor.lim@sentinel.edu",
		Role:               model.RoleCounselor,
		FirstName:          "Clarissa",
		LastName:           "Lim",
		Bio:                "Guidance Counselor — Grades 7–8",
		AvatarURL:          "https://api.dicebear.com/7.x/avataaars/svg?seed=Clarissa",
		AssignedGradeStart: intPtr(7),
		AssignedGradeEnd:   intPtr(8),
		IsActive:           true,
		ProfileCompleted:   true,
	}
	counselor910 := model.User{
		Email:              "counselor.santos@sentinel.edu",
		Role:               model.RoleCounselor,
		FirstName:          "Maria",
		LastName:           "Santos",
		Bio:                "Guidance Counselor — Grades 9–10",
		AvatarURL:          "https://api.dicebear.com/7.x/avataaars/svg?seed=Maria",
		AssignedGradeStart: intPtr(9),
		AssignedGradeEnd:   intPtr(10),
		IsActive:           true,
		ProfileCompleted:   true,
	}
	counselor1112 := model.User{
		Email:              "counselor.mendoza@sentinel.edu",
		Role:               model.RoleCounselor,
		FirstName:          "Rafael",
		LastName:           "Mendoza",
		Bio:                "Guidance Counselor — Grades 11–12",
		AvatarURL:          "https://api.dicebear.com/7.x/avataaars/svg?seed=Rafael",
		AssignedGradeStart: intPtr(11),
		AssignedGradeEnd:   intPtr(12),
		IsActive:           true,
		ProfileCompleted:   true,
	}

	// Homeroom Advisers + GLC & SWC teacher sub-flags (PMP Sec. 5.10)
	teacherGLC9 := model.User{
		Email:            "glc.reyes@sentinel.edu",
		Role:             model.RoleTeacher,
		FirstName:        "Gabriel",
		LastName:         "Reyes",
		Bio:              "Grade 9 Level Coordinator & Adviser",
		AvatarURL:        "https://api.dicebear.com/7.x/avataaars/svg?seed=Gabriel",
		IsGLC:            true,
		GLCGradeLevel:    intPtr(9),
		IsActive:         true,
		ProfileCompleted: true,
	}
	teacher1 := model.User{
		Email:            "adviser.cruz@sentinel.edu",
		Role:             model.RoleTeacher,
		FirstName:        "Elena",
		LastName:         "Cruz",
		Bio:              "Grade 9 Diamond Adviser & SWC Representative",
		AvatarURL:        "https://api.dicebear.com/7.x/avataaars/svg?seed=Elena",
		IsSWCMember:      true,
		SWCGradeLevel:    intPtr(9),
		IsActive:         true,
		ProfileCompleted: true,
	}
	teacher2 := model.User{
		Email:            "adviser.delrosario@sentinel.edu",
		Role:             model.RoleTeacher,
		FirstName:        "Mark",
		LastName:         "Del Rosario",
		Bio:              "Grade 10 Ruby Adviser & GLC",
		AvatarURL:        "https://api.dicebear.com/7.x/avataaars/svg?seed=Mark",
		IsGLC:            true,
		GLCGradeLevel:    intPtr(10),
		IsSWCMember:      true,
		SWCGradeLevel:    intPtr(10),
		IsActive:         true,
		ProfileCompleted: true,
	}

	if superEmail != "admin@sentinel.edu" {
		db.Create(&superAdmin)
	}
	db.Create(&adminDemo)
	db.Create(&principal)
	db.Create(&counselor78)
	db.Create(&counselor910)
	db.Create(&counselor1112)
	db.Create(&teacherGLC9)
	db.Create(&teacher1)
	db.Create(&teacher2)

	// 2. Classes across Grades 7-12
	classG7 := model.Class{GradeLevel: 7, SectionName: "Sapphire", SchoolYear: "2026-2027", AdviserID: &teacher1.ID}
	classG8 := model.Class{GradeLevel: 8, SectionName: "Emerald", SchoolYear: "2026-2027", AdviserID: &teacherGLC9.ID}
	classG9 := model.Class{GradeLevel: 9, SectionName: "Diamond", SchoolYear: "2026-2027", AdviserID: &teacher1.ID}
	classG10 := model.Class{GradeLevel: 10, SectionName: "Ruby", SchoolYear: "2026-2027", AdviserID: &teacher2.ID}
	classG11 := model.Class{GradeLevel: 11, SectionName: "STEM A", SchoolYear: "2026-2027", AdviserID: &teacher2.ID}
	db.Create(&classG7)
	db.Create(&classG8)
	db.Create(&classG9)
	db.Create(&classG10)
	db.Create(&classG11)

	// 3. Students & Consent Records
	studentsData := []struct {
		email     string
		first     string
		last      string
		idNum     string
		classObj  model.Class
		counselor uint
		assent    bool
		consent   string
	}{
		{"student.juan@sentinel.edu", "Juan", "Dela Cruz", "UPIS-2026-901", classG9, counselor910.ID, true, "GIVEN"},
		{"student.miguel@sentinel.edu", "Miguel", "Bautista", "UPIS-2026-902", classG9, counselor910.ID, true, "GIVEN"},
		{"student.althea@sentinel.edu", "Althea", "Mendoza", "UPIS-2026-903", classG9, counselor910.ID, true, "GIVEN"},
		{"student.bea@sentinel.edu", "Bea", "Garcia", "UPIS-2026-1001", classG10, counselor910.ID, true, "GIVEN"},
		{"student.paolo@sentinel.edu", "Paolo", "Ramos", "UPIS-2026-1002", classG10, counselor910.ID, true, "GIVEN"},
		{"student.carlo@sentinel.edu", "Carlo", "Villanueva", "UPIS-2026-701", classG7, counselor78.ID, false, "GIVEN"},
	}

	createdStudents := make([]model.User, len(studentsData))
	for i, s := range studentsData {
		u := model.User{
			Email:            s.email,
			Role:             model.RoleStudent,
			FirstName:        s.first,
			LastName:         s.last,
			AvatarURL:        "https://api.dicebear.com/7.x/avataaars/svg?seed=" + s.first,
			IsActive:         true,
			ProfileCompleted: true,
		}
		db.Create(&u)
		createdStudents[i] = u

		db.Create(&model.StudentProfile{
			UserID:              u.ID,
			StudentIDNumber:     s.idNum,
			ClassID:             s.classObj.ID,
			ParentConsentGiven:  s.consent == "GIVEN",
			LifecycleStatus:     "ACTIVE",
			AssignedCounselorID: &s.counselor,
		})
		db.Create(&model.EnrollmentHistory{
			StudentID:    u.ID,
			AcademicYear: s.classObj.SchoolYear,
			GradeLevel:   s.classObj.GradeLevel,
			SectionName:  s.classObj.SectionName,
			AdviserID:    s.classObj.AdviserID,
		})
		now := today
		var assentAt *time.Time
		if s.assent {
			assentAt = &now
		}
		db.Create(&model.ConsentRecord{
			StudentID:     u.ID,
			Status:        s.consent,
			GivenBy:       "Parent / Guardian of " + s.first,
			Relationship:  "Parent/Guardian",
			NoticeVersion: "v1.0-RA10173",
			DateGiven:     &now,
			StudentAssent: s.assent,
			AssentDate:    assentAt,
		})
	}

	studentJuan := createdStudents[0]
	studentMiguel := createdStudents[1]
	studentAlthea := createdStudents[2]
	studentPaolo := createdStudents[4]

	// 4. Optional Student Self-Mood Logs & Teacher Quick Mood Flags
	for i := 6; i >= 0; i-- {
		d := today.AddDate(0, 0, -i).Format("2006-01-02")
		db.Create(&model.DailyMood{StudentID: studentAlthea.ID, CheckDate: d, Score: 5, Note: "Excited for science exhibit"})
		db.Create(&model.DailyMood{StudentID: studentMiguel.ID, CheckDate: d, Score: 2, Note: "Feeling stressed over exams"})
	}
	// Teacher mood flags for Miguel (3 negative entries -> flagged)
	for i := 1; i <= 3; i++ {
		db.Create(&model.TeacherMoodCheckIn{
			StudentID:    studentMiguel.ID,
			TeacherID:    teacher1.ID,
			CheckDate:    today.AddDate(0, 0, -i*2).Format("2006-01-02"),
			MoodSelected: "SAD",
			Notes:        "Appeared withdrawn and exhausted before homeroom",
			Flagged:      true,
		})
	}

	// 5. Lightweight Absence Logs (3 consecutive Mon-Fri days for Juan -> Flagged)
	absDates := consecutiveSchoolDaysBack(today, 3)
	for _, ad := range absDates {
		db.Create(&model.AbsenceLog{
			StudentID:   studentJuan.ID,
			ClassID:     classG9.ID,
			TeacherID:   teacher1.ID,
			AbsenceDate: ad,
			Reason:      "Unexcused absence during homeroom and morning classes",
			IsExcused:   false,
			Flagged:     true,
		})
	}

	// 6. Behavioral Observations
	db.Create(&model.BehavioralObservation{
		StudentID:       studentJuan.ID,
		ObserverID:      teacher1.ID,
		ObservationDate: today.AddDate(0, 0, -2).Format("2006-01-02"),
		Category:        "AGGRESSION",
		Details:         "Desk slamming during recess transition.",
		Severity:        "URGENT",
	})
	db.Create(&model.BehavioralObservation{
		StudentID:       studentMiguel.ID,
		ObserverID:      teacher1.ID,
		ObservationDate: today.AddDate(0, 0, -3).Format("2006-01-02"),
		Category:        "SOCIAL_WITHDRAWAL",
		Details:         "Avoided peer collaboration and sat alone all week.",
		Severity:        "MODERATE",
	})
	db.Create(&model.BehavioralObservation{
		StudentID:       studentAlthea.ID,
		ObserverID:      teacher1.ID,
		ObservationDate: today.AddDate(0, 0, -1).Format("2006-01-02"),
		Category:        "POSITIVE_GROWTH",
		Details:         "Voluntarily tutored classmates in Algebra review.",
		Severity:        "MILD",
	})

	// 7. Kudos Wall & Vent Space (1-on-1 private)
	db.Create(&model.KudosWallPost{
		SenderID:      studentAlthea.ID,
		RecipientName: "Grade 9 Diamond",
		Message:       "Thank you classmates for staying after class to clean the lab together!",
		Category:      "TEAMWORK",
		Visibility:    "PUBLIC",
		CreatedAt:     today.AddDate(0, 0, -1),
	})

	thMiguel := model.VentThread{
		StudentID:         studentMiguel.ID,
		CounselorID:       counselor910.ID,
		ComfortPreference: "GENERAL_QUOTE",
		Status:            "COUNSELOR_REPLIED",
	}
	db.Create(&thMiguel)
	db.Create(&model.VentEntry{
		ThreadID:       thMiguel.ID,
		SenderID:       studentMiguel.ID,
		StudentID:      studentMiguel.ID,
		Content:        "I feel overwhelmed with family expectations and can barely sleep before quizzes.",
		MatchedEmotion: "ANXIETY",
		Source:         "VENT_DIRECT",
		CreatedAt:      today.AddDate(0, 0, -2),
	})
	db.Create(&model.VentEntry{
		ThreadID:       thMiguel.ID,
		SenderID:       counselor910.ID,
		StudentID:      studentMiguel.ID,
		Content:        "Hi Miguel, thank you for trusting me with this. Drop by Room 204 during break so we can talk privately.",
		MatchedEmotion: "GENERAL",
		Source:         "VENT_DIRECT",
		CreatedAt:      today.AddDate(0, 0, -1),
	})

	// 8. Decoupled Named Concern Reports (Peer & External — invisible to GLC/SWC)
	g9 := 9
	cr1 := model.ConcernReport{
		TrackingCode:             "CNR-2026-101",
		SubjectStudentID:         &studentMiguel.ID,
		SubjectStudentName:       "Miguel Bautista",
		SubjectGradeLevel:        &g9,
		ReporterType:             "PEER",
		Category:                 "STRESS_DISTRESS",
		ObservationDetails:       "He has been skipping lunch and looking really hopeless all week.",
		Location:                 "Classroom 301",
		Status:                   "UNDER_REVIEW",
		AssignedCounselorID:      &counselor910.ID,
		DiscloseReporterIdentity: false,
	}
	db.Create(&cr1)
	db.Create(&model.ConcernReportReporter{
		ReportID:       cr1.ID,
		ReporterUserID: &studentAlthea.ID,
	})

	g10 := 10
	cr2 := model.ConcernReport{
		TrackingCode:        "CNR-2026-102",
		SubjectStudentID:    &studentPaolo.ID,
		SubjectStudentName:  "Paolo Ramos",
		SubjectGradeLevel:   &g10,
		ReporterType:        "EXTERNAL",
		Category:            "BULLYING",
		ObservationDetails:  "Parent phoned Guidance Office reporting repeated hallway intimidation.",
		Location:            "Gate 2 Walkway",
		Status:              "SUBMITTED",
		AssignedCounselorID: &counselor910.ID,
	}
	db.Create(&cr2)
	db.Create(&model.ConcernReportReporter{
		ReportID:                     cr2.ID,
		ExternalReporterName:         "Mrs. Elena Ramos",
		ExternalReporterRelationship: "Parent/Guardian",
		ExternalContact:              "0917-555-0192",
	})

	// 9. Formal Incidents (PMP 5.10 / 6.8 GLC -> SWC -> Principal Escalation)
	db.Create(&model.FormalIncident{
		ReferenceCode:     "INC-2026-9041",
		StudentID:         studentJuan.ID,
		FiledByID:         teacher1.ID,
		GradeLevel:        9,
		AssignedGLCID:     &teacherGLC9.ID,
		AssignedSWCID:     &teacher1.ID,
		Title:             "Physical Threat & Suspected Sharp Object Report",
		IncidentType:      "WEAPON_THREAT",
		Location:          "Building B Corridor",
		IncidentDate:      today.AddDate(0, 0, -3),
		Severity:          "SEVERE",
		Description:       "Observed threatening a peer outside locker bay after dismissal.",
		Classification:    "MAJOR",
		Status:            "PRINCIPAL_REVIEW",
		GLCNotes:          "Initial GLC conference conducted; classified Major due to credible weapon mention.",
		SWCRecommendation: "Mandatory parent-guardian conference, temporary campus supervision plan, and behavioral counseling.",
		ParentContacted:   true,
		SLADueDate:        today.AddDate(0, 0, 38),
		DateFiled:         today.AddDate(0, 0, -2),
	})

	// 10. Counseling Case + Encounter
	cc := model.CounselingCase{
		StudentID:         studentJuan.ID,
		CounselorID:       counselor910.ID,
		CaseTitle:         "Preventive Behavioral & Anger Support Intake",
		Stage:             "SWC_REFERRED",
		ConfidentialNotes: "Conducted initial wellness intake; exploring home stressors and peer triggers.",
		ParentNotified:    true,
		SWCRecommendation: "Weekly anger regulation sessions + parent check-in.",
	}
	db.Create(&cc)
	db.Create(&model.CaseEncounter{
		CaseID:         cc.ID,
		CounselorID:    counselor910.ID,
		EncounterDate:  today.AddDate(0, 0, -1),
		Mode:           "IN_PERSON",
		Notes:          "Student responsive during second check-in; agreed to cooling-off protocol.",
		FollowUpNeeded: true,
	})

	// 11. 4-Tier Risk Evaluations & Historical Monthly Snapshots
	juanJSON, _ := json.Marshal(map[string]interface{}{
		"absence_score": 25, "mood_score": 0, "observation_score": 25, "incident_score": 75, "vent_flag_score": 0,
		"triggers": []string{"3 consecutive school-day absences", "URGENT observation: AGGRESSION", "Major Formal Incident: WEAPON_THREAT"},
	})
	db.Create(&model.RiskEvaluation{StudentID: studentJuan.ID, RiskLevel: "CRITICAL", TotalScore: 100, BreakdownJSON: string(juanJSON), LastEvaluatedAt: today})

	miguelJSON, _ := json.Marshal(map[string]interface{}{
		"absence_score": 0, "mood_score": 20, "observation_score": 15, "incident_score": 0, "vent_flag_score": 0,
		"triggers": []string{"3+ negative teacher mood flags", "MODERATE observation: SOCIAL_WITHDRAWAL"},
	})
	db.Create(&model.RiskEvaluation{StudentID: studentMiguel.ID, RiskLevel: "MEDIUM", TotalScore: 35, BreakdownJSON: string(miguelJSON), LastEvaluatedAt: today})

	altheaJSON, _ := json.Marshal(map[string]interface{}{
		"absence_score": 0, "mood_score": 0, "observation_score": 0, "incident_score": 0, "vent_flag_score": 0,
		"triggers": []string{"Positive behavioral growth observed"},
	})
	db.Create(&model.RiskEvaluation{StudentID: studentAlthea.ID, RiskLevel: "LOW", TotalScore: 0, BreakdownJSON: string(altheaJSON), LastEvaluatedAt: today})

	prevMonth := today.AddDate(0, -1, 0).Format("2006-01")
	currMonth := today.Format("2006-01")
	db.Create(&model.RiskSnapshot{StudentID: studentJuan.ID, GradeLevel: 9, SectionName: "Diamond", SnapshotMonth: prevMonth, RiskLevel: "HIGH", TotalScore: 55, RecordedAt: today.AddDate(0, -1, 0)})
	db.Create(&model.RiskSnapshot{StudentID: studentJuan.ID, GradeLevel: 9, SectionName: "Diamond", SnapshotMonth: currMonth, RiskLevel: "CRITICAL", TotalScore: 100, RecordedAt: today})
	db.Create(&model.RiskSnapshot{StudentID: studentMiguel.ID, GradeLevel: 9, SectionName: "Diamond", SnapshotMonth: prevMonth, RiskLevel: "LOW", TotalScore: 15, RecordedAt: today.AddDate(0, -1, 0)})
	db.Create(&model.RiskSnapshot{StudentID: studentMiguel.ID, GradeLevel: 9, SectionName: "Diamond", SnapshotMonth: currMonth, RiskLevel: "MEDIUM", TotalScore: 35, RecordedAt: today})

	// 12. Dual Audit Logs
	db.Create(&model.ClinicalAuditLog{
		ActorID:        &counselor910.ID,
		ActorEmail:     counselor910.Email,
		ActorName:      "Maria Santos",
		AcademicYear:   "2026-2027",
		ActionType:     "VIEW_PROFILE",
		StudentID:      &studentJuan.ID,
		TargetResource: "StudentProfile",
		TargetID:       &studentJuan.ID,
		Metadata:       `{"reason":"Initial safety triage"}`,
		CreatedAt:      today.AddDate(0, 0, -1),
	})
	db.Create(&model.SecurityAuditLog{
		ActorID:        &adminDemo.ID,
		ActorEmail:     adminDemo.Email,
		ActorRole:      "ADMIN",
		ActionType:     "CSV_IMPORT",
		TargetResource: "ClassList",
		IPAddress:      "127.0.0.1",
		UserAgent:      "SystemSeeder/2.0",
		Metadata:       `{"scope":"WHOLE_SCHOOL","students_enrolled":6}`,
		CreatedAt:      today,
	})

	log.Println("[Seeder] Successfully seeded Option A Grades 7-12 synthetic dataset!")
}

func consecutiveSchoolDaysBack(from time.Time, count int) []string {
	var dates []string
	cur := from
	for len(dates) < count {
		if cur.Weekday() != time.Saturday && cur.Weekday() != time.Sunday {
			dates = append(dates, cur.Format("2006-01-02"))
		}
		cur = cur.AddDate(0, 0, -1)
	}
	return dates
}

// EnsureSuperAdmin guarantees that SUPER_ADMIN_EMAIL exists as active ADMIN without overwriting customized names.
func EnsureSuperAdmin(db *gorm.DB) {
	email := GetBootstrapSuperAdminEmail()
	var admin model.User
	if err := db.Where("LOWER(email) = ?", email).First(&admin).Error; err != nil {
		admin = model.User{
			Email:            email,
			Role:             model.RoleAdmin,
			FirstName:        "Super",
			LastName:         "Administrator",
			AvatarURL:        "https://api.dicebear.com/7.x/bottts/svg?seed=SuperAdmin",
			IsActive:         true,
			ProfileCompleted: false,
		}
		if err := db.Create(&admin).Error; err != nil {
			log.Printf("[Seeder] Failed to provision bootstrap Super Admin %s: %v\n", email, err)
		}
		return
	}
	if admin.Role != model.RoleAdmin || !admin.IsActive {
		admin.Role = model.RoleAdmin
		admin.IsActive = true
		db.Save(&admin)
	}
}

// EnsureDefaultSettings populates runtime SystemSetting defaults idempotently.
func EnsureDefaultSettings(db *gorm.DB) {
	defaults := []model.SystemSetting{
		{Key: "school_name", Value: "University of the Philippines Integrated School", Category: "BRANDING"},
		{Key: "school_short_name", Value: "UPIS", Category: "BRANDING"},
		{Key: "system_title", Value: "CAMPUS SENTINEL", Category: "BRANDING"},
		{Key: "system_tagline", Value: "School Behavioral Monitoring & Early Warning System", Category: "BRANDING"},
		{Key: "board_title", Value: "Kudos Wall", Category: "BRANDING"},
		{Key: "academic_year", Value: "2026-2027", Category: "ACADEMICS"},
		{Key: "academic_quarter", Value: "Quarter 2", Category: "ACADEMICS"},
		{Key: "emergency_campus_security", Value: "(02) 8981-8500 loc. 4000", Category: "EMERGENCY"},
		{Key: "emergency_national", Value: "911", Category: "EMERGENCY"},
		{Key: "emergency_crisis_hotline", Value: "1553 (0917-899-USAP)", Category: "EMERGENCY"},
		{Key: "guidance_office_location", Value: "Room 204, Administration Bldg.", Category: "CAMPUS"},
		{Key: "guidance_office_email", Value: "guidance@sentinel.edu", Category: "CAMPUS"},
		{Key: "absence_consecutive_threshold", Value: "3", Category: "RISK_RULES"},
		{Key: "mood_negative_threshold", Value: "3", Category: "RISK_RULES"},
		{Key: "weight_absence_flag", Value: "25", Category: "RISK_RULES"},
		{Key: "weight_mood_flag", Value: "20", Category: "RISK_RULES"},
		{Key: "threshold_low_max", Value: "24", Category: "RISK_RULES"},
		{Key: "threshold_medium_max", Value: "49", Category: "RISK_RULES"},
		{Key: "threshold_high_max", Value: "74", Category: "RISK_RULES"},
		{Key: "enable_student_self_mood", Value: "true", Category: "FEATURES"},
		{Key: "allow_public_submissions", Value: "false", Category: "FEATURES"},
		{Key: "convert_flagged_kudos_to_vent", Value: "true", Category: "FEATURES"},
		{Key: "smtp_alerts_enabled", Value: "false", Category: "FEATURES"},
		{Key: "maintenance_banner", Value: "", Category: "FEATURES"},
		{Key: "retention_mood_absence_months", Value: "6", Category: "RETENTION"},
		{Key: "retention_vent_kudos_months", Value: "6", Category: "RETENTION"},
		{Key: "retention_concerns_years", Value: "2", Category: "RETENTION"},
		{Key: "retention_incidents_years", Value: "5", Category: "RETENTION"},
		{Key: "retention_audit_years", Value: "5", Category: "RETENTION"},
		{Key: "notice_version", Value: "v1.0-RA10173", Category: "PRIVACY"},
	}

	for _, d := range defaults {
		var existing model.SystemSetting
		if err := db.Where("`key` = ?", d.Key).First(&existing).Error; err != nil {
			db.Create(&d)
		}
	}
}
