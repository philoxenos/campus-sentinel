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

// GetTeacherClasses returns advised classes for Teachers, or school-wide classes for elevated RBAC roles.
func GetTeacherClasses(c *gin.Context) {
	u, _ := getCurrentUser(c)
	var classes []model.Class
	q := database.DB.Order("grade_level asc, section_name asc")
	if u.Role == model.RoleTeacher {
		q = q.Where("adviser_id = ?", u.ID)
	}
	q.Find(&classes)

	classIDs := make([]uint, 0, len(classes))
	for _, cls := range classes {
		classIDs = append(classIDs, cls.ID)
	}

	type rosterStudent struct {
		ID                 uint   `json:"id"`
		StudentIDNumber    string `json:"student_id_number"`
		FirstName          string `json:"first_name"`
		LastName           string `json:"last_name"`
		Email              string `json:"email"`
		AvatarURL          string `json:"avatar_url"`
		ClassID            uint   `json:"class_id"`
		GradeLevel         int    `json:"grade_level"`
		SectionName        string `json:"section_name"`
		ConsentStatus      string `json:"consent_status"`
		StudentAssent      bool   `json:"student_assent"`
		AbsenceCount30d    int64  `json:"absence_count_30d"`
		HasUnreviewedFlags bool   `json:"has_unreviewed_flags"`
	}

	roster := []rosterStudent{}
	if len(classIDs) > 0 {
		var profiles []model.StudentProfile
		database.DB.
			Preload("User.ConsentRecord").
			Preload("Class").
			Where("class_id IN ? AND lifecycle_status = ?", classIDs, "ACTIVE").
			Find(&profiles)

		window30 := time.Now().AddDate(0, 0, -30).Format("2006-01-02")
		for _, p := range profiles {
			if p.User == nil || p.Class == nil || !p.User.IsActive || p.User.Role != model.RoleStudent {
				continue
			}
			consentStatus := "PENDING"
			assent := false
			if p.User.ConsentRecord != nil {
				consentStatus = p.User.ConsentRecord.Status
				assent = p.User.ConsentRecord.StudentAssent
			}
			var absCount int64
			database.DB.Model(&model.AbsenceLog{}).
				Where("student_id = ? AND absence_date >= ?", p.UserID, window30).
				Count(&absCount)

			var flaggedAbs int64
			database.DB.Model(&model.AbsenceLog{}).
				Where("student_id = ? AND flagged = ? AND reviewed_at IS NULL", p.UserID, true).
				Count(&flaggedAbs)

			roster = append(roster, rosterStudent{
				ID:                 p.UserID,
				StudentIDNumber:    p.StudentIDNumber,
				FirstName:          p.User.FirstName,
				LastName:           p.User.LastName,
				Email:              p.User.Email,
				AvatarURL:          p.User.AvatarURL,
				ClassID:            p.ClassID,
				GradeLevel:         p.Class.GradeLevel,
				SectionName:        p.Class.SectionName,
				ConsentStatus:      consentStatus,
				StudentAssent:      assent,
				AbsenceCount30d:    absCount,
				HasUnreviewedFlags: flaggedAbs > 0,
			})
		}
	}

	c.JSON(http.StatusOK, gin.H{
		"classes": classes,
		"roster":  roster,
	})
}

func GetTeacherAbsences(c *gin.Context) {
	u, _ := getCurrentUser(c)
	var logs []model.AbsenceLog
	q := database.DB.
		Preload("Student").
		Joins("JOIN classes ON classes.id = absence_logs.class_id").
		Order("absence_logs.absence_date desc, absence_logs.created_at desc").
		Limit(200)
	if u.Role == model.RoleTeacher {
		q = q.Where("classes.adviser_id = ?", u.ID)
	}
	q.Find(&logs)

	c.JSON(http.StatusOK, gin.H{"absences": logs})
}

