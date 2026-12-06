package handler

import (
	"encoding/csv"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	"campus-sentinel/backend/internal/database"
	"campus-sentinel/backend/internal/middleware"
	"campus-sentinel/backend/internal/model"
	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

func stripPermissionOverrideKeys(rawJSON string, keys ...string) string {
	trimmed := strings.TrimSpace(rawJSON)
	if trimmed == "" || len(keys) == 0 {
		return trimmed
	}
	var parsed map[string]bool
	if err := json.Unmarshal([]byte(trimmed), &parsed); err != nil || len(parsed) == 0 {
		return ""
	}
	for _, k := range keys {
		delete(parsed, k)
	}
	if len(parsed) == 0 {
		return ""
	}
	b, err := json.Marshal(parsed)
	if err != nil {
		return trimmed
	}
	return string(b)
}

func ListAdminUsers(c *gin.Context) {
	superEmail := database.GetBootstrapSuperAdminEmail()
	var users []model.User
	database.DB.Preload("StudentProfile.Class").Preload("ConsentRecord").Order("role asc, last_name asc").Find(&users)
	model.HydrateUsersRBAC(users, superEmail)
	c.JSON(http.StatusOK, gin.H{
		"users":             users,
		"super_admin_email": superEmail,
	})
}

func CreateAdminUser(c *gin.Context) {
	actor, _ := getCurrentUser(c)
	superEmail := database.GetBootstrapSuperAdminEmail()

	var req struct {
		Email              string     `json:"email" binding:"required"`
		FirstName          string     `json:"first_name" binding:"required"`
		LastName           string     `json:"last_name" binding:"required"`
		Role               model.Role `json:"role" binding:"required"`
		AssignedGradeStart *int       `json:"assigned_grade_start"`
		AssignedGradeEnd   *int       `json:"assigned_grade_end"`
		IsGLC              bool       `json:"is_glc"`
		GLCGradeLevel      *int       `json:"glc_grade_level"`
		IsSWCMember        bool       `json:"is_swc_member"`
		SWCGradeLevel      *int       `json:"swc_grade_level"`
		StudentIDNumber    string     `json:"student_id_number"`
		ClassID            *uint      `json:"class_id"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Email, first name, last name, and role are required"})
		return
	}
	if !req.Role.IsValid() {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid role"})
		return
	}
	email := strings.ToLower(strings.TrimSpace(req.Email))

	actorRank := model.HierarchyRank(actor, superEmail)
	targetRank := model.HierarchyRank(model.User{Email: email, Role: req.Role}, superEmail)
	if targetRank >= actorRank {
		c.JSON(http.StatusForbidden, gin.H{"error": "You can only provision accounts with roles strictly below your own hierarchy rank."})
		return
	}

	u := model.User{
		Email:              email,
		Role:               req.Role,
		FirstName:          strings.TrimSpace(req.FirstName),
		LastName:           strings.TrimSpace(req.LastName),
		AvatarURL:          "https://api.dicebear.com/7.x/avataaars/svg?seed=" + strings.TrimSpace(req.FirstName),
		IsActive:           true,
		AssignedGradeStart: req.AssignedGradeStart,
		AssignedGradeEnd:   req.AssignedGradeEnd,
		IsGLC:              req.IsGLC && req.Role == model.RoleTeacher,
		GLCGradeLevel:      req.GLCGradeLevel,
		IsSWCMember:        req.IsSWCMember && req.Role == model.RoleTeacher,
		SWCGradeLevel:      req.SWCGradeLevel,
	}
	if err := database.DB.Create(&u).Error; err != nil {
		c.JSON(http.StatusConflict, gin.H{"error": "User with that email already exists"})
		return
	}

	if u.Role == model.RoleStudent {
		dbNotice := database.GetSetting(database.DB, "notice_version", "v1.0-RA10173")
		database.DB.Create(&model.ConsentRecord{
			StudentID:     u.ID,
			Status:        "PENDING",
			NoticeVersion: dbNotice,
		})
		database.DB.Create(&model.RiskEvaluation{StudentID: u.ID, RiskLevel: "LOW", BreakdownJSON: `{"triggers":[]}`, LastEvaluatedAt: time.Now()})

		if req.ClassID != nil && *req.ClassID > 0 {
			idNum := strings.TrimSpace(req.StudentIDNumber)
			if idNum == "" {
				idNum = generateCode("STU")
			}
			var cls model.Class
			if err := database.DB.First(&cls, *req.ClassID).Error; err == nil {
				database.DB.Create(&model.StudentProfile{
					UserID:              u.ID,
					StudentIDNumber:     idNum,
					ClassID:             cls.ID,
					LifecycleStatus:     "ACTIVE",
					AssignedCounselorID: findCounselorForGrade(cls.GradeLevel),
				})
			}
		}
	}

	middleware.LogSecurityAudit(c, "ADMIN_CREATE_USER", "User", &u.ID, fmt.Sprintf(`{"email":"%s","role":"%s"}`, u.Email, u.Role))
	database.DB.Preload("StudentProfile.Class").Preload("ConsentRecord").First(&u, u.ID)
	model.HydrateUserRBAC(&u, superEmail)
	c.JSON(http.StatusCreated, gin.H{"user": u})
}

func UpdateAdminUserRoleFlags(c *gin.Context) {
	actor, _ := getCurrentUser(c)
	superEmail := database.GetBootstrapSuperAdminEmail()
	idInt, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid user ID"})
		return
	}
	var target model.User
	if err := database.DB.First(&target, idInt).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "User not found"})
		return
	}

	if target.ID == actor.ID {
		c.JSON(http.StatusForbidden, gin.H{"error": "Cannot modify your own role or account flags"})
		return
	}
	actorRank := model.HierarchyRank(actor, superEmail)
	targetRank := model.HierarchyRank(target, superEmail)
	if actorRank <= targetRank {
		c.JSON(http.StatusForbidden, gin.H{"error": "You can only modify accounts strictly below your own hierarchy rank."})
		return
	}

	var req struct {
		Role               model.Role `json:"role"`
		AssignedGradeStart *int       `json:"assigned_grade_start"`
		AssignedGradeEnd   *int       `json:"assigned_grade_end"`
		IsGLC              *bool      `json:"is_glc"`
		GLCGradeLevel      *int       `json:"glc_grade_level"`
		IsSWCMember        *bool      `json:"is_swc_member"`
		SWCGradeLevel      *int       `json:"swc_grade_level"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid update payload"})
		return
	}

	if req.Role != "" {
		if !req.Role.IsValid() {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid role"})
			return
		}
		if strings.EqualFold(target.Email, superEmail) && req.Role != model.RoleAdmin {
			c.JSON(http.StatusForbidden, gin.H{"error": "Bootstrap Super Admin must remain ADMIN"})
			return
		}
		newRoleRank := model.HierarchyRank(model.User{Email: target.Email, Role: req.Role}, superEmail)
		if newRoleRank >= actorRank {
			c.JSON(http.StatusForbidden, gin.H{"error": "You cannot promote a user to a role equal to or above your own hierarchy rank."})
			return
		}
		if req.Role != target.Role {
			target.PermissionsJSON = ""
		}
		target.Role = req.Role
	}

	if target.Role == model.RoleCounselor {
		target.AssignedGradeStart = req.AssignedGradeStart
		target.AssignedGradeEnd = req.AssignedGradeEnd
	} else {
		target.AssignedGradeStart = nil
		target.AssignedGradeEnd = nil
	}

	if target.Role == model.RoleTeacher {
		if req.IsGLC != nil {
			target.IsGLC = *req.IsGLC
			target.PermissionsJSON = stripPermissionOverrideKeys(target.PermissionsJSON, "incident_glc")
		}
		target.GLCGradeLevel = req.GLCGradeLevel
		if req.IsSWCMember != nil {
			target.IsSWCMember = *req.IsSWCMember
			target.PermissionsJSON = stripPermissionOverrideKeys(target.PermissionsJSON, "incident_swc")
		}
		target.SWCGradeLevel = req.SWCGradeLevel
	} else {
		target.IsGLC = false
		target.GLCGradeLevel = nil
		target.IsSWCMember = false
		target.SWCGradeLevel = nil
	}

	database.DB.Save(&target)
	if target.Role == model.RoleStudent {
		var existingRec model.ConsentRecord
		if err := database.DB.Where("student_id = ?", target.ID).First(&existingRec).Error; err != nil {
			database.DB.Create(&model.ConsentRecord{
				StudentID:     target.ID,
				Status:        "PENDING",
				NoticeVersion: database.GetSetting(database.DB, "notice_version", "v1.0-RA10173"),
			})
		}
	}
	middleware.LogSecurityAudit(c, "ADMIN_UPDATE_ROLE_FLAGS", "User", &target.ID, fmt.Sprintf(`{"role":"%s","is_glc":%t,"is_swc":%t}`, target.Role, target.IsGLC, target.IsSWCMember))
	database.DB.Preload("StudentProfile.Class").Preload("ConsentRecord").First(&target, target.ID)
	model.HydrateUserRBAC(&target, superEmail)
	c.JSON(http.StatusOK, gin.H{"user": target})
}

func UpdateAdminUserStatus(c *gin.Context) {
	actor, _ := getCurrentUser(c)
	superEmail := database.GetBootstrapSuperAdminEmail()
	idInt, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid user ID"})
		return
	}
	var target model.User
	if err := database.DB.First(&target, idInt).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "User not found"})
		return
	}
	if target.ID == actor.ID {
		c.JSON(http.StatusForbidden, gin.H{"error": "Cannot modify your own active status"})
		return
	}
	if model.HierarchyRank(actor, superEmail) <= model.HierarchyRank(target, superEmail) {
		c.JSON(http.StatusForbidden, gin.H{"error": "You can only update status for accounts strictly below your own hierarchy rank."})
		return
	}
	var req struct {
		IsActive bool `json:"is_active"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "is_active boolean required"})
		return
	}
	target.IsActive = req.IsActive
	database.DB.Save(&target)
	middleware.LogSecurityAudit(c, "ADMIN_UPDATE_STATUS", "User", &target.ID, fmt.Sprintf(`{"is_active":%t}`, target.IsActive))
	database.DB.Preload("StudentProfile.Class").Preload("ConsentRecord").First(&target, target.ID)
	model.HydrateUserRBAC(&target, superEmail)
	c.JSON(http.StatusOK, gin.H{"user": target})
}

func ResetAdminUserMFA(c *gin.Context) {
	actor, _ := getCurrentUser(c)
	superEmail := database.GetBootstrapSuperAdminEmail()
	idInt, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid user ID"})
		return
	}
	var target model.User
	if err := database.DB.First(&target, idInt).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "User not found"})
		return
	}
	if target.ID == actor.ID {
		c.JSON(http.StatusForbidden, gin.H{"error": "Cannot reset your own MFA configuration"})
		return
	}
	if model.HierarchyRank(actor, superEmail) <= model.HierarchyRank(target, superEmail) {
		c.JSON(http.StatusForbidden, gin.H{"error": "You can only reset MFA for accounts strictly below your own hierarchy rank."})
		return
	}
	target.TOTPSecret = ""
	target.TOTPEnabled = false
	database.DB.Save(&target)
	middleware.LogSecurityAudit(c, "ADMIN_RESET_MFA", "User", &target.ID, fmt.Sprintf(`{"email":"%s"}`, target.Email))
	database.DB.Preload("StudentProfile.Class").Preload("ConsentRecord").First(&target, target.ID)
	model.HydrateUserRBAC(&target, superEmail)
	c.JSON(http.StatusOK, gin.H{"user": target})
}

func ListAdminConsents(c *gin.Context) {
	var studentUsers []model.User
	database.DB.
		Preload("StudentProfile.Class").
		Preload("ConsentRecord").
		Where("role = ?", model.RoleStudent).
		Order("last_name asc, first_name asc").
		Find(&studentUsers)
	model.HydrateUsersRBAC(studentUsers, database.GetBootstrapSuperAdminEmail())

	out := make([]model.StudentProfile, 0, len(studentUsers))
	for i := range studentUsers {
		u := studentUsers[i]
		if u.ConsentRecord == nil {
			u.ConsentRecord = &model.ConsentRecord{
				StudentID: u.ID,
				Status:    "PENDING",
			}
		}
		if u.StudentProfile != nil {
			sp := *u.StudentProfile
			sp.User = &u
			out = append(out, sp)
		} else {
			out = append(out, model.StudentProfile{
				ID:                 0,
				UserID:             u.ID,
				User:               &u,
				StudentIDNumber:    "UNASSIGNED",
				ClassID:            0,
				ParentConsentGiven: u.ConsentRecord.Status == "GIVEN",
				LifecycleStatus:    "ACTIVE",
			})
		}
	}
	c.JSON(http.StatusOK, gin.H{"students": out})
}

func UpdateAdminConsent(c *gin.Context) {
	sidInt, err := strconv.Atoi(c.Param("studentId"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid student ID"})
		return
	}
	student, err := loadStudentWithClass(uint(sidInt))
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Student not found"})
		return
	}

	var req struct {
		Status          string `json:"status" binding:"required"` // PENDING, GIVEN, WITHDRAWN
		GivenBy         string `json:"given_by"`
		Relationship    string `json:"relationship"`
		NoticeVersion   string `json:"notice_version"`
		ClassID         *uint  `json:"class_id"`
		StudentIDNumber string `json:"student_id_number"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Status is required"})
		return
	}

	status := strings.ToUpper(strings.TrimSpace(req.Status))
	if status != "PENDING" && status != "GIVEN" && status != "WITHDRAWN" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Status must be PENDING, GIVEN, or WITHDRAWN"})
		return
	}

	// Allow assigning or updating StudentProfile Class cleanly from Consent Registry
	if req.ClassID != nil && *req.ClassID > 0 {
		var cls model.Class
		if err := database.DB.First(&cls, *req.ClassID).Error; err == nil {
			if student.StudentProfile == nil {
				idNum := strings.TrimSpace(req.StudentIDNumber)
				if idNum == "" {
					idNum = generateCode("STU")
				}
				sp := model.StudentProfile{
					UserID:              student.ID,
					StudentIDNumber:     idNum,
					ClassID:             cls.ID,
					ParentConsentGiven:  status == "GIVEN",
					LifecycleStatus:     "ACTIVE",
					AssignedCounselorID: findCounselorForGrade(cls.GradeLevel),
				}
				database.DB.Create(&sp)
				student.StudentProfile = &sp
			} else {
				student.StudentProfile.ClassID = cls.ID
				student.StudentProfile.AssignedCounselorID = findCounselorForGrade(cls.GradeLevel)
				if idNum := strings.TrimSpace(req.StudentIDNumber); idNum != "" && idNum != "UNASSIGNED" {
					student.StudentProfile.StudentIDNumber = idNum
				}
				database.DB.Save(student.StudentProfile)
			}
		}
	}

	now := time.Now()
	var rec model.ConsentRecord
	if err := database.DB.Where("student_id = ?", student.ID).First(&rec).Error; err != nil {
		rec = model.ConsentRecord{StudentID: student.ID}
	}
	rec.Status = status
	rec.GivenBy = strings.TrimSpace(req.GivenBy)
	rec.Relationship = strings.TrimSpace(req.Relationship)
	if nv := strings.TrimSpace(req.NoticeVersion); nv != "" {
		rec.NoticeVersion = nv
	} else if rec.NoticeVersion == "" {
		rec.NoticeVersion = database.GetSetting(database.DB, "notice_version", "v1.0-RA10173")
	}

	switch status {
	case "GIVEN":
		rec.DateGiven = &now
		rec.DateWithdrawn = nil
		student.IsActive = true
		if student.StudentProfile != nil {
			student.StudentProfile.ParentConsentGiven = true
			database.DB.Save(student.StudentProfile)
		}
	case "WITHDRAWN":
		rec.DateWithdrawn = &now
		student.IsActive = false
		if student.StudentProfile != nil {
			student.StudentProfile.ParentConsentGiven = false
			database.DB.Save(student.StudentProfile)
		}
	case "PENDING":
		if student.StudentProfile != nil {
			student.StudentProfile.ParentConsentGiven = false
			database.DB.Save(student.StudentProfile)
		}
	}

	if rec.ID == 0 {
		database.DB.Create(&rec)
	} else {
		database.DB.Save(&rec)
	}
	database.DB.Save(student)

	middleware.LogSecurityAudit(c, "ADMIN_CONSENT_UPDATED", "ConsentRecord", &rec.ID, fmt.Sprintf(`{"student_id":%d,"status":"%s"}`, student.ID, rec.Status))
	c.JSON(http.StatusOK, gin.H{"consent_record": rec, "student_active": student.IsActive})
}

