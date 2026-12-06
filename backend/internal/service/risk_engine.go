package service

import (
	"encoding/json"
	"fmt"
	"sort"
	"strings"
	"time"

	"campus-sentinel/backend/internal/database"
	"campus-sentinel/backend/internal/model"
	"gorm.io/gorm"
)

type RiskBreakdown struct {
	AbsenceScore     int      `json:"absence_score"`
	MoodScore        int      `json:"mood_score"`
	ObservationScore int      `json:"observation_score"`
	IncidentScore    int      `json:"incident_score"`
	VentFlagScore    int      `json:"vent_flag_score"`
	CriticalTrigger  bool     `json:"critical_trigger"`
	Triggers         []string `json:"triggers"`
}

// EvaluateStudentRisk calculates the configurable 4-tier (LOW / MEDIUM / HIGH / CRITICAL) risk scale,
// applies rolling decay windows and reviewedAt acknowledgments, updates monthly RiskSnapshot, and alerts on CRITICAL/HIGH transitions.
func EvaluateStudentRisk(db *gorm.DB, studentID uint) (*model.RiskEvaluation, error) {
	var student model.User
	if err := db.Preload("StudentProfile.Class").First(&student, studentID).Error; err != nil {
		return nil, err
	}
	// Option 2A staff wellness isolation: never score or emit risk records for non-student accounts.
	if student.Role != model.RoleStudent {
		return nil, nil
	}

	absenceThreshold := database.GetSettingInt(db, "absence_consecutive_threshold", 3)
	moodThreshold := database.GetSettingInt(db, "mood_negative_threshold", 3)
	weightAbsenceFlag := database.GetSettingInt(db, "weight_absence_flag", 25)
	weightMoodFlag := database.GetSettingInt(db, "weight_mood_flag", 20)
	lowMax := database.GetSettingInt(db, "threshold_low_max", 24)
	mediumMax := database.GetSettingInt(db, "threshold_medium_max", 49)
	highMax := database.GetSettingInt(db, "threshold_high_max", 74)
	studentSelfMoodEnabled := strings.EqualFold(database.GetSetting(db, "enable_student_self_mood", "true"), "true")
	smtpLive := strings.EqualFold(database.GetSetting(db, "smtp_alerts_enabled", "false"), "true")

	now := time.Now()
	breakdown := RiskBreakdown{Triggers: []string{}}
	totalScore := 0

	// 1. Absence Factor (Rolling 30-day window, Unexcused, Mon-Fri school days, Unreviewed)
	window30 := now.AddDate(0, 0, -30).Format("2006-01-02")
	var absLogs []model.AbsenceLog
	db.Where("student_id = ? AND is_excused = ? AND reviewed_at IS NULL AND absence_date >= ?", studentID, false, window30).
		Order("absence_date asc").
		Find(&absLogs)

	maxConsec, consecIDs := detectMaxConsecutiveSchoolDays(absLogs)
	if maxConsec >= absenceThreshold && len(consecIDs) > 0 {
		db.Model(&model.AbsenceLog{}).Where("id IN ?", consecIDs).Update("flagged", true)
		breakdown.AbsenceScore += weightAbsenceFlag
		breakdown.Triggers = append(breakdown.Triggers, fmt.Sprintf("%d consecutive unexcused school-day absences", maxConsec))
	} else if len(absLogs) > 0 {
		addPts := len(absLogs) * 5
		if addPts > 20 {
			addPts = 20
		}
		breakdown.AbsenceScore += addPts
		breakdown.Triggers = append(breakdown.Triggers, fmt.Sprintf("%d unexcused absence(s) in last 30 days", len(absLogs)))
	}
	if breakdown.AbsenceScore > 30 {
		breakdown.AbsenceScore = 30
	}
	totalScore += breakdown.AbsenceScore

	// 2. Mood Trend Factor (14-day rolling window, Teacher Quick Mood Flags + Optional Student Self-Mood)
	window14 := now.AddDate(0, 0, -14).Format("2006-01-02")
	var tMoods []model.TeacherMoodCheckIn
	db.Where("student_id = ? AND reviewed_at IS NULL AND check_date >= ? AND mood_selected IN ('SAD','ANGRY','ANXIOUS')", studentID, window14).
		Find(&tMoods)

	if len(tMoods) >= moodThreshold {
		ids := make([]uint, 0, len(tMoods))
		for _, tm := range tMoods {
			ids = append(ids, tm.ID)
		}
		db.Model(&model.TeacherMoodCheckIn{}).Where("id IN ?", ids).Update("flagged", true)
		breakdown.MoodScore += weightMoodFlag
		breakdown.Triggers = append(breakdown.Triggers, fmt.Sprintf("%d teacher-flagged negative moods (Sad/Angry/Anxious) in 14 days", len(tMoods)))
	}

	if studentSelfMoodEnabled {
		var sMoods []model.DailyMood
		db.Where("student_id = ? AND check_date >= ?", studentID, window14).Order("check_date desc").Limit(5).Find(&sMoods)
		lowSelf := 0
		for _, m := range sMoods {
			if m.Score <= 2 {
				lowSelf++
			}
		}
		if len(sMoods) >= 3 && lowSelf >= 3 {
			breakdown.MoodScore += 10
			breakdown.Triggers = append(breakdown.Triggers, "Repeated low student self-mood entries (last 14 days)")
		}
	}
	if breakdown.MoodScore > 30 {
		breakdown.MoodScore = 30
	}
	totalScore += breakdown.MoodScore

	// 3. Detailed Behavioral Observations (90-day rolling, Unreviewed; POSITIVE_GROWTH strictly scores 0!)
	window90 := now.AddDate(0, 0, -90).Format("2006-01-02")
	var observations []model.BehavioralObservation
	db.Where("student_id = ? AND reviewed_at IS NULL AND observation_date >= ?", studentID, window90).Find(&observations)
	obsScore := 0
	for _, obs := range observations {
		if obs.Category == "POSITIVE_GROWTH" {
			continue
		}
		switch obs.Severity {
		case "URGENT":
			obsScore += 25
			breakdown.Triggers = append(breakdown.Triggers, fmt.Sprintf("Urgent observation: %s", obs.Category))
		case "MODERATE":
			obsScore += 15
			breakdown.Triggers = append(breakdown.Triggers, fmt.Sprintf("Moderate observation: %s", obs.Category))
		case "MILD":
			obsScore += 5
		}
	}
	if obsScore > 35 {
		obsScore = 35
	}
	breakdown.ObservationScore = obsScore
	totalScore += obsScore

	// 4. Unreviewed Red-Flag Vent Entries (Private safety flag)
	var redVentCount int64
	db.Model(&model.VentEntry{}).
		Where("student_id = ? AND flagged = ? AND reviewed_at IS NULL", studentID, true).
		Count(&redVentCount)
	hasCriticalTrigger := false
	if redVentCount > 0 {
		breakdown.VentFlagScore = 40
		totalScore += 40
		hasCriticalTrigger = true
		breakdown.Triggers = append(breakdown.Triggers, fmt.Sprintf("%d unreviewed safety-flagged Vent entry(s)", redVentCount))
	}

	// 5. Formal Incidents (Active workflow OR resolved within last 30 days; unverified ConcernReports are NEVER scored)
	var incidents []model.FormalIncident
	db.Where("student_id = ?", studentID).Find(&incidents)
	incScore := 0
	cutoff30 := now.AddDate(0, 0, -30)
	for _, inc := range incidents {
		// Check 30-day post-resolution decay
		if (inc.Status == "RESOLVED" || inc.Status == "SETTLED") && inc.DateResolved != nil && inc.DateResolved.Before(cutoff30) {
			continue
		}
		pts := 15
		if inc.Status == "SETTLED" {
			pts = 10 // Minor settled decays cleanly
		} else {
			switch inc.IncidentType {
			case "WEAPON_THREAT":
				pts = 75
				hasCriticalTrigger = true
				breakdown.Triggers = append(breakdown.Triggers, "Formal Incident: Weapon / firearm threat")
			case "SELF_HARM":
				pts = 60
				hasCriticalTrigger = true
				breakdown.Triggers = append(breakdown.Triggers, "Formal Incident: Self-harm / acute crisis")
			case "PHYSICAL_VIOLENCE":
				pts = 55
				hasCriticalTrigger = true
				breakdown.Triggers = append(breakdown.Triggers, "Formal Incident: Physical violence")
			case "BULLYING":
				pts = 35
				breakdown.Triggers = append(breakdown.Triggers, "Formal Incident: Peer bullying")
			default:
				pts = 20
			}
		}
		incScore += pts
	}
	if incScore > 80 {
		incScore = 80
	}
	breakdown.IncidentScore = incScore
	breakdown.CriticalTrigger = hasCriticalTrigger
	totalScore += incScore
	if totalScore > 100 {
		totalScore = 100
	}

	// 6. Classify into 4-tier scale: LOW / MEDIUM / HIGH / CRITICAL
	riskLevel := "LOW"
	if hasCriticalTrigger && totalScore >= 60 || totalScore > highMax {
		riskLevel = "CRITICAL"
	} else if hasCriticalTrigger || totalScore > mediumMax {
		riskLevel = "HIGH"
	} else if totalScore > lowMax {
		riskLevel = "MEDIUM"
	}

	breakdownBytes, _ := json.Marshal(breakdown)

	var eval model.RiskEvaluation
	err := db.Where("student_id = ?", studentID).First(&eval).Error
	shouldNotify := false
	if err != nil {
		eval = model.RiskEvaluation{
			StudentID:       studentID,
			RiskLevel:       riskLevel,
			TotalScore:      totalScore,
			BreakdownJSON:   string(breakdownBytes),
			LastEvaluatedAt: now,
		}
		db.Create(&eval)
		if riskLevel == "HIGH" || riskLevel == "CRITICAL" {
			shouldNotify = true
		}
	} else {
		oldLevel := eval.RiskLevel
		eval.RiskLevel = riskLevel
		eval.TotalScore = totalScore
		eval.BreakdownJSON = string(breakdownBytes)
		eval.LastEvaluatedAt = now
		db.Save(&eval)

		if (riskLevel == "HIGH" || riskLevel == "CRITICAL") && (oldLevel == "LOW" || oldLevel == "MEDIUM") {
			shouldNotify = true
		}
		if riskLevel == "CRITICAL" && oldLevel == "HIGH" {
			shouldNotify = true
		}
	}

	if shouldNotify {
		emails := ResolveCounselorEmailsForStudent(db, &student)
		if len(emails) > 0 {
			idNum := ""
			if student.StudentProfile != nil {
				idNum = student.StudentProfile.StudentIDNumber
			}
			fullName := strings.TrimSpace(fmt.Sprintf("%s %s", student.FirstName, student.LastName))
			summary := fmt.Sprintf("Score=%d, Tier=%s, Triggers=%v", totalScore, riskLevel, breakdown.Triggers)
			NotifyAssignedStaffOnCriticalRisk(fullName, idNum, riskLevel, summary, emails, smtpLive)
		}
	}

	// Upsert monthly RiskSnapshot for trend analytics
	upsertRiskSnapshot(db, &student, riskLevel, totalScore, now)

	return &eval, nil
}