func LogAbsence(c *gin.Context) {
	u, _ := getCurrentUser(c)
	var req struct {
		StudentID   uint   `json:"student_id" binding:"required"`
		AbsenceDate string `json:"absence_date"`
		Reason      string `json:"reason"`
		IsExcused   bool   `json:"is_excused"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Student ID is required"})
		return
	}

	student, err := loadStudentWithClass(req.StudentID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Student not found"})
		return
	}
	if u.Role == model.RoleTeacher && !verifyTeacherAdvisesStudent(u.ID, student) {
		c.JSON(http.StatusForbidden, gin.H{"error": "Teachers may only log absences for students in their assigned advisory classes"})
		return
	}
	if student.StudentProfile == nil || student.StudentProfile.ClassID == 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Target student is not assigned to an active class"})
		return
	}

	dateStr := strings.TrimSpace(req.AbsenceDate)
	if dateStr == "" {
		dateStr = time.Now().Format("2006-01-02")
	}

	var entry model.AbsenceLog
	if err := database.DB.Where("student_id = ? AND absence_date = ?", student.ID, dateStr).First(&entry).Error; err == nil {
		entry.Reason = strings.TrimSpace(req.Reason)
		entry.IsExcused = req.IsExcused
		entry.TeacherID = u.ID
		database.DB.Save(&entry)
	} else {
		entry = model.AbsenceLog{
			StudentID:   student.ID,
			ClassID:     student.StudentProfile.ClassID,
			TeacherID:   u.ID,
			AbsenceDate: dateStr,
			Reason:      strings.TrimSpace(req.Reason),
			IsExcused:   req.IsExcused,
		}
		if err := database.DB.Create(&entry).Error; err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed logging absence"})
			return
		}
	}

	eval, _ := service.EvaluateStudentRisk(database.DB, student.ID)
	riskLevel := "LOW"
	if eval != nil {
		riskLevel = eval.RiskLevel
	}
	database.DB.First(&entry, entry.ID)

	middleware.LogSecurityAudit(c, "ABSENCE_LOGGED", "AbsenceLog", &entry.ID, fmt.Sprintf(`{"student_id":%d,"date":"%s"}`, student.ID, dateStr))
	c.JSON(http.StatusCreated, gin.H{
		"absence":    entry,
		"risk_level": riskLevel,
	})
}

func DeleteAbsence(c *gin.Context) {
	u, _ := getCurrentUser(c)
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid absence ID"})
		return
	}
	var entry model.AbsenceLog
	if err := database.DB.First(&entry, id).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Absence entry not found"})
		return
	}
	student, err := loadStudentWithClass(entry.StudentID)
	if u.Role == model.RoleTeacher && (err != nil || !verifyTeacherAdvisesStudent(u.ID, student)) {
		c.JSON(http.StatusForbidden, gin.H{"error": "Forbidden"})
		return
	}
	database.DB.Delete(&entry)
	if student != nil {
		_, _ = service.EvaluateStudentRisk(database.DB, student.ID)
	}
	c.JSON(http.StatusOK, gin.H{"deleted": true})
}

func GetTeacherMoodFlags(c *gin.Context) {
	u, _ := getCurrentUser(c)
	var flags []model.TeacherMoodCheckIn
	q := database.DB.
		Preload("Student").
		Joins("JOIN student_profiles ON student_profiles.user_id = teacher_mood_check_ins.student_id").
		Joins("JOIN classes ON classes.id = student_profiles.class_id").
		Order("teacher_mood_check_ins.check_date desc, teacher_mood_check_ins.created_at desc").
		Limit(200)
	if u.Role == model.RoleTeacher {
		q = q.Where("classes.adviser_id = ?", u.ID)
	}
	q.Find(&flags)
	c.JSON(http.StatusOK, gin.H{"mood_flags": flags})
}

func LogTeacherMoodFlag(c *gin.Context) {
	u, _ := getCurrentUser(c)
	var req struct {
		StudentID    uint   `json:"student_id" binding:"required"`
		CheckDate    string `json:"check_date"`
		MoodSelected string `json:"mood_selected" binding:"required"` // HAPPY, OKAY, SAD, ANGRY, ANXIOUS
		Notes        string `json:"notes"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Student and mood selection are required"})
		return
	}
	mood := strings.ToUpper(strings.TrimSpace(req.MoodSelected))
	switch mood {
	case "HAPPY", "OKAY", "SAD", "ANGRY", "ANXIOUS":
	default:
		c.JSON(http.StatusBadRequest, gin.H{"error": "Mood must be HAPPY, OKAY, SAD, ANGRY, or ANXIOUS"})
		return
	}

	student, err := loadStudentWithClass(req.StudentID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Student not found"})
		return
	}
	if u.Role == model.RoleTeacher && !verifyTeacherAdvisesStudent(u.ID, student) {
		c.JSON(http.StatusForbidden, gin.H{"error": "Teachers may only flag observed moods for students in their advisory classes"})
		return
	}

	dateStr := strings.TrimSpace(req.CheckDate)
	if dateStr == "" {
		dateStr = time.Now().Format("2006-01-02")
	}

	item := model.TeacherMoodCheckIn{
		StudentID:    student.ID,
		TeacherID:    u.ID,
		CheckDate:    dateStr,
		MoodSelected: mood,
		Notes:        strings.TrimSpace(req.Notes),
	}
	database.DB.Create(&item)
	eval, _ := service.EvaluateStudentRisk(database.DB, student.ID)
	riskLevel := "LOW"
	if eval != nil {
		riskLevel = eval.RiskLevel
	}
	database.DB.First(&item, item.ID)

	c.JSON(http.StatusCreated, gin.H{
		"mood_flag":  item,
		"risk_level": riskLevel,
	})
}