func ListAdminClasses(c *gin.Context) {
	var classes []model.Class
	database.DB.Preload("Adviser").Order("grade_level asc, section_name asc").Find(&classes)
	c.JSON(http.StatusOK, gin.H{"classes": classes})
}

func CreateAdminClass(c *gin.Context) {
	var req struct {
		GradeLevel  int    `json:"grade_level" binding:"required"`
		SectionName string `json:"section_name" binding:"required"`
		SchoolYear  string `json:"school_year"`
		AdviserID   *uint  `json:"adviser_id"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Grade level and section name are required"})
		return
	}
	sy := strings.TrimSpace(req.SchoolYear)
	if sy == "" {
		sy = database.GetSetting(database.DB, "academic_year", "2026-2027")
	}
	cls := model.Class{
		GradeLevel:  req.GradeLevel,
		SectionName: strings.TrimSpace(req.SectionName),
		SchoolYear:  sy,
		AdviserID:   req.AdviserID,
	}
	database.DB.Create(&cls)
	database.DB.Preload("Adviser").First(&cls, cls.ID)
	c.JSON(http.StatusCreated, gin.H{"class": cls})
}

func UpdateAdminClass(c *gin.Context) {
	idInt, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid class ID"})
		return
	}
	var cls model.Class
	if err := database.DB.First(&cls, idInt).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Class not found"})
		return
	}
	var req struct {
		SectionName *string `json:"section_name"`
		SchoolYear  *string `json:"school_year"`
		AdviserID   *uint   `json:"adviser_id"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid update payload"})
		return
	}
	if req.SectionName != nil {
		cls.SectionName = strings.TrimSpace(*req.SectionName)
	}
	if req.SchoolYear != nil {
		cls.SchoolYear = strings.TrimSpace(*req.SchoolYear)
	}
	if req.AdviserID != nil {
		cls.AdviserID = req.AdviserID
	}
	database.DB.Save(&cls)
	database.DB.Preload("Adviser").First(&cls, cls.ID)
	c.JSON(http.StatusOK, gin.H{"class": cls})
}

