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
)

func FileFormalIncident(c *gin.Context) {
	u, _ := getCurrentUser(c)
	var req struct {
		StudentID    uint   `json:"student_id" binding:"required"`
		Title        string `json:"title" binding:"required"`
		IncidentType string `json:"incident_type" binding:"required"`
		Location     string `json:"location" binding:"required"`
		IncidentDate string `json:"incident_date"`
		Severity     string `json:"severity"`
		Description  string `json:"description" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Student, title, incident type, location, and description are required"})
		return
	}

	student, err := loadStudentWithClass(req.StudentID)
	if err != nil || student.StudentProfile == nil || student.StudentProfile.Class == nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Target student not found in active roster"})
		return
	}

	grade := student.StudentProfile.Class.GradeLevel
	incTime := time.Now()
	if strings.TrimSpace(req.IncidentDate) != "" {
		if parsed, err := time.Parse("2006-01-02", strings.TrimSpace(req.IncidentDate)); err == nil {
			incTime = parsed
		}
	}
	sev := strings.ToUpper(strings.TrimSpace(req.Severity))
	if sev == "" {
		sev = "MODERATE"
	}

	glcID := findTeacherFlagAssignee("GLC", grade, u.ID)
	swcID := findTeacherFlagAssignee("SWC", grade, u.ID)

	inc := model.FormalIncident{
		ReferenceCode:  generateCode("INC"),
		StudentID:      student.ID,
		FiledByID:      u.ID,
		GradeLevel:     grade,
		AssignedGLCID:  glcID,
		AssignedSWCID:  swcID,
		Title:          strings.TrimSpace(req.Title),
		IncidentType:   strings.ToUpper(strings.TrimSpace(req.IncidentType)),
		Location:       strings.TrimSpace(req.Location),
		IncidentDate:   incTime,
		Severity:       sev,
		Description:    strings.TrimSpace(req.Description),
		Classification: "PENDING",
		Status:         "GLC_REVIEW",
		SLADueDate:     service.AddWorkingDays(time.Now(), 30),
		DateFiled:      time.Now(),
	}
	if err := database.DB.Create(&inc).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed filing formal incident"})
		return
	}

	_, _ = service.EvaluateStudentRisk(database.DB, student.ID)
	database.DB.Preload("Student.StudentProfile.Class").Preload("FiledBy").First(&inc, inc.ID)

	middleware.LogSecurityAudit(c, "FORMAL_INCIDENT_FILED", "FormalIncident", &inc.ID, fmt.Sprintf(`{"ref":"%s","grade":%d}`, inc.ReferenceCode, grade))
	c.JSON(http.StatusCreated, inc)
}

func GetMyFiledIncidents(c *gin.Context) {
	u, _ := getCurrentUser(c)
	var incidents []model.FormalIncident
	database.DB.
		Preload("Student.StudentProfile.Class").
		Preload("AssignedGLC").
		Preload("AssignedSWC").
		Where("filed_by_id = ?", u.ID).
		Order("date_filed desc").
		Find(&incidents)
	c.JSON(http.StatusOK, gin.H{"incidents": annotateIncidentSLA(incidents)})
}

func GetGLCIncidents(c *gin.Context) {
	u, _ := getCurrentUser(c)
	var incidents []model.FormalIncident
	q := database.DB.
		Preload("Student.StudentProfile.Class").
		Preload("FiledBy").
		Preload("AssignedSWC").
		Order("date_filed desc")

	if u.Role == model.RoleTeacher && u.GLCGradeLevel != nil {
		q = q.Where("grade_level = ? OR assigned_glc_id = ?", *u.GLCGradeLevel, u.ID)
	}
	q.Find(&incidents)
	c.JSON(http.StatusOK, gin.H{"incidents": annotateIncidentSLA(incidents)})
}

func ClassifyIncidentByGLC(c *gin.Context) {
	u, _ := getCurrentUser(c)
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid incident ID"})
		return
	}

	var inc model.FormalIncident
	if err := database.DB.First(&inc, id).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Formal incident not found"})
		return
	}

	// Co-GLC conflict-of-interest separation (PMP 5.10)
	if inc.FiledByID == u.ID {
		c.JSON(http.StatusForbidden, gin.H{"error": "Conflict of interest: the staff member who filed this incident cannot perform GLC classification; assign a co-GLC."})
		return
	}

	if inc.Status != "FILED" && inc.Status != "GLC_REVIEW" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Incident has already been classified past GLC review"})
		return
	}

	var req struct {
		Classification    string `json:"classification" binding:"required"` // MINOR, MAJOR
		GLCNotes          string `json:"glc_notes"`
		SettlementDetails string `json:"settlement_details"`
		ParentContacted   bool   `json:"parent_contacted"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Classification (MINOR or MAJOR) is required"})
		return
	}

	classif := strings.ToUpper(strings.TrimSpace(req.Classification))
	now := time.Now()
	glcID := u.ID
	inc.AssignedGLCID = &glcID
	inc.Classification = classif
	inc.GLCNotes = strings.TrimSpace(req.GLCNotes)
	inc.SettlementDetails = strings.TrimSpace(req.SettlementDetails)
	if req.ParentContacted && !inc.ParentContacted {
		inc.ParentContacted = true
		inc.ParentContactDate = &now
	}

	switch classif {
	case "MINOR":
		inc.Status = "SETTLED"
		inc.DateResolved = &now
	case "MAJOR":
		inc.Status = "SWC_EVALUATION"
		if inc.AssignedSWCID == nil || *inc.AssignedSWCID == inc.FiledByID {
			inc.AssignedSWCID = findTeacherFlagAssignee("SWC", inc.GradeLevel, inc.FiledByID)
		}
	default:
		c.JSON(http.StatusBadRequest, gin.H{"error": "Classification must be MINOR or MAJOR"})
		return
	}

	database.DB.Save(&inc)
	_, _ = service.EvaluateStudentRisk(database.DB, inc.StudentID)
	database.DB.Preload("Student.StudentProfile.Class").Preload("FiledBy").Preload("AssignedGLC").Preload("AssignedSWC").First(&inc, inc.ID)

	middleware.LogSecurityAudit(c, "GLC_INCIDENT_CLASSIFIED", "FormalIncident", &inc.ID, fmt.Sprintf(`{"classification":"%s","status":"%s"}`, inc.Classification, inc.Status))
	c.JSON(http.StatusOK, inc)
}

