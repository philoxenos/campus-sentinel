package handler

import (
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"campus-sentinel/backend/internal/database"
	"campus-sentinel/backend/internal/middleware"
	"campus-sentinel/backend/internal/model"
	"campus-sentinel/backend/internal/service"
	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

func GetCounselorDashboard(c *gin.Context) {
	u, _ := getCurrentUser(c)

	var profiles []model.StudentProfile
	database.DB.
		Preload("User.ConsentRecord").
		Preload("Class").
		Joins("JOIN users ON users.id = student_profiles.user_id").
		Where("users.is_active = ? AND users.role = ? AND student_profiles.lifecycle_status = ?", true, model.RoleStudent, "ACTIVE").
		Find(&profiles)

	type studentRow struct {
		ID                 uint   `json:"id"`
		StudentIDNumber    string `json:"student_id_number"`
		FirstName          string `json:"first_name"`
		LastName           string `json:"last_name"`
		Email              string `json:"email"`
		AvatarURL          string `json:"avatar_url"`
		GradeLevel         int    `json:"grade_level"`
		SectionName        string `json:"section_name"`
		RiskLevel          string `json:"risk_level"`
		TotalScore         int    `json:"total_score"`
		BreakdownJSON      string `json:"breakdown_json"`
		ConsentStatus      string `json:"consent_status"`
		UnreviewedAbsences int64  `json:"unreviewed_absences"`
		UnreviewedMoods    int64  `json:"unreviewed_moods"`
		FlaggedVents       int64  `json:"flagged_vents"`
		OpenCases          int64  `json:"open_cases"`
		LastEvaluatedAt    string `json:"last_evaluated_at"`
	}

	rows := []studentRow{}
	tierCounts := map[string]int{"LOW": 0, "MEDIUM": 0, "HIGH": 0, "CRITICAL": 0}
	scopedStudentIDs := []uint{}

	for _, p := range profiles {
		if p.User == nil || p.Class == nil || p.User.Role != model.RoleStudent {
			continue
		}
		if !counselorCanAccessGrade(u, p.Class.GradeLevel) {
			continue
		}
		scopedStudentIDs = append(scopedStudentIDs, p.UserID)

		var eval model.RiskEvaluation
		if err := database.DB.Where("student_id = ?", p.UserID).First(&eval).Error; err != nil {
			eval = model.RiskEvaluation{RiskLevel: "LOW", TotalScore: 0, BreakdownJSON: `{"triggers":[]}`}
		}
		if _, ok := tierCounts[eval.RiskLevel]; ok {
			tierCounts[eval.RiskLevel]++
		}

		var absCnt, moodCnt, ventCnt, caseCnt int64
		database.DB.Model(&model.AbsenceLog{}).Where("student_id = ? AND flagged = ? AND reviewed_at IS NULL", p.UserID, true).Count(&absCnt)
		database.DB.Model(&model.TeacherMoodCheckIn{}).Where("student_id = ? AND flagged = ? AND reviewed_at IS NULL", p.UserID, true).Count(&moodCnt)
		database.DB.Model(&model.VentEntry{}).Where("student_id = ? AND flagged = ? AND reviewed_at IS NULL", p.UserID, true).Count(&ventCnt)
		database.DB.Model(&model.CounselingCase{}).Where("student_id = ? AND stage != ?", p.UserID, "CLOSED").Count(&caseCnt)

		consentStatus := "PENDING"
		if p.User.ConsentRecord != nil {
			consentStatus = p.User.ConsentRecord.Status
		}

		rows = append(rows, studentRow{
			ID:                 p.UserID,
			StudentIDNumber:    p.StudentIDNumber,
			FirstName:          p.User.FirstName,
			LastName:           p.User.LastName,
			Email:              p.User.Email,
			AvatarURL:          p.User.AvatarURL,
			GradeLevel:         p.Class.GradeLevel,
			SectionName:        p.Class.SectionName,
			RiskLevel:          eval.RiskLevel,
			TotalScore:         eval.TotalScore,
			BreakdownJSON:      eval.BreakdownJSON,
			ConsentStatus:      consentStatus,
			UnreviewedAbsences: absCnt,
			UnreviewedMoods:    moodCnt,
			FlaggedVents:       ventCnt,
			OpenCases:          caseCnt,
			LastEvaluatedAt:    eval.LastEvaluatedAt.Format(time.RFC3339),
		})
	}

	var openConcernsCount, flaggedVentCount, openIncidentsCount int64
	if len(scopedStudentIDs) > 0 {
		database.DB.Model(&model.VentEntry{}).Where("student_id IN ? AND flagged = ? AND reviewed_at IS NULL", scopedStudentIDs, true).Count(&flaggedVentCount)
		database.DB.Model(&model.FormalIncident{}).Where("student_id IN ? AND date_resolved IS NULL", scopedStudentIDs).Count(&openIncidentsCount)
	}
	concQuery := database.DB.Model(&model.ConcernReport{}).Where("status IN ('SUBMITTED','UNDER_REVIEW','ESCALATED')")
	if u.Role == model.RoleCounselor && u.AssignedGradeStart != nil && u.AssignedGradeEnd != nil {
		concQuery = concQuery.Where("subject_grade_level BETWEEN ? AND ? OR assigned_counselor_id = ? OR subject_grade_level IS NULL", *u.AssignedGradeStart, *u.AssignedGradeEnd, u.ID)
	}
	concQuery.Count(&openConcernsCount)

	c.JSON(http.StatusOK, gin.H{
		"students": rows,
		"stats": gin.H{
			"total_students":     len(rows),
			"tier_counts":        tierCounts,
			"pending_vent_flags": flaggedVentCount,
			"open_concerns":      openConcernsCount,
			"open_incidents":     openIncidentsCount,
		},
		"alerts": service.GetRecentAlerts(),
	})
}

func GetCounselorStudentProfile(c *gin.Context) {
	u, _ := getCurrentUser(c)
	idInt, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid student ID"})
		return
	}

	student, err := loadStudentWithClass(uint(idInt))
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Student not found"})
		return
	}
	grade := 0
	if student.StudentProfile != nil && student.StudentProfile.Class != nil {
		grade = student.StudentProfile.Class.GradeLevel
	}
	if !counselorCanAccessGrade(u, grade) {
		c.JSON(http.StatusForbidden, gin.H{"error": "Student belongs to a grade level outside your counselor grade-pair assignment"})
		return
	}

	var eval model.RiskEvaluation
	database.DB.Where("student_id = ?", student.ID).First(&eval)

	var absences []model.AbsenceLog
	database.DB.Where("student_id = ?", student.ID).Order("absence_date desc").Limit(60).Find(&absences)

	var tMoods []model.TeacherMoodCheckIn
	database.DB.Where("student_id = ?", student.ID).Order("check_date desc").Limit(60).Find(&tMoods)

	var sMoods []model.DailyMood
	database.DB.Where("student_id = ?", student.ID).Order("check_date desc").Limit(30).Find(&sMoods)

	var obs []model.BehavioralObservation
	database.DB.Preload("Observer").Where("student_id = ?", student.ID).Order("created_at desc").Limit(60).Find(&obs)

	var vents []model.VentEntry
	database.DB.Preload("Sender").Where("student_id = ?", student.ID).Order("created_at desc").Limit(60).Find(&vents)

	var cases []model.CounselingCase
	database.DB.Preload("Encounters").Where("student_id = ?", student.ID).Order("created_at desc").Find(&cases)

	var incidents []model.FormalIncident
	database.DB.Where("student_id = ?", student.ID).Order("date_filed desc").Find(&incidents)

	var enrollmentHistory []model.EnrollmentHistory
	database.DB.Where("student_id = ?", student.ID).Order("created_at desc").Find(&enrollmentHistory)

	sid := student.ID
	middleware.LogClinicalAudit(c, "VIEW_PROFILE", &sid, "StudentProfile", &sid, fmt.Sprintf(`{"grade":%d}`, grade))

	c.JSON(http.StatusOK, gin.H{
		"student":            student,
		"risk_evaluation":    eval,
		"absences":           absences,
		"teacher_moods":      tMoods,
		"student_moods":      sMoods,
		"observations":       obs,
		"vent_entries":       vents,
		"cases":              cases,
		"formal_incidents":   incidents,
		"enrollment_history": enrollmentHistory,
	})
}