type csvStudentRow struct {
	StudentIDNumber string `json:"student_id_number"`
	Email           string `json:"email"`
	FirstName       string `json:"first_name"`
	LastName        string `json:"last_name"`
	GradeLevel      int    `json:"grade_level"`
	SectionName     string `json:"section_name"`
	AdviserEmail    string `json:"adviser_email"`
}

func parseStudentCSV(content string) ([]csvStudentRow, []string) {
	r := csv.NewReader(strings.NewReader(strings.TrimPrefix(content, "\xEF\xBB\xBF")))
	r.TrimLeadingSpace = true
	rows := []csvStudentRow{}
	errs := []string{}
	lineNum := 0

	for {
		rec, err := r.Read()
		if err == io.EOF {
			break
		}
		lineNum++
		if err != nil {
			errs = append(errs, fmt.Sprintf("Line %d: CSV parse error: %v", lineNum, err))
			continue
		}
		if len(rec) < 6 {
			errs = append(errs, fmt.Sprintf("Line %d: expected at least 6 columns (student_id_number,email,first_name,last_name,grade_level,section_name,adviser_email)", lineNum))
			continue
		}
		if lineNum == 1 && strings.Contains(strings.ToLower(rec[0]), "student_id") {
			continue // Skip header row
		}
		grade, err := strconv.Atoi(strings.TrimSpace(rec[4]))
		if err != nil || grade < 7 || grade > 12 {
			errs = append(errs, fmt.Sprintf("Line %d: invalid grade_level %q (expected 7..12)", lineNum, rec[4]))
			continue
		}
		adviserEmail := ""
		if len(rec) >= 7 {
			adviserEmail = strings.ToLower(strings.TrimSpace(rec[6]))
		}
		rows = append(rows, csvStudentRow{
			StudentIDNumber: strings.TrimSpace(rec[0]),
			Email:           strings.ToLower(strings.TrimSpace(rec[1])),
			FirstName:       strings.TrimSpace(rec[2]),
			LastName:        strings.TrimSpace(rec[3]),
			GradeLevel:      grade,
			SectionName:     strings.TrimSpace(rec[5]),
			AdviserEmail:    adviserEmail,
		})
	}
	return rows, errs
}

