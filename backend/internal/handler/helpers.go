package handler

import (
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"net/http"
	"os"
	"strings"
	"time"

	"campus-sentinel/backend/internal/database"
	"campus-sentinel/backend/internal/model"
	"campus-sentinel/backend/internal/service"
	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

var googleVerifier = service.DefaultGoogleVerifier

// SetGoogleVerifier injects a Google OAuth verifier (used by tests with httptest servers).
func SetGoogleVerifier(v *service.GoogleVerifier) {
	if v == nil {
		googleVerifier = service.DefaultGoogleVerifier
		return
	}
	googleVerifier = v
}

func isDemoModeEnabled() bool {
	return strings.EqualFold(strings.TrimSpace(os.Getenv("DEMO_MODE")), "true")
}

func getCurrentUser(c *gin.Context) (model.User, bool) {
	uVal, exists := c.Get("currentUser")
	if !exists {
		return model.User{}, false
	}
	u, ok := uVal.(model.User)
	return u, ok
}

func generateCode(prefix string) string {
	buf := make([]byte, 3)
	_, _ = rand.Read(buf)
	return fmt.Sprintf("%s-%d-%s", prefix, time.Now().Year(), strings.ToUpper(hex.EncodeToString(buf)))
}

func counselorCanAccessGrade(u model.User, grade int) bool {
	if u.Role != model.RoleCounselor {
		return true
	}
	if u.AssignedGradeStart == nil || u.AssignedGradeEnd == nil || grade == 0 {
		return true
	}
	return grade >= *u.AssignedGradeStart && grade <= *u.AssignedGradeEnd
}

func findCounselorForGrade(grade int) *uint {
	return findCounselorForGradeDB(database.DB, grade)
}

func findCounselorForGradeDB(db *gorm.DB, grade int) *uint {
	if grade > 0 {
		var c model.User
		if err := db.Where(
			"role = ? AND is_active = ? AND assigned_grade_start <= ? AND assigned_grade_end >= ?",
			model.RoleCounselor, true, grade, grade,
		).Order("id asc").First(&c).Error; err == nil {
			id := c.ID
			return &id
		}
	}
	var fallback model.User
	if err := db.Where("role = ? AND is_active = ?", model.RoleCounselor, true).Order("id asc").First(&fallback).Error; err == nil {
		id := fallback.ID
		return &id
	}
	return nil
}

func findTeacherFlagAssignee(flag string, grade int, excludeID uint) *uint {
	col := "is_glc = ? AND glc_grade_level = ?"
	anyCol := "is_glc = ?"
	if flag == "SWC" {
		col = "is_swc_member = ? AND swc_grade_level = ?"
		anyCol = "is_swc_member = ?"
	}
	var exact model.User
	q := database.DB.Where("role = ? AND is_active = ? AND "+col, model.RoleTeacher, true, true, grade)
	if excludeID > 0 {
		q = q.Where("id != ?", excludeID)
	}
	if err := q.Order("id asc").First(&exact).Error; err == nil {
		id := exact.ID
		return &id
	}

	var fallback model.User
	q2 := database.DB.Where("role = ? AND is_active = ? AND "+anyCol, model.RoleTeacher, true, true)
	if excludeID > 0 {
		q2 = q2.Where("id != ?", excludeID)
	}
	if err := q2.Order("id asc").First(&fallback).Error; err == nil {
		id := fallback.ID
		return &id
	}
	return nil
}

func loadStudentWithClass(studentID uint) (*model.User, error) {
	var student model.User
	err := database.DB.
		Preload("StudentProfile.Class").
		Preload("ConsentRecord").
		Where("id = ? AND role = ?", studentID, model.RoleStudent).
		First(&student).Error
	if err != nil {
		return nil, err
	}
	return &student, nil
}

func verifyTeacherAdvisesStudent(teacherID uint, student *model.User) bool {
	if student == nil || student.StudentProfile == nil || student.StudentProfile.Class == nil || student.StudentProfile.Class.AdviserID == nil {
		return false
	}
	return *student.StudentProfile.Class.AdviserID == teacherID
}

func ensureStudentVentThread(studentID uint) (model.VentThread, error) {
	var thread model.VentThread
	err := database.DB.Where("student_id = ?", studentID).First(&thread).Error
	if err == nil {
		return thread, nil
	}
	student, err := loadStudentWithClass(studentID)
	var counselorID uint
	if err == nil && student.StudentProfile != nil {
		if student.StudentProfile.AssignedCounselorID != nil {
			counselorID = *student.StudentProfile.AssignedCounselorID
		} else if student.StudentProfile.Class != nil {
			if cid := findCounselorForGrade(student.StudentProfile.Class.GradeLevel); cid != nil {
				counselorID = *cid
			}
		}
	}
	if counselorID == 0 {
		if cid := findCounselorForGrade(0); cid != nil {
			counselorID = *cid
		}
	}
	thread = model.VentThread{
		StudentID:         studentID,
		CounselorID:       counselorID,
		ComfortPreference: "NONE",
		Status:            "OPEN",
	}
	if err := database.DB.Create(&thread).Error; err != nil {
		return thread, err
	}
	return thread, nil
}

func resolveComfortItem(pref, emotion string, excludeID uint) gin.H {
	pref = strings.ToUpper(strings.TrimSpace(pref))
	if pref == "" || pref == "NONE" {
		return nil
	}
	if emotion == "" {
		emotion = "GENERAL"
	}

	switch pref {
	case "MINDFULNESS":
		prompts := []gin.H{
			{"id": 9001, "type": "MINDFULNESS", "title": "Box Breathing Reset", "text": "Inhale slowly for 4 seconds, hold gently for 4 seconds, exhale for 4 seconds, and rest for 4 seconds. Repeat four times.", "emotion": emotion},
			{"id": 9002, "type": "MINDFULNESS", "title": "5-4-3-2-1 Grounding", "text": "Name 5 things you can see, 4 things you can touch, 3 sounds around you, 2 scents, and 1 steady truth about right now.", "emotion": emotion},
			{"id": 9003, "type": "MINDFULNESS", "title": "Shoulder Drop Check", "text": "Unclench your jaw, drop your shoulders away from your ears, place both feet flat on the floor, and take one slow exhale.", "emotion": emotion},
		}
		for _, p := range prompts {
			if uint(p["id"].(int)) != excludeID {
				return p
			}
		}
		return prompts[0]

	case "BIBLE_VERSE":
		var verses []model.VerseLibrary
		database.DB.Where("emotion_category = ?", emotion).Order("id asc").Find(&verses)
		if len(verses) == 0 {
			database.DB.Where("emotion_category = 'GENERAL'").Order("id asc").Find(&verses)
		}
		if len(verses) == 0 {
			database.DB.Order("id asc").Find(&verses)
		}
		if len(verses) > 0 {
			for _, v := range verses {
				if v.ID != excludeID {
					return gin.H{
						"id":         v.ID,
						"type":       "BIBLE_VERSE",
						"verse_text": v.VerseText,
						"text":       v.VerseText,
						"reference":  v.Reference,
						"emotion":    v.EmotionCategory,
					}
				}
			}
			v := verses[0]
			return gin.H{"id": v.ID, "type": "BIBLE_VERSE", "verse_text": v.VerseText, "text": v.VerseText, "reference": v.Reference, "emotion": v.EmotionCategory}
		}

	case "GENERAL_QUOTE":
		var quotes []model.QuoteLibrary
		database.DB.Where("emotion_category = ?", emotion).Order("id asc").Find(&quotes)
		if len(quotes) == 0 {
			database.DB.Where("emotion_category = 'GENERAL'").Order("id asc").Find(&quotes)
		}
		if len(quotes) == 0 {
			database.DB.Order("id asc").Find(&quotes)
		}
		if len(quotes) > 0 {
			for _, q := range quotes {
				if q.ID != excludeID {
					return gin.H{
						"id":          q.ID,
						"type":        "GENERAL_QUOTE",
						"quote_text":  q.QuoteText,
						"text":        q.QuoteText,
						"attribution": q.Attribution,
						"emotion":     q.EmotionCategory,
					}
				}
			}
			q := quotes[0]
			return gin.H{"id": q.ID, "type": "GENERAL_QUOTE", "quote_text": q.QuoteText, "text": q.QuoteText, "attribution": q.Attribution, "emotion": q.EmotionCategory}
		}
	}
	return nil
}

func buildPublicSettingsMap() map[string]string {
	var settings []model.SystemSetting
	database.DB.Find(&settings)
	out := make(map[string]string, len(settings))
	for _, s := range settings {
		if strings.HasPrefix(s.Key, "secret_") || strings.HasPrefix(s.Key, "smtp_pass") {
			continue
		}
		out[s.Key] = s.Value
	}
	return out
}

// GetStudentDirectoryLookup returns minimal active student directory entries without any clinical, consent, or risk data.
func GetStudentDirectoryLookup(c *gin.Context) {
	q := strings.ToLower(strings.TrimSpace(c.Query("q")))
	gradeFilter := strings.TrimSpace(c.Query("grade"))

	var profiles []model.StudentProfile
	query := database.DB.
		Preload("User").
		Preload("Class").
		Joins("JOIN users ON users.id = student_profiles.user_id").
		Joins("JOIN classes ON classes.id = student_profiles.class_id").
		Where("users.is_active = ? AND users.role = ? AND student_profiles.lifecycle_status = ?", true, model.RoleStudent, "ACTIVE")

	if gradeFilter != "" {
		query = query.Where("classes.grade_level = ?", gradeFilter)
	}
	if q != "" {
		like := "%" + q + "%"
		query = query.Where("LOWER(users.first_name) LIKE ? OR LOWER(users.last_name) LIKE ? OR LOWER(student_profiles.student_id_number) LIKE ?", like, like, like)
	}

	if err := query.Order("classes.grade_level asc, users.last_name asc").Limit(100).Find(&profiles).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed loading student directory"})
		return
	}

	type dirEntry struct {
		ID              uint   `json:"id"`
		StudentIDNumber string `json:"student_id_number"`
		FirstName       string `json:"first_name"`
		LastName        string `json:"last_name"`
		GradeLevel      int    `json:"grade_level"`
		SectionName     string `json:"section_name"`
	}

	entries := make([]dirEntry, 0, len(profiles))
	for _, p := range profiles {
		if p.User == nil || p.Class == nil {
			continue
		}
		entries = append(entries, dirEntry{
			ID:              p.UserID,
			StudentIDNumber: p.StudentIDNumber,
			FirstName:       p.User.FirstName,
			LastName:        p.User.LastName,
			GradeLevel:      p.Class.GradeLevel,
			SectionName:     p.Class.SectionName,
		})
	}
	c.JSON(http.StatusOK, gin.H{"students": entries})
}