func ResolveStudentRiskFlags(c *gin.Context) {
	u, _ := getCurrentUser(c)
	idInt, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid student ID"})
		return
	}

	student, err := loadStudentWithClass(uint(idInt))
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Student not found"})
		return
	}
	grade := 0
	if student.StudentProfile != nil && student.StudentProfile.Class != nil {
		grade = student.StudentProfile.Class.GradeLevel
	}
	if !counselorCanAccessGrade(u, grade) {
		c.JSON(http.StatusForbidden, gin.H{"error": "Outside assigned counselor grade range"})
		return
	}

	eval, err := service.ResolveStudentFlags(database.DB, student.ID, u.ID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed resolving flags"})
		return
	}
	sid := student.ID
	var evalID *uint
	newTier := "LOW"
	newScore := 0
	if eval != nil {
		evalID = &eval.ID
		newTier = eval.RiskLevel
		newScore = eval.TotalScore
	}
	middleware.LogClinicalAudit(c, "REVIEW_FLAG", &sid, "RiskEvaluation", evalID, fmt.Sprintf(`{"new_tier":"%s","new_score":%d}`, newTier, newScore))

	c.JSON(http.StatusOK, gin.H{"risk_evaluation": eval})
}

func GetCounselorVentInbox(c *gin.Context) {
	u, _ := getCurrentUser(c)
	var threads []model.VentThread
	database.DB.
		Joins("JOIN users ON users.id = vent_threads.student_id").
		Where("users.role = ?", model.RoleStudent).
		Preload("Student.StudentProfile.Class").
		Preload("Entries", func(db *gorm.DB) *gorm.DB {
			return db.Order("created_at asc")
		}).
		Preload("Entries.Sender").
		Find(&threads)

	out := []model.VentThread{}
	for _, th := range threads {
		if th.Student != nil && th.Student.Role != model.RoleStudent {
			continue
		}
		grade := 0
		if th.Student != nil && th.Student.StudentProfile != nil && th.Student.StudentProfile.Class != nil {
			grade = th.Student.StudentProfile.Class.GradeLevel
		}
		if counselorCanAccessGrade(u, grade) || th.CounselorID == u.ID {
			out = append(out, th)
		}
	}
	c.JSON(http.StatusOK, gin.H{"threads": out})
}