func computeCSVDiff(rows []csvStudentRow, scope string, targetGrade int) (newRows, promoted, unchanged []csvStudentRow, missing []gin.H) {
	newRows = []csvStudentRow{}
	promoted = []csvStudentRow{}
	unchanged = []csvStudentRow{}
	missing = []gin.H{}
	var existing []model.StudentProfile
	database.DB.Preload("User").Preload("Class").Where("lifecycle_status = ?", "ACTIVE").Find(&existing)

	byIDNum := map[string]model.StudentProfile{}
	seenInCSV := map[string]bool{}
	for _, p := range existing {
		byIDNum[strings.ToUpper(p.StudentIDNumber)] = p
	}

	for _, row := range rows {
		key := strings.ToUpper(row.StudentIDNumber)
		seenInCSV[key] = true
		if ex, ok := byIDNum[key]; !ok {
			newRows = append(newRows, row)
		} else {
			curGrade := 0
			curSec := ""
			if ex.Class != nil {
				curGrade = ex.Class.GradeLevel
				curSec = ex.Class.SectionName
			}
			if curGrade != row.GradeLevel || !strings.EqualFold(curSec, row.SectionName) {
				promoted = append(promoted, row)
			} else {
				unchanged = append(unchanged, row)
			}
		}
	}

	for _, p := range existing {
		if p.User == nil || p.Class == nil {
			continue
		}
		if scope == "SPECIFIC_GRADE" && p.Class.GradeLevel != targetGrade {
			continue
		}
		if !seenInCSV[strings.ToUpper(p.StudentIDNumber)] {
			missing = append(missing, gin.H{
				"student_id":        p.UserID,
				"student_id_number": p.StudentIDNumber,
				"name":              fmt.Sprintf("%s %s", p.User.FirstName, p.User.LastName),
				"grade_level":       p.Class.GradeLevel,
				"section_name":      p.Class.SectionName,
			})
		}
	}
	return
}

