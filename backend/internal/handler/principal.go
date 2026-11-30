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

// GetPrincipalDashboard returns strictly AGGREGATE institutional metrics (ZERO student PII per Option A).
func GetPrincipalDashboard(c *gin.Context) {
	var totalStudents int64
	database.DB.Model(&model.StudentProfile{}).Where("lifecycle_status = ?", "ACTIVE").Count(&totalStudents)

	var consentsGiven, consentsPending, consentsWithdrawn int64
	database.DB.Model(&model.ConsentRecord{}).Where("status = ?", "GIVEN").Count(&consentsGiven)
	database.DB.Model(&model.ConsentRecord{}).Where("status = ?", "PENDING").Count(&consentsPending)
	database.DB.Model(&model.ConsentRecord{}).Where("status = ?", "WITHDRAWN").Count(&consentsWithdrawn)

	type tierRow struct {
		RiskLevel string `json:"risk_level"`
		Count     int64  `json:"count"`
	}
	var riskDist []tierRow
	database.DB.Model(&model.RiskEvaluation{}).Select("risk_level, count(*) as count").Group("risk_level").Scan(&riskDist)

	type gradeRiskRow struct {
		GradeLevel int    `json:"grade_level"`
		Section    string `json:"section_name"`
		RiskLevel  string `json:"risk_level"`
		Count      int64  `json:"count"`
	}
	var gradeBreakdown []gradeRiskRow
	database.DB.Table("risk_evaluations").
		Select("classes.grade_level, classes.section_name, risk_evaluations.risk_level, count(*) as count").
		Joins("JOIN student_profiles ON student_profiles.user_id = risk_evaluations.student_id").
		Joins("JOIN classes ON classes.id = student_profiles.class_id").
		Where("student_profiles.lifecycle_status = ?", "ACTIVE").
		Group("classes.grade_level, classes.section_name, risk_evaluations.risk_level").
		Order("classes.grade_level asc, classes.section_name asc").
		Scan(&gradeBreakdown)

	var totalAbsences30d int64
	window30 := time.Now().AddDate(0, 0, -30).Format("2006-01-02")
	database.DB.Model(&model.AbsenceLog{}).Where("absence_date >= ?", window30).Count(&totalAbsences30d)

	var openConcernsCount, resolvedConcernsCount int64
	database.DB.Model(&model.ConcernReport{}).Where("status IN ('SUBMITTED','UNDER_REVIEW','ESCALATED')").Count(&openConcernsCount)
	database.DB.Model(&model.ConcernReport{}).Where("status IN ('RESOLVED','DISMISSED')").Count(&resolvedConcernsCount)

	var incAwaitingPrincipal, incMajorTotal, incMinorTotal, incOverdue int64
	database.DB.Model(&model.FormalIncident{}).Where("status = ?", "PRINCIPAL_REVIEW").Count(&incAwaitingPrincipal)
	database.DB.Model(&model.FormalIncident{}).Where("classification = ?", "MAJOR").Count(&incMajorTotal)
	database.DB.Model(&model.FormalIncident{}).Where("classification = ?", "MINOR").Count(&incMinorTotal)
	database.DB.Model(&model.FormalIncident{}).Where("date_resolved IS NULL AND sla_due_date < ?", time.Now()).Count(&incOverdue)

	c.JSON(http.StatusOK, gin.H{
		"summary": gin.H{
			"active_students":            totalStudents,
			"consents_given":             consentsGiven,
			"consents_pending":           consentsPending,
			"consents_withdrawn":         consentsWithdrawn,
			"absences_last_30_days":      totalAbsences30d,
			"open_concerns":              openConcernsCount,
			"resolved_concerns":          resolvedConcernsCount,
			"incidents_awaiting_decision": incAwaitingPrincipal,
			"incidents_major_total":      incMajorTotal,
			"incidents_minor_total":      incMinorTotal,
			"incidents_sla_overdue":      incOverdue,
		},
		"risk_distribution": riskDist,
		"grade_breakdown":   gradeBreakdown,
	})
}

// GetPrincipalIncidents returns Major Formal Incidents awaiting or completed with Principal decision (PMP 5.10).
// Subject student identity is exposed strictly inside this formal disciplinary docket.
func GetPrincipalIncidents(c *gin.Context) {
	var incidents []model.FormalIncident
	database.DB.
		Preload("Student.StudentProfile.Class").
		Preload("FiledBy").
		Preload("AssignedGLC").
		Preload("AssignedSWC").
		Where("status = ? OR classification = ?", "PRINCIPAL_REVIEW", "MAJOR").
		Order("date_filed desc").
		Find(&incidents)

	c.JSON(http.StatusOK, gin.H{"incidents": annotateIncidentSLA(incidents)})
}

func DecidePrincipalIncident(c *gin.Context) {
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
	if inc.Status != "PRINCIPAL_REVIEW" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Incident is not awaiting Principal sanction decision"})
		return
	}

	var req struct {
		PrincipalDecision string `json:"principal_decision" binding:"required"`
		ParentContacted   bool   `json:"parent_contacted"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Formal decision text is required"})
		return
	}

	now := time.Now()
	inc.PrincipalDecision = strings.TrimSpace(req.PrincipalDecision)
	inc.Status = "RESOLVED"
	inc.DateResolved = &now
	if req.ParentContacted && !inc.ParentContacted {
		inc.ParentContacted = true
		inc.ParentContactDate = &now
	}

	database.DB.Save(&inc)
	_, _ = service.EvaluateStudentRisk(database.DB, inc.StudentID)
	database.DB.Preload("Student.StudentProfile.Class").Preload("FiledBy").Preload("AssignedGLC").Preload("AssignedSWC").First(&inc, inc.ID)

	middleware.LogSecurityAudit(c, "PRINCIPAL_DECISION", "FormalIncident", &inc.ID, fmt.Sprintf(`{"ref":"%s","status":"RESOLVED"}`, inc.ReferenceCode))
	c.JSON(http.StatusOK, inc)
}