func verifyCounselorStudentAccess(u model.User, studentID uint) (*model.User, int, string) {
	student, err := loadStudentWithClass(studentID)
	if err != nil {
		return nil, http.StatusNotFound, "Student not found"
	}
	grade := 0
	if student.StudentProfile != nil && student.StudentProfile.Class != nil {
		grade = student.StudentProfile.Class.GradeLevel
	}
	if !counselorCanAccessGrade(u, grade) {
		return nil, http.StatusForbidden, "Student belongs to a grade level outside your counselor grade-pair assignment"
	}
	return student, http.StatusOK, ""
}

func ReviewVentEntry(c *gin.Context) {
	u, _ := getCurrentUser(c)
	idInt, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid entry ID"})
		return
	}
	var entry model.VentEntry
	if err := database.DB.First(&entry, idInt).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Vent entry not found"})
		return
	}
	if _, statusCode, errMsg := verifyCounselorStudentAccess(u, entry.StudentID); errMsg != "" {
		c.JSON(statusCode, gin.H{"error": errMsg})
		return
	}
	now := time.Now()
	uid := u.ID
	entry.ReviewedAt = &now
	entry.ReviewedByID = &uid
	database.DB.Save(&entry)

	_, _ = service.EvaluateStudentRisk(database.DB, entry.StudentID)
	action := "REVIEW_FLAG"
	if entry.Source == "KUDOS_CONVERTED" {
		action = "CONVERTED_POST_REVIEW"
	}
	sid := entry.StudentID
	middleware.LogClinicalAudit(c, action, &sid, "VentEntry", &entry.ID, fmt.Sprintf(`{"source":"%s"}`, entry.Source))

	c.JSON(http.StatusOK, gin.H{"entry": entry})
}