// ResolveStudentFlags clears active review flags across absences, teacher moods, observations, and vent entries for a student.
func ResolveStudentFlags(db *gorm.DB, studentID uint, counselorID uint) (*model.RiskEvaluation, error) {
	now := time.Now()
	db.Model(&model.AbsenceLog{}).
		Where("student_id = ? AND reviewed_at IS NULL", studentID).
		Updates(map[string]interface{}{"reviewed_at": now, "reviewed_by_id": counselorID})

	db.Model(&model.TeacherMoodCheckIn{}).
		Where("student_id = ? AND reviewed_at IS NULL", studentID).
		Updates(map[string]interface{}{"reviewed_at": now, "reviewed_by_id": counselorID})

	db.Model(&model.BehavioralObservation{}).
		Where("student_id = ? AND reviewed_at IS NULL", studentID).
		Updates(map[string]interface{}{"reviewed_at": now, "reviewed_by_id": counselorID})

	db.Model(&model.VentEntry{}).
		Where("student_id = ? AND flagged = ? AND reviewed_at IS NULL", studentID, true).
		Updates(map[string]interface{}{"reviewed_at": now, "reviewed_by_id": counselorID})

	eval, err := EvaluateStudentRisk(db, studentID)
	if err != nil {
		return nil, err
	}
	if eval == nil {
		return nil, nil
	}
	eval.ReviewedByCounselorID = &counselorID
	eval.ReviewedAt = &now
	db.Save(eval)
	return eval, nil
}