func GetTeacherObservations(c *gin.Context) {
	u, _ := getCurrentUser(c)
	var obs []model.BehavioralObservation
	q := database.DB.Preload("Student").Preload("Observer").Order("created_at desc").Limit(100)
	if u.Role == model.RoleTeacher {
		q = q.Where("observer_id = ?", u.ID)
	}
	q.Find(&obs)
	c.JSON(http.StatusOK, gin.H{"observations": obs})
}

func CreateObservation(c *gin.Context) {
	u, _ := getCurrentUser(c)
	var req struct {
		StudentID       uint   `json:"student_id" binding:"required"`
		ObservationDate string `json:"observation_date"`
		Category        string `json:"category" binding:"required"`
		Details         string `json:"details" binding:"required"`
		Severity        string `json:"severity"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Student ID, category, and details are required"})
		return
	}
	if _, err := loadStudentWithClass(req.StudentID); err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Target student not found"})
		return
	}

	dateStr := strings.TrimSpace(req.ObservationDate)
	if dateStr == "" {
		dateStr = time.Now().Format("2006-01-02")
	}
	sev := strings.ToUpper(strings.TrimSpace(req.Severity))
	if sev == "" {
		sev = "MILD"
	}

	obs := model.BehavioralObservation{
		StudentID:       req.StudentID,
		ObserverID:      u.ID,
		ObservationDate: dateStr,
		Category:        strings.ToUpper(strings.TrimSpace(req.Category)),
		Details:         strings.TrimSpace(req.Details),
		Severity:        sev,
	}
	database.DB.Create(&obs)
	_, _ = service.EvaluateStudentRisk(database.DB, req.StudentID)
	database.DB.Preload("Student").First(&obs, obs.ID)

	c.JSON(http.StatusCreated, gin.H{"observation": obs})
}

// CreateConcernReport handles named informal concerns with isolated Reporter storage (PMP 5.6).
func CreateConcernReport(c *gin.Context) {
	u, _ := getCurrentUser(c)
	var req struct {
		SubjectStudentID   *uint  `json:"subject_student_id"`
		SubjectStudentName string `json:"subject_student_name"`
		Category           string `json:"category" binding:"required"`
		Location           string `json:"location"`
		ObservationDetails string `json:"observation_details" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Category and observation details are required"})
		return
	}

	subjectName := strings.TrimSpace(req.SubjectStudentName)
	var subjectGrade *int
	if req.SubjectStudentID != nil && *req.SubjectStudentID > 0 {
		student, err := loadStudentWithClass(*req.SubjectStudentID)
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Selected subject student was not found in the active directory"})
			return
		}
		subjectName = fmt.Sprintf("%s %s", student.FirstName, student.LastName)
		if student.StudentProfile != nil && student.StudentProfile.Class != nil {
			g := student.StudentProfile.Class.GradeLevel
			subjectGrade = &g
		}
	} else if subjectName == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Please select a student or enter the student's name"})
		return
	}

	reporterType := "PEER"
	switch u.Role {
	case model.RoleTeacher:
		reporterType = "TEACHER"
	case model.RoleCounselor, model.RolePrincipal, model.RoleAdmin:
		reporterType = "EXTERNAL"
	}

	var assignedCounselor *uint
	if subjectGrade != nil {
		assignedCounselor = findCounselorForGrade(*subjectGrade)
	}

	report := model.ConcernReport{
		TrackingCode:        generateCode("CON"),
		SubjectStudentID:    req.SubjectStudentID,
		SubjectStudentName:  subjectName,
		SubjectGradeLevel:   subjectGrade,
		ReporterType:        reporterType,
		Category:            strings.ToUpper(strings.TrimSpace(req.Category)),
		ObservationDetails:  strings.TrimSpace(req.ObservationDetails),
		Location:            strings.TrimSpace(req.Location),
		Status:              "SUBMITTED",
		AssignedCounselorID: assignedCounselor,
	}

	err := database.DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(&report).Error; err != nil {
			return err
		}
		uid := u.ID
		return tx.Create(&model.ConcernReportReporter{
			ReportID:       report.ID,
			ReporterUserID: &uid,
		}).Error
	})
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed saving concern report"})
		return
	}

	c.JSON(http.StatusCreated, report)
}