func ReplyVentThread(c *gin.Context) {
	u, _ := getCurrentUser(c)
	threadID, err := strconv.Atoi(c.Param("threadId"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid thread ID"})
		return
	}
	var thread model.VentThread
	if err := database.DB.First(&thread, threadID).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Vent thread not found"})
		return
	}
	if _, statusCode, errMsg := verifyCounselorStudentAccess(u, thread.StudentID); errMsg != "" {
		c.JSON(statusCode, gin.H{"error": errMsg})
		return
	}

	var req struct {
		Content string `json:"content" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil || strings.TrimSpace(req.Content) == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Reply content is required"})
		return
	}

	entry := model.VentEntry{
		ThreadID:       thread.ID,
		SenderID:       u.ID,
		StudentID:      thread.StudentID,
		Content:        strings.TrimSpace(req.Content),
		MatchedEmotion: "GENERAL",
		Source:         "VENT_DIRECT",
	}
	database.DB.Create(&entry)
	thread.Status = "COUNSELOR_REPLIED"
	database.DB.Save(&thread)

	c.JSON(http.StatusCreated, gin.H{"entry": entry})
}

func GetCounselorKudos(c *gin.Context) {
	var posts []model.KudosWallPost
	database.DB.
		Joins("JOIN users ON users.id = kudos_wall_posts.sender_id").
		Where("kudos_wall_posts.visibility = ? OR users.role = ?", "PUBLIC", model.RoleStudent).
		Order("kudos_wall_posts.created_at desc").
		Limit(100).
		Find(&posts)
	c.JSON(http.StatusOK, gin.H{"posts": posts})
}

func GetCounselorConcerns(c *gin.Context) {
	u, _ := getCurrentUser(c)
	var reports []model.ConcernReport
	q := database.DB.Preload("SubjectStudent").Preload("EscalatedTeacher").Order("created_at desc")
	if u.Role == model.RoleCounselor && u.AssignedGradeStart != nil && u.AssignedGradeEnd != nil {
		q = q.Where("subject_grade_level BETWEEN ? AND ? OR assigned_counselor_id = ? OR subject_grade_level IS NULL", *u.AssignedGradeStart, *u.AssignedGradeEnd, u.ID)
	}
	q.Find(&reports)

	// Load isolated ConcernReportReporter rows strictly inside Counselor workspace
	ids := make([]uint, 0, len(reports))
	for _, r := range reports {
		ids = append(ids, r.ID)
	}
	reportersMap := map[uint]model.ConcernReportReporter{}
	if len(ids) > 0 {
		var links []model.ConcernReportReporter
		database.DB.Preload("ReporterUser").Where("report_id IN ?", ids).Find(&links)
		for _, l := range links {
			reportersMap[l.ReportID] = l
		}
	}

	// Also supply active Teachers list so Counselor can pick an escalation adviser cleanly
	var teachers []model.User
	database.DB.Where("role = ? AND is_active = ?", model.RoleTeacher, true).Order("last_name asc").Find(&teachers)

	type concernWithReporter struct {
		model.ConcernReport
		Reporter *model.ConcernReportReporter `json:"reporter,omitempty"`
	}
	out := make([]concernWithReporter, 0, len(reports))
	for _, r := range reports {
		var repPtr *model.ConcernReportReporter
		if l, ok := reportersMap[r.ID]; ok {
			copyL := l
			repPtr = &copyL
		}
		out = append(out, concernWithReporter{
			ConcernReport: r,
			Reporter:      repPtr,
		})
	}

	c.JSON(http.StatusOK, gin.H{
		"concerns": out,
		"teachers": teachers,
	})
}

func CreateExternalConcern(c *gin.Context) {
	u, _ := getCurrentUser(c)
	var req struct {
		SubjectStudentID             *uint  `json:"subject_student_id"`
		SubjectStudentName           string `json:"subject_student_name"`
		SubjectGradeLevel            *int   `json:"subject_grade_level"`
		ExternalReporterName         string `json:"external_reporter_name" binding:"required"`
		ExternalReporterRelationship string `json:"external_reporter_relationship" binding:"required"`
		ExternalContact              string `json:"external_contact"`
		Category                     string `json:"category" binding:"required"`
		Location                     string `json:"location"`
		ObservationDetails           string `json:"observation_details" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Reporter info, category, and observation details are required"})
		return
	}

	subjectName := strings.TrimSpace(req.SubjectStudentName)
	gradePtr := req.SubjectGradeLevel
	if req.SubjectStudentID != nil && *req.SubjectStudentID > 0 {
		st, err := loadStudentWithClass(*req.SubjectStudentID)
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Selected student not found"})
			return
		}
		subjectName = fmt.Sprintf("%s %s", st.FirstName, st.LastName)
		if st.StudentProfile != nil && st.StudentProfile.Class != nil {
			g := st.StudentProfile.Class.GradeLevel
			gradePtr = &g
		}
	}

	cid := u.ID
	report := model.ConcernReport{
		TrackingCode:        generateCode("EXT"),
		SubjectStudentID:    req.SubjectStudentID,
		SubjectStudentName:  subjectName,
		SubjectGradeLevel:   gradePtr,
		ReporterType:        "EXTERNAL",
		Category:            strings.ToUpper(strings.TrimSpace(req.Category)),
		ObservationDetails:  strings.TrimSpace(req.ObservationDetails),
		Location:            strings.TrimSpace(req.Location),
		Status:              "UNDER_REVIEW",
		AssignedCounselorID: &cid,
	}
	err := database.DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(&report).Error; err != nil {
			return err
		}
		return tx.Create(&model.ConcernReportReporter{
			ReportID:                     report.ID,
			ExternalReporterName:         strings.TrimSpace(req.ExternalReporterName),
			ExternalReporterRelationship: strings.TrimSpace(req.ExternalReporterRelationship),
			ExternalContact:              strings.TrimSpace(req.ExternalContact),
		}).Error
	})
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed logging external concern"})
		return
	}

	middleware.LogClinicalAudit(c, "CREATE_EXTERNAL_CONCERN", report.SubjectStudentID, "ConcernReport", &report.ID, fmt.Sprintf(`{"relationship":"%s"}`, req.ExternalReporterRelationship))
	c.JSON(http.StatusCreated, report)
}