func PreviewStudentCSVImport(c *gin.Context) {
	var req struct {
		Scope       string `json:"scope" binding:"required"` // WHOLE_SCHOOL, SPECIFIC_GRADE
		TargetGrade int    `json:"target_grade"`
		CSVContent  string `json:"csv_content" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Scope and csv_content are required"})
		return
	}
	scope := strings.ToUpper(strings.TrimSpace(req.Scope))
	rows, errs := parseStudentCSV(req.CSVContent)
	newRows, promoted, unchanged, missing := computeCSVDiff(rows, scope, req.TargetGrade)

	c.JSON(http.StatusOK, gin.H{
		"scope":               scope,
		"target_grade":        req.TargetGrade,
		"new_students":        newRows,
		"promoted_or_updated": promoted,
		"unchanged":           unchanged,
		"missing_from_csv":    missing,
		"errors":              errs,
	})
}

func CommitStudentCSVImport(c *gin.Context) {
	var req struct {
		Scope               string `json:"scope" binding:"required"`
		TargetGrade         int    `json:"target_grade"`
		AcademicYear        string `json:"academic_year"`
		CSVContent          string `json:"csv_content" binding:"required"`
		ArchiveMissingIDs   []uint `json:"archive_missing_ids"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Scope and csv_content are required"})
		return
	}

	rows, errs := parseStudentCSV(req.CSVContent)
	if len(errs) > 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "CSV validation failed", "errors": errs})
		return
	}

	year := strings.TrimSpace(req.AcademicYear)
	if year == "" {
		year = database.GetSetting(database.DB, "academic_year", "2026-2027")
	}
	noticeVersion := database.GetSetting(database.DB, "notice_version", "v1.0-RA10173")

	type handoffEvent struct {
		studentID     uint
		fromCounselor uint
		toCounselor   uint
		gradeLevel    int
	}
	var handoffs []handoffEvent
	createdCount, updatedCount := 0, 0

	err := database.DB.Transaction(func(tx *gorm.DB) error {
		for _, row := range rows {
			// Resolve adviser if email provided
			var adviserID *uint
			if row.AdviserEmail != "" {
				var adv model.User
				if err := tx.Where("LOWER(email) = ?", row.AdviserEmail).First(&adv).Error; err == nil {
					id := adv.ID
					adviserID = &id
				}
			}

			// Find or create matching Class
			var cls model.Class
			if err := tx.Where("grade_level = ? AND section_name = ? AND school_year = ?", row.GradeLevel, row.SectionName, year).First(&cls).Error; err != nil {
				cls = model.Class{
					GradeLevel:  row.GradeLevel,
					SectionName: row.SectionName,
					SchoolYear:  year,
					AdviserID:   adviserID,
				}
				if err := tx.Create(&cls).Error; err != nil {
					return err
				}
			} else if adviserID != nil && cls.AdviserID == nil {
				cls.AdviserID = adviserID
				tx.Save(&cls)
			}

			newCounselorID := findCounselorForGradeDB(tx, row.GradeLevel)

			var existingProf model.StudentProfile
			if err := tx.Preload("User").Where("UPPER(student_id_number) = ?", strings.ToUpper(row.StudentIDNumber)).First(&existingProf).Error; err == nil {
				// Promote / Update existing student cleanly
				prevCounselor := existingProf.AssignedCounselorID
				existingProf.ClassID = cls.ID
				existingProf.LifecycleStatus = "ACTIVE"
				existingProf.AssignedCounselorID = newCounselorID
				tx.Save(&existingProf)

				if existingProf.User != nil {
					existingProf.User.FirstName = row.FirstName
					existingProf.User.LastName = row.LastName
					tx.Save(existingProf.User)
				}

				tx.Create(&model.EnrollmentHistory{
					StudentID:    existingProf.UserID,
					AcademicYear: year,
					GradeLevel:   cls.GradeLevel,
					SectionName:  cls.SectionName,
					AdviserID:    cls.AdviserID,
				})

				// Record CASE_HANDOFF if counselor grade-pair changed and open counseling cases exist
				if prevCounselor != nil && newCounselorID != nil && *prevCounselor != *newCounselorID {
					var openCaseCount int64
					tx.Model(&model.CounselingCase{}).Where("student_id = ? AND stage != 'CLOSED'", existingProf.UserID).Count(&openCaseCount)
					if openCaseCount > 0 {
						handoffs = append(handoffs, handoffEvent{
							studentID:     existingProf.UserID,
							fromCounselor: *prevCounselor,
							toCounselor:   *newCounselorID,
							gradeLevel:    row.GradeLevel,
						})
					}
				}
				updatedCount++
			} else {
				// New student starts with ConsentRecord=PENDING and IsActive=false per RA 10173 Gate
				newUser := model.User{
					Email:     row.Email,
					Role:      model.RoleStudent,
					FirstName: row.FirstName,
					LastName:  row.LastName,
					AvatarURL: "https://api.dicebear.com/7.x/avataaars/svg?seed=" + row.FirstName,
					IsActive:  false,
				}
				if err := tx.Create(&newUser).Error; err != nil {
					return err
				}
				// Explicitly override gorm:"default:true" so new enrollees stay inactive until Parent Consent is GIVEN
				if err := tx.Model(&newUser).Update("is_active", false).Error; err != nil {
					return err
				}
				tx.Create(&model.StudentProfile{
					UserID:              newUser.ID,
					StudentIDNumber:     row.StudentIDNumber,
					ClassID:             cls.ID,
					ParentConsentGiven:  false,
					LifecycleStatus:     "ACTIVE",
					AssignedCounselorID: newCounselorID,
				})
				tx.Create(&model.ConsentRecord{
					StudentID:     newUser.ID,
					Status:        "PENDING",
					NoticeVersion: noticeVersion,
				})
				tx.Create(&model.EnrollmentHistory{
					StudentID:    newUser.ID,
					AcademicYear: year,
					GradeLevel:   cls.GradeLevel,
					SectionName:  cls.SectionName,
					AdviserID:    cls.AdviserID,
				})
				tx.Create(&model.RiskEvaluation{
					StudentID:       newUser.ID,
					RiskLevel:       "LOW",
					TotalScore:      0,
					BreakdownJSON:   `{"triggers":[]}`,
					LastEvaluatedAt: time.Now(),
				})
				createdCount++
			}
		}

		if len(req.ArchiveMissingIDs) > 0 {
			now := time.Now()
			tx.Model(&model.User{}).Where("id IN ? AND role = ?", req.ArchiveMissingIDs, model.RoleStudent).Update("is_active", false)
			tx.Model(&model.StudentProfile{}).Where("user_id IN ?", req.ArchiveMissingIDs).Updates(map[string]interface{}{
				"lifecycle_status":     "INACTIVE_TRANSFERRED",
				"lifecycle_changed_at": now,
			})
		}
		return nil
	})
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": fmt.Sprintf("CSV commit failed: %v", err)})
		return
	}

	for _, h := range handoffs {
		sid := h.studentID
		middleware.LogClinicalAudit(c, "CASE_HANDOFF", &sid, "CounselingCase", nil,
			fmt.Sprintf(`{"from_counselor":%d,"to_counselor":%d,"grade":%d,"year":"%s"}`, h.fromCounselor, h.toCounselor, h.gradeLevel, year))
	}

	middleware.LogSecurityAudit(c, "CSV_IMPORT", "ClassList", nil,
		fmt.Sprintf(`{"scope":"%s","created":%d,"updated":%d,"handoffs":%d,"archived":%d}`, req.Scope, createdCount, updatedCount, len(handoffs), len(req.ArchiveMissingIDs)))

	c.JSON(http.StatusOK, gin.H{
		"created":  createdCount,
		"updated":  updatedCount,
		"handoffs": len(handoffs),
		"archived": len(req.ArchiveMissingIDs),
	})
}