func GetSWCIncidents(c *gin.Context) {
	u, _ := getCurrentUser(c)
	var incidents []model.FormalIncident
	q := database.DB.
		Preload("Student.StudentProfile.Class").
		Preload("FiledBy").
		Preload("AssignedGLC").
		Where("status IN ('SWC_EVALUATION','PRINCIPAL_REVIEW','RESOLVED')").
		Order("date_filed desc")

	if u.Role == model.RoleTeacher && u.SWCGradeLevel != nil {
		q = q.Where("grade_level = ? OR assigned_swc_id = ?", *u.SWCGradeLevel, u.ID)
	}
	q.Find(&incidents)
	c.JSON(http.StatusOK, gin.H{"incidents": annotateIncidentSLA(incidents)})
}

func EvaluateIncidentBySWC(c *gin.Context) {
	u, _ := getCurrentUser(c)
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid incident ID"})
		return
	}

	var inc model.FormalIncident
	if err := database.DB.First(&inc, id).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Formal incident not found"})
		return
	}
	if inc.Status != "SWC_EVALUATION" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Incident is not awaiting SWC evaluation"})
		return
	}
	if inc.FiledByID == u.ID {
		c.JSON(http.StatusForbidden, gin.H{"error": "Conflict of interest: the staff member who filed this incident cannot act as SWC evaluator"})
		return
	}

	var req struct {
		SWCRecommendation string `json:"swc_recommendation" binding:"required"`
		ParentContacted   bool   `json:"parent_contacted"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "SWC recommendation is required"})
		return
	}

	now := time.Now()
	swcID := u.ID
	inc.AssignedSWCID = &swcID
	inc.SWCRecommendation = strings.TrimSpace(req.SWCRecommendation)
	inc.Status = "PRINCIPAL_REVIEW"
	if req.ParentContacted && !inc.ParentContacted {
		inc.ParentContacted = true
		inc.ParentContactDate = &now
	}

	database.DB.Save(&inc)
	database.DB.Preload("Student.StudentProfile.Class").Preload("FiledBy").Preload("AssignedGLC").Preload("AssignedSWC").First(&inc, inc.ID)

	middleware.LogSecurityAudit(c, "SWC_INCIDENT_EVALUATED", "FormalIncident", &inc.ID, fmt.Sprintf(`{"ref":"%s","status":"PRINCIPAL_REVIEW"}`, inc.ReferenceCode))
	c.JSON(http.StatusOK, inc)
}

type incidentWithSLA struct {
	model.FormalIncident
	WorkingDaysRemaining int  `json:"working_days_remaining"`
	IsOverdue            bool `json:"is_overdue"`
}

func annotateIncidentSLA(incidents []model.FormalIncident) []incidentWithSLA {
	now := time.Now()
	out := make([]incidentWithSLA, 0, len(incidents))
	for _, inc := range incidents {
		rem := service.WorkingDaysBetween(now, inc.SLADueDate)
		overdue := inc.DateResolved == nil && rem < 0
		if inc.DateResolved != nil {
			rem = service.WorkingDaysBetween(*inc.DateResolved, inc.SLADueDate)
		}
		out = append(out, incidentWithSLA{
			FormalIncident:       inc,
			WorkingDaysRemaining: rem,
			IsOverdue:            overdue,
		})
	}
	return out
}