func counselorCanAccessConcern(u model.User, rpt model.ConcernReport) bool {
	if u.Role != model.RoleCounselor || u.AssignedGradeStart == nil || u.AssignedGradeEnd == nil {
		return true
	}
	if rpt.AssignedCounselorID != nil && *rpt.AssignedCounselorID == u.ID {
		return true
	}
	if rpt.SubjectGradeLevel == nil {
		return true
	}
	return counselorCanAccessGrade(u, *rpt.SubjectGradeLevel)
}

func UpdateCounselorConcern(c *gin.Context) {
	u, _ := getCurrentUser(c)
	idInt, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid concern ID"})
		return
	}
	var rpt model.ConcernReport
	if err := database.DB.First(&rpt, idInt).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Concern report not found"})
		return
	}
	if !counselorCanAccessConcern(u, rpt) {
		c.JSON(http.StatusForbidden, gin.H{"error": "Concern report belongs to a grade level outside your counselor grade-pair assignment"})
		return
	}

	var req struct {
		Status                   *string `json:"status"`
		GCNotes                  *string `json:"gc_notes"`
		EscalatedToTeacher       *bool   `json:"escalated_to_teacher"`
		EscalatedTeacherID       *uint   `json:"escalated_teacher_id"`
		DiscloseReporterIdentity *bool   `json:"disclose_reporter_identity"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid update payload"})
		return
	}

	if req.Status != nil {
		rpt.Status = strings.ToUpper(strings.TrimSpace(*req.Status))
	}
	if req.GCNotes != nil {
		rpt.GCNotes = strings.TrimSpace(*req.GCNotes)
	}
	if req.EscalatedToTeacher != nil {
		rpt.EscalatedToTeacher = *req.EscalatedToTeacher
	}
	if req.EscalatedTeacherID != nil {
		rpt.EscalatedTeacherID = req.EscalatedTeacherID
	}
	if req.DiscloseReporterIdentity != nil {
		rpt.DiscloseReporterIdentity = *req.DiscloseReporterIdentity
	}

	database.DB.Save(&rpt)
	action := "UPDATE_CONCERN"
	if rpt.EscalatedToTeacher {
		action = "ESCALATE_CONCERN"
	}
	middleware.LogClinicalAudit(c, action, rpt.SubjectStudentID, "ConcernReport", &rpt.ID, fmt.Sprintf(`{"status":"%s","disclose":%t}`, rpt.Status, rpt.DiscloseReporterIdentity))

	c.JSON(http.StatusOK, rpt)
}

func GetCounselorCases(c *gin.Context) {
	u, _ := getCurrentUser(c)
	var cases []model.CounselingCase
	database.DB.
		Preload("Student.StudentProfile.Class").
		Preload("Encounters", func(db *gorm.DB) *gorm.DB {
			return db.Order("encounter_date desc")
		}).
		Order("updated_at desc").
		Find(&cases)

	out := []model.CounselingCase{}
	for _, cs := range cases {
		if cs.Student != nil && cs.Student.Role != model.RoleStudent {
			continue
		}
		grade := 0
		if cs.Student != nil && cs.Student.StudentProfile != nil && cs.Student.StudentProfile.Class != nil {
			grade = cs.Student.StudentProfile.Class.GradeLevel
		}
		if counselorCanAccessGrade(u, grade) || cs.CounselorID == u.ID {
			out = append(out, cs)
		}
	}
	c.JSON(http.StatusOK, gin.H{"cases": out})
}

func CreateCounselingCase(c *gin.Context) {
	u, _ := getCurrentUser(c)
	var req struct {
		StudentID         uint   `json:"student_id" binding:"required"`
		CaseTitle         string `json:"case_title" binding:"required"`
		Stage             string `json:"stage"`
		ConfidentialNotes string `json:"confidential_notes" binding:"required"`
		ParentNotified    bool   `json:"parent_notified"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Student, title, and confidential notes are required"})
		return
	}
	if _, statusCode, errMsg := verifyCounselorStudentAccess(u, req.StudentID); errMsg != "" {
		c.JSON(statusCode, gin.H{"error": errMsg})
		return
	}

	stage := strings.ToUpper(strings.TrimSpace(req.Stage))
	if stage == "" {
		stage = "INTAKE"
	}
	cs := model.CounselingCase{
		StudentID:         req.StudentID,
		CounselorID:       u.ID,
		CaseTitle:         strings.TrimSpace(req.CaseTitle),
		Stage:             stage,
		ConfidentialNotes: strings.TrimSpace(req.ConfidentialNotes),
		ParentNotified:    req.ParentNotified,
	}
	database.DB.Create(&cs)
	sid := cs.StudentID
	middleware.LogClinicalAudit(c, "CASE_CREATED", &sid, "CounselingCase", &cs.ID, fmt.Sprintf(`{"stage":"%s"}`, cs.Stage))

	database.DB.Preload("Student.StudentProfile.Class").First(&cs, cs.ID)
	c.JSON(http.StatusCreated, cs)
}