func GetMyConcerns(c *gin.Context) {
	u, _ := getCurrentUser(c)
	var repLinks []model.ConcernReportReporter
	database.DB.Where("reporter_user_id = ?", u.ID).Find(&repLinks)
	ids := make([]uint, 0, len(repLinks))
	for _, l := range repLinks {
		ids = append(ids, l.ReportID)
	}

	reports := []model.ConcernReport{}
	if len(ids) > 0 {
		database.DB.Where("id IN ?", ids).Order("created_at desc").Find(&reports)
	}
	c.JSON(http.StatusOK, gin.H{"concerns": reports})
}

// GetTeacherEscalatedConcerns strictly enforces DiscloseReporterIdentity before revealing reporter PII (PMP 5.6).
func GetTeacherEscalatedConcerns(c *gin.Context) {
	u, _ := getCurrentUser(c)
	var reports []model.ConcernReport
	q := database.DB.Where("escalated_to_teacher = ?", true).Order("updated_at desc")
	if u.Role == model.RoleTeacher {
		q = q.Where("escalated_teacher_id = ?", u.ID)
	}
	q.Find(&reports)

	type sanitizedConcern struct {
		ID                       uint      `json:"id"`
		TrackingCode             string    `json:"tracking_code"`
		SubjectStudentID         *uint     `json:"subject_student_id"`
		SubjectStudentName       string    `json:"subject_student_name"`
		SubjectGradeLevel        *int      `json:"subject_grade_level"`
		ReporterType             string    `json:"reporter_type"`
		Category                 string    `json:"category"`
		ObservationDetails       string    `json:"observation_details"`
		Location                 string    `json:"location"`
		Status                   string    `json:"status"`
		GCNotes                  string    `json:"gc_notes"`
		DiscloseReporterIdentity bool      `json:"disclose_reporter_identity"`
		ReporterDisclosed        bool      `json:"reporter_disclosed"`
		ReporterName             string    `json:"reporter_name,omitempty"`
		ReporterEmail            string    `json:"reporter_email,omitempty"`
		CreatedAt                time.Time `json:"created_at"`
	}

	out := make([]sanitizedConcern, 0, len(reports))
	for _, rpt := range reports {
		dto := sanitizedConcern{
			ID:                       rpt.ID,
			TrackingCode:             rpt.TrackingCode,
			SubjectStudentID:         rpt.SubjectStudentID,
			SubjectStudentName:       rpt.SubjectStudentName,
			SubjectGradeLevel:        rpt.SubjectGradeLevel,
			ReporterType:             rpt.ReporterType,
			Category:                 rpt.Category,
			ObservationDetails:       rpt.ObservationDetails,
			Location:                 rpt.Location,
			Status:                   rpt.Status,
			GCNotes:                  rpt.GCNotes,
			DiscloseReporterIdentity: rpt.DiscloseReporterIdentity,
			ReporterDisclosed:        rpt.DiscloseReporterIdentity,
			CreatedAt:                rpt.CreatedAt,
		}
		if rpt.DiscloseReporterIdentity {
			var link model.ConcernReportReporter
			if err := database.DB.Preload("ReporterUser").Where("report_id = ?", rpt.ID).First(&link).Error; err == nil {
				if link.ReporterUser != nil {
					dto.ReporterName = fmt.Sprintf("%s %s", link.ReporterUser.FirstName, link.ReporterUser.LastName)
					dto.ReporterEmail = link.ReporterUser.Email
				} else if link.ExternalReporterName != "" {
					dto.ReporterName = link.ExternalReporterName
					dto.ReporterEmail = link.ExternalContact
				}
			}
		}
		out = append(out, dto)
	}
	c.JSON(http.StatusOK, gin.H{"concerns": out})
}