// ResolveCounselorEmailsForStudent finds the student's assigned grade-pair counselor(s) cleanly without hardcoded fallbacks.
func ResolveCounselorEmailsForStudent(db *gorm.DB, student *model.User) []string {
	var emails []string
	seen := map[string]bool{}

	if student.StudentProfile != nil && student.StudentProfile.AssignedCounselorID != nil {
		var assigned model.User
		if err := db.Where("id = ? AND is_active = ?", *student.StudentProfile.AssignedCounselorID, true).First(&assigned).Error; err == nil {
			emails = append(emails, assigned.Email)
			seen[assigned.Email] = true
		}
	}

	if student.StudentProfile != nil && student.StudentProfile.Class != nil {
		grade := student.StudentProfile.Class.GradeLevel
		var counselors []model.User
		db.Where("role = ? AND is_active = ? AND assigned_grade_start <= ? AND assigned_grade_end >= ?",
			model.RoleCounselor, true, grade, grade).Find(&counselors)
		for _, c := range counselors {
			if !seen[c.Email] {
				emails = append(emails, c.Email)
				seen[c.Email] = true
			}
		}
	}

	if len(emails) == 0 {
		var allCounselors []model.User
		db.Where("role = ? AND is_active = ?", model.RoleCounselor, true).Find(&allCounselors)
		for _, c := range allCounselors {
			if !seen[c.Email] {
				emails = append(emails, c.Email)
				seen[c.Email] = true
			}
		}
	}
	return emails
}