func GraduateGrade12Students(c *gin.Context) {
	now := time.Now()
	var profiles []model.StudentProfile
	database.DB.Joins("JOIN classes ON classes.id = student_profiles.class_id").
		Where("classes.grade_level = ? AND student_profiles.lifecycle_status = ?", 12, "ACTIVE").
		Find(&profiles)

	ids := make([]uint, 0, len(profiles))
	for _, p := range profiles {
		ids = append(ids, p.UserID)
	}
	if len(ids) > 0 {
		database.DB.Model(&model.User{}).Where("id IN ?", ids).Update("is_active", false)
		database.DB.Model(&model.StudentProfile{}).Where("user_id IN ?", ids).Updates(map[string]interface{}{
			"lifecycle_status":     "GRADUATED",
			"lifecycle_changed_at": now,
		})
	}
	middleware.LogSecurityAudit(c, "GRADE12_GRADUATION", "StudentProfile", nil, fmt.Sprintf(`{"graduated_count":%d}`, len(ids)))
	c.JSON(http.StatusOK, gin.H{"graduated_count": len(ids)})
}

func GetAdminSettings(c *gin.Context) {
	var settings []model.SystemSetting
	database.DB.Order("category asc, `key` asc").Find(&settings)
	c.JSON(http.StatusOK, gin.H{"settings": settings})
}

