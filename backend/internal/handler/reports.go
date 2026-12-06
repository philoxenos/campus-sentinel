package handler

import (
	"bytes"
	"encoding/csv"
	"fmt"
	"net/http"
	"strings"
	"time"

	"campus-sentinel/backend/internal/database"
	"campus-sentinel/backend/internal/model"
	"github.com/gin-gonic/gin"
)

func canUserSeeClinicalPII(user model.User) bool {
	return user.Role == model.RoleAdmin ||
		user.Role == model.RoleCounselor ||
		(user.EffectivePermissions != nil && user.EffectivePermissions["counselor_dashboard"])
}

func buildReportsPayload(user model.User) gin.H {
	redactPII := !canUserSeeClinicalPII(user)

	// 1. At-Risk Summary (Student PII redacted unless caller holds clinical role/permission)
	var profiles []model.StudentProfile
	database.DB.
		Preload("User").
		Preload("Class").
		Joins("JOIN users ON users.id = student_profiles.user_id").
		Where("users.role = ? AND student_profiles.lifecycle_status = ?", model.RoleStudent, "ACTIVE").
		Find(&profiles)

	tierCounts := map[string]int{"LOW": 0, "MEDIUM": 0, "HIGH": 0, "CRITICAL": 0}
	type counselorRiskRow struct {
		StudentIDNumber string `json:"student_id_number"`
		Name            string `json:"name"`
		GradeLevel      int    `json:"grade_level"`
		SectionName     string `json:"section_name"`
		RiskLevel       string `json:"risk_level"`
		TotalScore      int    `json:"total_score"`
	}
	type aggregateRiskRow struct {
		GradeLevel int    `json:"grade_level"`
		Section    string `json:"section_name"`
		RiskLevel  string `json:"risk_level"`
		Count      int    `json:"count"`
	}

	counselorRows := []counselorRiskRow{}
	aggMap := map[string]*aggregateRiskRow{}

	for _, p := range profiles {
		if p.User == nil || p.Class == nil || !p.User.IsActive || p.User.Role != model.RoleStudent {
			continue
		}
		if !counselorCanAccessGrade(user, p.Class.GradeLevel) {
			continue
		}
		var eval model.RiskEvaluation
		if err := database.DB.Where("student_id = ?", p.UserID).First(&eval).Error; err != nil {
			eval.RiskLevel = "LOW"
		}
		tierCounts[eval.RiskLevel]++

		key := fmt.Sprintf("%d-%s-%s", p.Class.GradeLevel, p.Class.SectionName, eval.RiskLevel)
		if _, ok := aggMap[key]; !ok {
			aggMap[key] = &aggregateRiskRow{
				GradeLevel: p.Class.GradeLevel,
				Section:    p.Class.SectionName,
				RiskLevel:  eval.RiskLevel,
			}
		}
		aggMap[key].Count++

		if !redactPII {
			counselorRows = append(counselorRows, counselorRiskRow{
				StudentIDNumber: p.StudentIDNumber,
				Name:            fmt.Sprintf("%s %s", p.User.FirstName, p.User.LastName),
				GradeLevel:      p.Class.GradeLevel,
				SectionName:     p.Class.SectionName,
				RiskLevel:       eval.RiskLevel,
				TotalScore:      eval.TotalScore,
			})
		}
	}

	aggRiskRows := make([]aggregateRiskRow, 0, len(aggMap))
	for _, r := range aggMap {
		aggRiskRows = append(aggRiskRows, *r)
	}

	// 2. Attendance Patterns (last 60 days)
	type attBucket struct {
		GradeLevel int    `json:"grade_level"`
		Section    string `json:"section_name"`
		Month      string `json:"month"`
		Count      int64  `json:"count"`
	}
	var attBuckets []attBucket
	database.DB.Table("absence_logs").
		Select("classes.grade_level, classes.section_name, substr(absence_logs.absence_date, 1, 7) as month, count(*) as count").
		Joins("JOIN classes ON classes.id = absence_logs.class_id").
		Group("classes.grade_level, classes.section_name, month").
		Order("month desc, classes.grade_level asc").
		Scan(&attBuckets)

	// 3. Mood & Wellness Trends (aggregated, student-only for self moods under Option 2A)
	type moodBucket struct {
		MoodSelected string `json:"mood_selected"`
		Count        int64  `json:"count"`
	}
	var teacherMoodCounts []moodBucket
	database.DB.Model(&model.TeacherMoodCheckIn{}).
		Select("mood_selected, count(*) as count").
		Group("mood_selected").
		Scan(&teacherMoodCounts)

	var selfMoodTotal int64
	database.DB.Model(&model.DailyMood{}).
		Joins("JOIN users ON users.id = daily_moods.student_id").
		Where("users.role = ?", model.RoleStudent).
		Count(&selfMoodTotal)

	// 4. Kudos & Vent Engagement (student-only cohort counts under Option 2A, zero message bodies!)
	var kudosPublic, kudosConverted, ventTotal int64
	database.DB.Model(&model.KudosWallPost{}).
		Joins("JOIN users ON users.id = kudos_wall_posts.sender_id").
		Where("kudos_wall_posts.visibility = ? AND users.role = ?", "PUBLIC", model.RoleStudent).
		Count(&kudosPublic)
	database.DB.Model(&model.KudosWallPost{}).
		Joins("JOIN users ON users.id = kudos_wall_posts.sender_id").
		Where("kudos_wall_posts.visibility = ? AND users.role = ?", "CONVERTED_TO_VENT", model.RoleStudent).
		Count(&kudosConverted)
	database.DB.Model(&model.VentEntry{}).
		Joins("JOIN users ON users.id = vent_entries.student_id").
		Where("users.role = ?", model.RoleStudent).
		Count(&ventTotal)

	type emotionBucket struct {
		Emotion string `json:"emotion"`
		Count   int64  `json:"count"`
	}
	var ventEmotions []emotionBucket
	database.DB.Model(&model.VentEntry{}).
		Joins("JOIN users ON users.id = vent_entries.student_id").
		Where("users.role = ?", model.RoleStudent).
		Select("vent_entries.matched_emotion as emotion, count(*) as count").
		Group("vent_entries.matched_emotion").
		Scan(&ventEmotions)

	// 5. Incident & Concern Volume
	type catBucket struct {
		Category string `json:"category"`
		Status   string `json:"status"`
		Count    int64  `json:"count"`
	}
	var concernVolume []catBucket
	database.DB.Model(&model.ConcernReport{}).Select("category, status, count(*) as count").Group("category, status").Scan(&concernVolume)

	var incMinor, incMajor, incResolved, incTotal int64
	database.DB.Model(&model.FormalIncident{}).Count(&incTotal)
	database.DB.Model(&model.FormalIncident{}).Where("classification = ?", "MINOR").Count(&incMinor)
	database.DB.Model(&model.FormalIncident{}).Where("classification = ?", "MAJOR").Count(&incMajor)
	database.DB.Model(&model.FormalIncident{}).Where("date_resolved IS NOT NULL").Count(&incResolved)

	// 6. Cohort Progress (RiskSnapshot across months, student-only)
	type snapshotTrend struct {
		SnapshotMonth string `json:"snapshot_month"`
		RiskLevel     string `json:"risk_level"`
		Count         int64  `json:"count"`
	}
	var cohortProgress []snapshotTrend
	database.DB.Model(&model.RiskSnapshot{}).
		Joins("JOIN users ON users.id = risk_snapshots.student_id").
		Where("users.role = ?", model.RoleStudent).
		Select("risk_snapshots.snapshot_month, risk_snapshots.risk_level, count(*) as count").
		Group("risk_snapshots.snapshot_month, risk_snapshots.risk_level").
		Order("risk_snapshots.snapshot_month desc").
		Scan(&cohortProgress)

	atRiskReport := gin.H{
		"tier_counts":    tierCounts,
		"aggregate_rows": aggRiskRows,
	}
	if !redactPII {
		atRiskReport["student_rows"] = counselorRows
	}

	return gin.H{
		"role_scope":   user.Role,
		"pii_redacted": redactPII,
		"reports": gin.H{
			"at_risk_summary": atRiskReport,
			"attendance_patterns": gin.H{
				"buckets": attBuckets,
			},
			"mood_wellness_trends": gin.H{
				"teacher_mood_flags": teacherMoodCounts,
				"self_mood_entries":  selfMoodTotal,
			},
			"kudos_vent_engagement": gin.H{
				"public_kudos":       kudosPublic,
				"converted_to_vent":  kudosConverted,
				"total_vent_entries": ventTotal,
				"emotion_breakdown":  ventEmotions,
			},
			"incident_concern_volume": gin.H{
				"concerns":        concernVolume,
				"formal_total":    incTotal,
				"formal_minor":    incMinor,
				"formal_major":    incMajor,
				"formal_resolved": incResolved,
			},
			"cohort_progress": gin.H{
				"snapshots": cohortProgress,
			},
		},
	}
}