func CreatePublicConcern(c *gin.Context) {
	if !strings.EqualFold(database.GetSetting(database.DB, "allow_public_submissions", "false"), "true") {
		c.JSON(http.StatusForbidden, gin.H{"error": "Public unauthenticated concern submissions are disabled by institution policy. Please sign in to report a concern."})
		return
	}

	var req struct {
		SubjectStudentID     *uint  `json:"subject_student_id"`
		SubjectStudentName   string `json:"subject_student_name"`
		SubjectGradeLevel    *int   `json:"subject_grade_level"`
		ReporterName         string `json:"reporter_name"`
		ReporterRelationship string `json:"reporter_relationship"`
		ReporterContact      string `json:"reporter_contact"`
		Category             string `json:"category" binding:"required"`
		Location             string `json:"location"`
		ObservationDetails   string `json:"observation_details" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Category and details are required"})
		return
	}

	var assignedCounselor *uint
	if req.SubjectGradeLevel != nil {
		assignedCounselor = findCounselorForGrade(*req.SubjectGradeLevel)
	}

	report := model.ConcernReport{
		TrackingCode:        generateCode("PUB"),
		SubjectStudentID:    req.SubjectStudentID,
		SubjectStudentName:  strings.TrimSpace(req.SubjectStudentName),
		SubjectGradeLevel:   req.SubjectGradeLevel,
		ReporterType:        "PUBLIC_GUEST",
		Category:            strings.ToUpper(strings.TrimSpace(req.Category)),
		ObservationDetails:  strings.TrimSpace(req.ObservationDetails),
		Location:            strings.TrimSpace(req.Location),
		Status:              "SUBMITTED",
		AssignedCounselorID: assignedCounselor,
	}

	err := database.DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(&report).Error; err != nil {
			return err
		}
		return tx.Create(&model.ConcernReportReporter{
			ReportID:                     report.ID,
			ExternalReporterName:         strings.TrimSpace(req.ReporterName),
			ExternalReporterRelationship: strings.TrimSpace(req.ReporterRelationship),
			ExternalContact:              strings.TrimSpace(req.ReporterContact),
		}).Error
	})
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed saving report"})
		return
	}

	middleware.LogSecurityAudit(c, "PUBLIC_CONCERN_SUBMITTED", "ConcernReport", &report.ID, fmt.Sprintf(`{"tracking_code":"%s"}`, report.TrackingCode))
	c.JSON(http.StatusCreated, gin.H{"tracking_code": report.TrackingCode, "status": report.Status})
}

func TrackPublicConcern(c *gin.Context) {
	code := strings.ToUpper(strings.TrimSpace(c.Param("code")))
	var rpt model.ConcernReport
	if err := database.DB.Where("UPPER(tracking_code) = ?", code).First(&rpt).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Tracking code not found"})
		return
	}
	// Strictly sanitized status-only output with zero PII
	c.JSON(http.StatusOK, gin.H{
		"tracking_code": rpt.TrackingCode,
		"status":        rpt.Status,
		"category":      rpt.Category,
		"created_at":    rpt.CreatedAt,
		"updated_at":    rpt.UpdatedAt,
	})
}