func UpdateCounselingCase(c *gin.Context) {
	u, _ := getCurrentUser(c)
	idInt, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid case ID"})
		return
	}
	var cs model.CounselingCase
	if err := database.DB.First(&cs, idInt).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Counseling case not found"})
		return
	}
	if _, statusCode, errMsg := verifyCounselorStudentAccess(u, cs.StudentID); errMsg != "" {
		c.JSON(statusCode, gin.H{"error": errMsg})
		return
	}

	var req struct {
		CaseTitle         *string `json:"case_title"`
		Stage             *string `json:"stage"`
		ConfidentialNotes *string `json:"confidential_notes"`
		ParentNotified    *bool   `json:"parent_notified"`
		PTCDate           *string `json:"ptc_date"`
		SWCRecommendation *string `json:"swc_recommendation"`
		PrincipalAction   *string `json:"principal_action"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid update body"})
		return
	}

	if req.CaseTitle != nil {
		cs.CaseTitle = strings.TrimSpace(*req.CaseTitle)
	}
	if req.Stage != nil {
		cs.Stage = strings.ToUpper(strings.TrimSpace(*req.Stage))
	}
	if req.ConfidentialNotes != nil {
		cs.ConfidentialNotes = strings.TrimSpace(*req.ConfidentialNotes)
	}
	if req.ParentNotified != nil {
		cs.ParentNotified = *req.ParentNotified
	}
	if req.PTCDate != nil && strings.TrimSpace(*req.PTCDate) != "" {
		if parsed, err := time.Parse("2006-01-02", strings.TrimSpace(*req.PTCDate)); err == nil {
			cs.PTCDate = &parsed
		}
	}
	if req.SWCRecommendation != nil {
		cs.SWCRecommendation = strings.TrimSpace(*req.SWCRecommendation)
	}
	if req.PrincipalAction != nil {
		cs.PrincipalAction = strings.TrimSpace(*req.PrincipalAction)
	}

	database.DB.Save(&cs)
	sid := cs.StudentID
	middleware.LogClinicalAudit(c, "CASE_UPDATED", &sid, "CounselingCase", &cs.ID, fmt.Sprintf(`{"stage":"%s"}`, cs.Stage))
	database.DB.Preload("Student.StudentProfile.Class").Preload("Encounters").First(&cs, cs.ID)
	c.JSON(http.StatusOK, cs)
}

func CreateCaseEncounter(c *gin.Context) {
	u, _ := getCurrentUser(c)
	idInt, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid case ID"})
		return
	}
	var cs model.CounselingCase
	if err := database.DB.First(&cs, idInt).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Case not found"})
		return
	}
	if _, statusCode, errMsg := verifyCounselorStudentAccess(u, cs.StudentID); errMsg != "" {
		c.JSON(statusCode, gin.H{"error": errMsg})
		return
	}

	var req struct {
		EncounterDate  string `json:"encounter_date"`
		Mode           string `json:"mode"`
		Notes          string `json:"notes" binding:"required"`
		FollowUpNeeded bool   `json:"follow_up_needed"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Encounter notes required"})
		return
	}
	dt := time.Now()
	if strings.TrimSpace(req.EncounterDate) != "" {
		if parsed, err := time.Parse("2006-01-02", strings.TrimSpace(req.EncounterDate)); err == nil {
			dt = parsed
		}
	}
	mode := strings.ToUpper(strings.TrimSpace(req.Mode))
	if mode == "" {
		mode = "IN_PERSON"
	}

	enc := model.CaseEncounter{
		CaseID:         cs.ID,
		CounselorID:    u.ID,
		EncounterDate:  dt,
		Mode:           mode,
		Notes:          strings.TrimSpace(req.Notes),
		FollowUpNeeded: req.FollowUpNeeded,
	}
	database.DB.Create(&enc)
	sid := cs.StudentID
	middleware.LogClinicalAudit(c, "CASE_UPDATED", &sid, "CaseEncounter", &enc.ID, fmt.Sprintf(`{"mode":"%s"}`, mode))

	c.JSON(http.StatusCreated, enc)
}

func GetCounselorFormalIncidents(c *gin.Context) {
	u, _ := getCurrentUser(c)
	var incidents []model.FormalIncident
	q := database.DB.Preload("Student.StudentProfile.Class").Preload("FiledBy").Preload("AssignedGLC").Preload("AssignedSWC").Order("date_filed desc")
	if u.Role == model.RoleCounselor && u.AssignedGradeStart != nil && u.AssignedGradeEnd != nil {
		q = q.Where("grade_level BETWEEN ? AND ?", *u.AssignedGradeStart, *u.AssignedGradeEnd)
	}
	q.Find(&incidents)
	c.JSON(http.StatusOK, gin.H{"incidents": annotateIncidentSLA(incidents)})
}

func GetCounselorAlerts(c *gin.Context) {
	c.JSON(http.StatusOK, gin.H{"alerts": service.GetRecentAlerts()})
}

func GetClinicalAuditLogs(c *gin.Context) {
	var logs []model.ClinicalAuditLog
	database.DB.Order("created_at desc").Limit(250).Find(&logs)
	c.JSON(http.StatusOK, gin.H{"logs": logs})
}