func GetReportsOverview(c *gin.Context) {
	u, _ := getCurrentUser(c)
	c.JSON(http.StatusOK, buildReportsPayload(u))
}

func ExportReportCSV(c *gin.Context) {
	u, _ := getCurrentUser(c)
	reportType := strings.ToLower(strings.TrimSpace(c.Query("type")))
	if reportType == "" {
		reportType = "at-risk"
	}

	var buf bytes.Buffer
	// Write UTF-8 BOM for Microsoft Excel compatibility (PMP 6.11)
	buf.Write([]byte{0xEF, 0xBB, 0xBF})
	w := csv.NewWriter(&buf)

	redactPII := !canUserSeeClinicalPII(u)

	switch reportType {
	case "attendance":
		_ = w.Write([]string{"Grade Level", "Section", "Month", "Absence Count"})
		type row struct {
			GradeLevel int
			Section    string
			Month      string
			Count      int64
		}
		var rows []row
		database.DB.Table("absence_logs").
			Select("classes.grade_level, classes.section_name as section, substr(absence_logs.absence_date, 1, 7) as month, count(*) as count").
			Joins("JOIN classes ON classes.id = absence_logs.class_id").
			Group("classes.grade_level, classes.section_name, month").
			Order("month desc, classes.grade_level asc").
			Scan(&rows)
		for _, r := range rows {
			_ = w.Write([]string{fmt.Sprintf("%d", r.GradeLevel), escapeCSVCell(r.Section), escapeCSVCell(r.Month), fmt.Sprintf("%d", r.Count)})
		}

	case "incidents":
		_ = w.Write([]string{"Category / Type", "Classification", "Status", "Count"})
		type rRow struct {
			Kind   string
			Status string
			Count  int64
		}
		var cRows []rRow
		database.DB.Model(&model.ConcernReport{}).Select("category as kind, status, count(*) as count").Group("category, status").Scan(&cRows)
		for _, r := range cRows {
			_ = w.Write([]string{escapeCSVCell(r.Kind), "CONCERN", escapeCSVCell(r.Status), fmt.Sprintf("%d", r.Count)})
		}
		var fRows []rRow
		database.DB.Model(&model.FormalIncident{}).Select("classification as kind, status, count(*) as count").Group("classification, status").Scan(&fRows)
		for _, r := range fRows {
			_ = w.Write([]string{"FORMAL_INCIDENT", escapeCSVCell(r.Kind), escapeCSVCell(r.Status), fmt.Sprintf("%d", r.Count)})
		}

	default: // "at-risk"
		if redactPII {
			_ = w.Write([]string{"Grade Level", "Section", "Risk Tier", "Student Count"})
			type aggRow struct {
				GradeLevel int
				Section    string
				RiskLevel  string
				Count      int64
			}
			var agg []aggRow
			database.DB.Table("risk_evaluations").
				Select("classes.grade_level, classes.section_name as section, risk_evaluations.risk_level, count(*) as count").
				Joins("JOIN student_profiles ON student_profiles.user_id = risk_evaluations.student_id").
				Joins("JOIN users ON users.id = student_profiles.user_id").
				Joins("JOIN classes ON classes.id = student_profiles.class_id").
				Where("users.role = ? AND users.is_active = ? AND student_profiles.lifecycle_status = ?", model.RoleStudent, true, "ACTIVE").
				Group("classes.grade_level, classes.section_name, risk_evaluations.risk_level").
				Order("classes.grade_level asc, classes.section_name asc").
				Scan(&agg)
			for _, r := range agg {
				_ = w.Write([]string{fmt.Sprintf("%d", r.GradeLevel), escapeCSVCell(r.Section), escapeCSVCell(r.RiskLevel), fmt.Sprintf("%d", r.Count)})
			}
		} else {
			_ = w.Write([]string{"Student ID", "Student Name", "Grade", "Section", "Risk Tier", "Score"})
			var profiles []model.StudentProfile
			database.DB.
				Preload("User").
				Preload("Class").
				Joins("JOIN users ON users.id = student_profiles.user_id").
				Where("users.role = ? AND users.is_active = ? AND student_profiles.lifecycle_status = ?", model.RoleStudent, true, "ACTIVE").
				Find(&profiles)
			for _, p := range profiles {
				if p.User == nil || p.Class == nil || !p.User.IsActive || p.User.Role != model.RoleStudent || !counselorCanAccessGrade(u, p.Class.GradeLevel) {
					continue
				}
				var eval model.RiskEvaluation
				if err := database.DB.Where("student_id = ?", p.UserID).First(&eval).Error; err != nil {
					eval.RiskLevel = "LOW"
				}
				_ = w.Write([]string{
					escapeCSVCell(p.StudentIDNumber),
					escapeCSVCell(fmt.Sprintf("%s %s", p.User.FirstName, p.User.LastName)),
					fmt.Sprintf("%d", p.Class.GradeLevel),
					escapeCSVCell(p.Class.SectionName),
					escapeCSVCell(eval.RiskLevel),
					fmt.Sprintf("%d", eval.TotalScore),
				})
			}
		}
	}

	w.Flush()
	filename := fmt.Sprintf("campus-sentinel-%s-%s.csv", reportType, time.Now().Format("2006-01-02"))
	c.Header("Content-Type", "text/csv; charset=utf-8")
	c.Header("Content-Disposition", fmt.Sprintf("attachment; filename=%q", filename))
	c.Data(http.StatusOK, "text/csv; charset=utf-8", buf.Bytes())
}

func escapeCSVCell(s string) string {
	if s == "" {
		return s
	}
	switch s[0] {
	case '=', '+', '-', '@', '\t', '\r':
		return "'" + s
	default:
		return s
	}
}