func UpdateAdminSettings(c *gin.Context) {
	var req struct {
		Updates map[string]string `json:"updates" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Updates map required"})
		return
	}
	for k, v := range req.Updates {
		var s model.SystemSetting
		if err := database.DB.Where("`key` = ?", k).First(&s).Error; err == nil {
			s.Value = v
			database.DB.Save(&s)
		} else {
			database.DB.Create(&model.SystemSetting{Key: k, Value: v, Category: "CUSTOM"})
		}
	}
	middleware.LogSecurityAudit(c, "ADMIN_SETTINGS_UPDATED", "SystemSetting", nil, fmt.Sprintf(`{"keys_updated":%d}`, len(req.Updates)))
	GetAdminSettings(c)
}

func ListVerses(c *gin.Context) {
	verses := []model.VerseLibrary{}
	database.DB.Order("emotion_category asc, id asc").Find(&verses)
	c.JSON(http.StatusOK, gin.H{"verses": verses})
}

func CreateVerse(c *gin.Context) {
	var item model.VerseLibrary
	if err := c.ShouldBindJSON(&item); err != nil || strings.TrimSpace(item.VerseText) == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Verse text and reference required"})
		return
	}
	item.EmotionCategory = strings.ToUpper(strings.TrimSpace(item.EmotionCategory))
	database.DB.Create(&item)
	c.JSON(http.StatusCreated, gin.H{"verse": item})
}

func UpdateVerse(c *gin.Context) {
	id, _ := strconv.Atoi(c.Param("id"))
	var item model.VerseLibrary
	if err := database.DB.First(&item, id).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Verse not found"})
		return
	}
	if err := c.ShouldBindJSON(&item); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid verse body"})
		return
	}
	database.DB.Save(&item)
	c.JSON(http.StatusOK, gin.H{"verse": item})
}

func DeleteVerse(c *gin.Context) {
	id, _ := strconv.Atoi(c.Param("id"))
	database.DB.Delete(&model.VerseLibrary{}, id)
	c.JSON(http.StatusOK, gin.H{"deleted": true})
}

func ListQuotes(c *gin.Context) {
	quotes := []model.QuoteLibrary{}
	database.DB.Order("emotion_category asc, id asc").Find(&quotes)
	c.JSON(http.StatusOK, gin.H{"quotes": quotes})
}

func CreateQuote(c *gin.Context) {
	var item model.QuoteLibrary
	if err := c.ShouldBindJSON(&item); err != nil || strings.TrimSpace(item.QuoteText) == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Quote text required"})
		return
	}
	item.EmotionCategory = strings.ToUpper(strings.TrimSpace(item.EmotionCategory))
	database.DB.Create(&item)
	c.JSON(http.StatusCreated, gin.H{"quote": item})
}

func UpdateQuote(c *gin.Context) {
	id, _ := strconv.Atoi(c.Param("id"))
	var item model.QuoteLibrary
	if err := database.DB.First(&item, id).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Quote not found"})
		return
	}
	if err := c.ShouldBindJSON(&item); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid quote body"})
		return
	}
	database.DB.Save(&item)
	c.JSON(http.StatusOK, gin.H{"quote": item})
}

func DeleteQuote(c *gin.Context) {
	id, _ := strconv.Atoi(c.Param("id"))
	database.DB.Delete(&model.QuoteLibrary{}, id)
	c.JSON(http.StatusOK, gin.H{"deleted": true})
}

func computeRetentionEligible() (moodAbsCutoff, ventKudosCutoff, concernCutoff time.Time, absCnt, moodCnt, ventCnt, concernCnt, openCasesProtected int64) {
	now := time.Now()
	maMonths := database.GetSettingInt(database.DB, "retention_mood_absence_months", 6)
	vkMonths := database.GetSettingInt(database.DB, "retention_vent_kudos_months", 6)
	conYears := database.GetSettingInt(database.DB, "retention_concerns_years", 2)

	moodAbsCutoff = now.AddDate(0, -maMonths, 0)
	ventKudosCutoff = now.AddDate(0, -vkMonths, 0)
	concernCutoff = now.AddDate(-conYears, 0, 0)

	// Open counseling case student IDs are strictly protected from active data erasure
	var openStudentIDs []uint
	database.DB.Model(&model.CounselingCase{}).Where("stage != ?", "CLOSED").Distinct("student_id").Pluck("student_id", &openStudentIDs)
	openCasesProtected = int64(len(openStudentIDs))

	absQ := database.DB.Model(&model.AbsenceLog{}).Where("created_at < ?", moodAbsCutoff)
	moodQ := database.DB.Model(&model.TeacherMoodCheckIn{}).Where("created_at < ?", moodAbsCutoff)
	ventQ := database.DB.Model(&model.VentEntry{}).Where("created_at < ?", ventKudosCutoff)
	concQ := database.DB.Model(&model.ConcernReport{}).Where("status IN ('RESOLVED','DISMISSED') AND updated_at < ?", concernCutoff)

	if len(openStudentIDs) > 0 {
		absQ = absQ.Where("student_id NOT IN ?", openStudentIDs)
		moodQ = moodQ.Where("student_id NOT IN ?", openStudentIDs)
		ventQ = ventQ.Where("student_id NOT IN ?", openStudentIDs)
	}
	absQ.Count(&absCnt)
	moodQ.Count(&moodCnt)
	ventQ.Count(&ventCnt)
	concQ.Count(&concernCnt)
	return
}

func PreviewRetentionDisposal(c *gin.Context) {
	maCut, vkCut, conCut, absCnt, moodCnt, ventCnt, concernCnt, protected := computeRetentionEligible()
	c.JSON(http.StatusOK, gin.H{
		"cutoffs": gin.H{
			"mood_absence": maCut.Format("2006-01-02"),
			"vent_kudos":   vkCut.Format("2006-01-02"),
			"concerns":     conCut.Format("2006-01-02"),
		},
		"eligible_counts": gin.H{
			"absences":             absCnt,
			"moods":                moodCnt,
			"vents":                ventCnt,
			"closed_concerns":      concernCnt,
			"open_cases_protected": protected,
		},
	})
}

func ExecuteRetentionDisposal(c *gin.Context) {
	var req struct {
		Confirm bool `json:"confirm"`
	}
	if err := c.ShouldBindJSON(&req); err != nil || !req.Confirm {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Explicit confirm: true acknowledgment is required for disposal"})
		return
	}

	maCut, vkCut, conCut, _, _, _, _, protected := computeRetentionEligible()

	var openStudentIDs []uint
	database.DB.Model(&model.CounselingCase{}).Where("stage != ?", "CLOSED").Distinct("student_id").Pluck("student_id", &openStudentIDs)

	var purgedAbs, purgedMood, purgedVents, scrubbedConcerns int64
	database.DB.Transaction(func(tx *gorm.DB) error {
		absQ := tx.Where("created_at < ?", maCut)
		moodQ := tx.Where("created_at < ?", maCut)
		ventQ := tx.Where("created_at < ?", vkCut)
		if len(openStudentIDs) > 0 {
			absQ = absQ.Where("student_id NOT IN ?", openStudentIDs)
			moodQ = moodQ.Where("student_id NOT IN ?", openStudentIDs)
			ventQ = ventQ.Where("student_id NOT IN ?", openStudentIDs)
		}
		res1 := absQ.Delete(&model.AbsenceLog{})
		purgedAbs = res1.RowsAffected
		res2 := moodQ.Delete(&model.TeacherMoodCheckIn{})
		purgedMood = res2.RowsAffected
		res3 := ventQ.Delete(&model.VentEntry{})
		purgedVents = res3.RowsAffected

		// Scrub free-text narrative PII on expired resolved concerns while keeping statistical aggregates intact
		res4 := tx.Model(&model.ConcernReport{}).
			Where("status IN ('RESOLVED','DISMISSED') AND updated_at < ?", conCut).
			Updates(map[string]interface{}{
				"subject_student_name": "[REDACTED RETENTION]",
				"observation_details":  "[PURGED BY RETENTION SCHEDULE]",
				"gc_notes":             "[PURGED]",
			})
		scrubbedConcerns = res4.RowsAffected
		return nil
	})

	meta := fmt.Sprintf(`{"purged_absences":%d,"purged_moods":%d,"purged_vents":%d,"scrubbed_concerns":%d,"protected_open_cases":%d}`,
		purgedAbs, purgedMood, purgedVents, scrubbedConcerns, protected)
	middleware.LogSecurityAudit(c, "RETENTION_DISPOSAL", "DataRetention", nil, meta)
	middleware.LogClinicalAudit(c, "RETENTION_DISPOSAL", nil, "DataRetention", nil, meta)

	c.JSON(http.StatusOK, gin.H{
		"status":               "COMPLETED",
		"purged_absences":      purgedAbs,
		"purged_moods":         purgedMood,
		"purged_vents":         purgedVents,
		"scrubbed_concerns":    scrubbedConcerns,
		"protected_open_cases": protected,
	})
}

func GetSecurityAuditLogs(c *gin.Context) {
	var logs []model.SecurityAuditLog
	database.DB.Order("created_at desc").Limit(250).Find(&logs)
	c.JSON(http.StatusOK, gin.H{"logs": logs})
}