func upsertRiskSnapshot(db *gorm.DB, student *model.User, riskLevel string, score int, now time.Time) {
	grade := 0
	sec := "Unassigned"
	if student.StudentProfile != nil && student.StudentProfile.Class != nil {
		grade = student.StudentProfile.Class.GradeLevel
		sec = student.StudentProfile.Class.SectionName
	}
	monthKey := now.Format("2006-01")
	var snap model.RiskSnapshot
	if err := db.Where("student_id = ? AND snapshot_month = ?", student.ID, monthKey).First(&snap).Error; err != nil {
		db.Create(&model.RiskSnapshot{
			StudentID:     student.ID,
			GradeLevel:    grade,
			SectionName:   sec,
			SnapshotMonth: monthKey,
			RiskLevel:     riskLevel,
			TotalScore:    score,
			RecordedAt:    now,
		})
	} else {
		snap.GradeLevel = grade
		snap.SectionName = sec
		snap.RiskLevel = riskLevel
		snap.TotalScore = score
		snap.RecordedAt = now
		db.Save(&snap)
	}
}

// detectMaxConsecutiveSchoolDays evaluates sorted Mon-Fri dates allowing weekend transitions (Fri -> Mon) as consecutive.
func detectMaxConsecutiveSchoolDays(logs []model.AbsenceLog) (int, []uint) {
	if len(logs) == 0 {
		return 0, nil
	}
	type dayItem struct {
		id uint
		dt time.Time
	}
	var items []dayItem
	for _, l := range logs {
		t, err := time.Parse("2006-01-02", l.AbsenceDate)
		if err != nil {
			continue
		}
		if t.Weekday() == time.Saturday || t.Weekday() == time.Sunday {
			continue
		}
		items = append(items, dayItem{id: l.ID, dt: t})
	}
	if len(items) == 0 {
		return 0, nil
	}
	sort.Slice(items, func(i, j int) bool { return items[i].dt.Before(items[j].dt) })

	maxRun := 1
	var maxIDs []uint
	curRun := 1
	curIDs := []uint{items[0].id}

	for i := 1; i < len(items); i++ {
		diff := WorkingDaysBetween(items[i-1].dt, items[i].dt)
		if diff == 0 {
			continue // same calendar day duplicate
		}
		if diff == 1 {
			curRun++
			curIDs = append(curIDs, items[i].id)
		} else {
			if curRun >= maxRun {
				maxRun = curRun
				maxIDs = append([]uint{}, curIDs...)
			}
			curRun = 1
			curIDs = []uint{items[i].id}
		}
	}
	if curRun >= maxRun {
		maxRun = curRun
		maxIDs = append([]uint{}, curIDs...)
	}
	return maxRun, maxIDs
}
