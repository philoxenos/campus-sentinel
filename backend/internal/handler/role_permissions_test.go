package handler

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	"campus-sentinel/backend/internal/database"
	"campus-sentinel/backend/internal/middleware"
	"campus-sentinel/backend/internal/model"

	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

func setupTestDB(t *testing.T) *gorm.DB {
	db, err := gorm.Open(sqlite.Open("file::memory:?cache=shared"), &gorm.Config{
		Logger: logger.Default.LogMode(logger.Silent),
	})
	if err != nil {
		t.Fatalf("Failed to open test SQLite database: %v", err)
	}

	err = db.AutoMigrate(
		&model.User{},
		&model.Class{},
		&model.StudentProfile{},
		&model.IncidentReport{},
		&model.CounselingCase{},
		&model.VentThread{},
		&model.VentMessage{},
		&model.DailyMood{},
		&model.AttendanceLog{},
		&model.BehavioralObservation{},
		&model.RiskEvaluation{},
		&model.AuditLog{},
	)
	if err != nil {
		t.Fatalf("Failed to auto migrate test database: %v", err)
	}

	database.DB = db
	return db
}

func setupTestRouter() *gin.Engine {
	gin.SetMode(gin.TestMode)
	r := gin.New()

	api := r.Group("/api")
	protected := api.Group("/")
	protected.Use(middleware.AuthMiddleware())
	{
		// Guidance Counselor Access Strictly COUNSELOR (Incidents & Cases)
		counselor := protected.Group("/")
		counselor.Use(middleware.RequireRole(model.RoleCounselor))
		{
			counselor.GET("/incidents", GetIncidents)
			counselor.PUT("/incidents/:id/status", UpdateIncidentStatus)
			counselor.GET("/cases", GetCases)
			counselor.POST("/cases", CreateCase)
			counselor.PUT("/cases/:id", UpdateCase)
		}

		// Staff Access (Counselor, GLC, Admin)
		staff := protected.Group("/")
		staff.Use(middleware.RequireRole(model.RoleCounselor, model.RoleGLC, model.RoleAdmin))
		{
			staff.GET("/dashboard/student/:id", GetStudentBehavioralProfile)
		}

		// Vent Space
		protected.GET("/vent/thread", GetVentThread)
		protected.POST("/vent/message", SendVentMessage)

		// Super Admin / Admin access
		admin := protected.Group("/")
		admin.Use(middleware.RequireRole(model.RoleAdmin))
		{
			admin.POST("/users", CreateUser)
			admin.PUT("/users/:id/status", UpdateUserStatus)
			admin.PUT("/users/:id/role", UpdateUserRole)
		}
	}

	return r
}

func TestRolePermissions(t *testing.T) {
	db := setupTestDB(t)
	router := setupTestRouter()

	t.Run("Counselor can access /api/incidents (HTTP 200)", func(t *testing.T) {
		counselor := model.User{
			Email:     "counselor_test@sentinel.edu",
			Role:      model.RoleCounselor,
			FirstName: "Maria",
			LastName:  "Santos",
			IsActive:  true,
		}
		if err := db.Create(&counselor).Error; err != nil {
			t.Fatalf("Failed to create counselor user: %v", err)
		}

		token, err := middleware.GenerateJWT(counselor)
		if err != nil {
			t.Fatalf("Failed to generate token: %v", err)
		}

		req, _ := http.NewRequest(http.MethodGet, "/api/incidents", nil)
		req.Header.Set("Authorization", "Bearer "+token)
		w := httptest.NewRecorder()

		router.ServeHTTP(w, req)

		if w.Code != http.StatusOK {
			t.Fatalf("Expected status 200, got %d. Body: %s", w.Code, w.Body.String())
		}
	})

	t.Run("GLC receives 403 on /api/incidents", func(t *testing.T) {
		glc := model.User{
			Email:     "glc_test@sentinel.edu",
			Role:      model.RoleGLC,
			FirstName: "Grade",
			LastName:  "Leader",
			IsActive:  true,
		}
		if err := db.Create(&glc).Error; err != nil {
			t.Fatalf("Failed to create GLC user: %v", err)
		}

		token, err := middleware.GenerateJWT(glc)
		if err != nil {
			t.Fatalf("Failed to generate token: %v", err)
		}

		req, _ := http.NewRequest(http.MethodGet, "/api/incidents", nil)
		req.Header.Set("Authorization", "Bearer "+token)
		w := httptest.NewRecorder()

		router.ServeHTTP(w, req)

		if w.Code != http.StatusForbidden {
			t.Fatalf("Expected status 403 Forbidden, got %d. Body: %s", w.Code, w.Body.String())
		}
	})

	t.Run("Admin receives 403 on /api/incidents", func(t *testing.T) {
		admin := model.User{
			Email:     "admin_test@sentinel.edu",
			Role:      model.RoleAdmin,
			FirstName: "Admin",
			LastName:  "User",
			IsActive:  true,
		}
		if err := db.Create(&admin).Error; err != nil {
			t.Fatalf("Failed to create Admin user: %v", err)
		}

		token, err := middleware.GenerateJWT(admin)
		if err != nil {
			t.Fatalf("Failed to generate token: %v", err)
		}

		req, _ := http.NewRequest(http.MethodGet, "/api/incidents", nil)
		req.Header.Set("Authorization", "Bearer "+token)
		w := httptest.NewRecorder()

		router.ServeHTTP(w, req)

		if w.Code != http.StatusForbidden {
			t.Fatalf("Expected status 403 Forbidden, got %d. Body: %s", w.Code, w.Body.String())
		}
	})

	t.Run("Admin can deactivate other user (HTTP 200)", func(t *testing.T) {
		admin := model.User{
			Email:     "admin_deact@sentinel.edu",
			Role:      model.RoleAdmin,
			FirstName: "Super",
			LastName:  "Admin",
			IsActive:  true,
		}
		if err := db.Create(&admin).Error; err != nil {
			t.Fatalf("Failed to create Admin user: %v", err)
		}

		targetUser := model.User{
			Email:     "target_student@sentinel.edu",
			Role:      model.RoleStudent,
			FirstName: "Student",
			LastName:  "One",
			IsActive:  true,
		}
		if err := db.Create(&targetUser).Error; err != nil {
			t.Fatalf("Failed to create target user: %v", err)
		}

		token, err := middleware.GenerateJWT(admin)
		if err != nil {
			t.Fatalf("Failed to generate token: %v", err)
		}

		bodyBytes, _ := json.Marshal(map[string]bool{"is_active": false})
		req, _ := http.NewRequest(http.MethodPut, fmt.Sprintf("/api/users/%d/status", targetUser.ID), bytes.NewBuffer(bodyBytes))
		req.Header.Set("Authorization", "Bearer "+token)
		req.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()

		router.ServeHTTP(w, req)

		if w.Code != http.StatusOK {
			t.Fatalf("Expected status 200, got %d. Body: %s", w.Code, w.Body.String())
		}

		var updatedUser model.User
		db.First(&updatedUser, targetUser.ID)
		if updatedUser.IsActive {
			t.Fatalf("Expected target user to be deactivated, but is_active is true")
		}
	})

	t.Run("Admin attempting self-deactivation returns 400", func(t *testing.T) {
		admin := model.User{
			Email:     "admin_self@sentinel.edu",
			Role:      model.RoleAdmin,
			FirstName: "Self",
			LastName:  "Admin",
			IsActive:  true,
		}
		if err := db.Create(&admin).Error; err != nil {
			t.Fatalf("Failed to create Admin user: %v", err)
		}

		token, err := middleware.GenerateJWT(admin)
		if err != nil {
			t.Fatalf("Failed to generate token: %v", err)
		}

		bodyBytes, _ := json.Marshal(map[string]bool{"is_active": false})
		req, _ := http.NewRequest(http.MethodPut, fmt.Sprintf("/api/users/%d/status", admin.ID), bytes.NewBuffer(bodyBytes))
		req.Header.Set("Authorization", "Bearer "+token)
		req.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()

		router.ServeHTTP(w, req)

		if w.Code != http.StatusBadRequest {
			t.Fatalf("Expected status 400 Bad Request, got %d. Body: %s", w.Code, w.Body.String())
		}

		var updatedAdmin model.User
		db.First(&updatedAdmin, admin.ID)
		if !updatedAdmin.IsActive {
			t.Fatalf("Expected admin user to remain active, but is_active is false")
		}
	})

	t.Run("Cases endpoint: Counselor 200, GLC 403, Admin 403", func(t *testing.T) {
		counselor := model.User{
			Email:     "counselor_cases@sentinel.edu",
			Role:      model.RoleCounselor,
			FirstName: "Counselor",
			LastName:  "Santos",
			IsActive:  true,
		}
		db.Create(&counselor)
		cToken, _ := middleware.GenerateJWT(counselor)

		glc := model.User{
			Email:     "glc_cases@sentinel.edu",
			Role:      model.RoleGLC,
			FirstName: "GLC",
			LastName:  "Lead",
			IsActive:  true,
		}
		db.Create(&glc)
		glcToken, _ := middleware.GenerateJWT(glc)

		admin := model.User{
			Email:     "admin_cases@sentinel.edu",
			Role:      model.RoleAdmin,
			FirstName: "Admin",
			LastName:  "Boss",
			IsActive:  true,
		}
		db.Create(&admin)
		aToken, _ := middleware.GenerateJWT(admin)

		// 1. Counselor GET /api/cases -> 200
		req, _ := http.NewRequest(http.MethodGet, "/api/cases", nil)
		req.Header.Set("Authorization", "Bearer "+cToken)
		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)
		if w.Code != http.StatusOK {
			t.Fatalf("Expected Counselor /api/cases to return 200, got %d", w.Code)
		}

		// 2. GLC GET /api/cases -> 403
		req, _ = http.NewRequest(http.MethodGet, "/api/cases", nil)
		req.Header.Set("Authorization", "Bearer "+glcToken)
		w = httptest.NewRecorder()
		router.ServeHTTP(w, req)
		if w.Code != http.StatusForbidden {
			t.Fatalf("Expected GLC /api/cases to return 403 Forbidden, got %d", w.Code)
		}

		// 3. Admin GET /api/cases -> 403
		req, _ = http.NewRequest(http.MethodGet, "/api/cases", nil)
		req.Header.Set("Authorization", "Bearer "+aToken)
		w = httptest.NewRecorder()
		router.ServeHTTP(w, req)
		if w.Code != http.StatusForbidden {
			t.Fatalf("Expected Admin /api/cases to return 403 Forbidden, got %d", w.Code)
		}
	})

	t.Run("Behavioral Profile: Counselor sees incidents, non-Counselor receives empty array", func(t *testing.T) {
		student := model.User{
			Email:     "student_profile_test@sentinel.edu",
			Role:      model.RoleStudent,
			FirstName: "Test",
			LastName:  "Student",
			IsActive:  true,
		}
		db.Create(&student)

		// Create incident for student
		inc := model.IncidentReport{
			TrackingCode:    "CS-TEST-001",
			ReporterType:    "TEACHER",
			TargetStudentID: &student.ID,
			Narrative:       "Confidential bullying report",
			Status:          "UNVERIFIED",
		}
		db.Create(&inc)

		counselor := model.User{
			Email:     "counselor_prof@sentinel.edu",
			Role:      model.RoleCounselor,
			FirstName: "Maria",
			LastName:  "Santos",
			IsActive:  true,
		}
		db.Create(&counselor)
		cToken, _ := middleware.GenerateJWT(counselor)

		glc := model.User{
			Email:     "glc_prof@sentinel.edu",
			Role:      model.RoleGLC,
			FirstName: "Leader",
			LastName:  "One",
			IsActive:  true,
		}
		db.Create(&glc)
		glcToken, _ := middleware.GenerateJWT(glc)

		// Counselor fetches student profile: incidents should be present
		req, _ := http.NewRequest(http.MethodGet, fmt.Sprintf("/api/dashboard/student/%d", student.ID), nil)
		req.Header.Set("Authorization", "Bearer "+cToken)
		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)
		if w.Code != http.StatusOK {
			t.Fatalf("Expected 200, got %d", w.Code)
		}

		var cRes map[string]interface{}
		json.Unmarshal(w.Body.Bytes(), &cRes)
		cIncidents := cRes["incidents"].([]interface{})
		if len(cIncidents) != 1 {
			t.Fatalf("Expected Counselor to view 1 incident report, got %d", len(cIncidents))
		}

		// GLC fetches student profile: incidents should be stripped to empty array
		req, _ = http.NewRequest(http.MethodGet, fmt.Sprintf("/api/dashboard/student/%d", student.ID), nil)
		req.Header.Set("Authorization", "Bearer "+glcToken)
		w = httptest.NewRecorder()
		router.ServeHTTP(w, req)
		if w.Code != http.StatusOK {
			t.Fatalf("Expected 200, got %d", w.Code)
		}

		var glcRes map[string]interface{}
		json.Unmarshal(w.Body.Bytes(), &glcRes)
		glcIncidents := glcRes["incidents"].([]interface{})
		if len(glcIncidents) != 0 {
			t.Fatalf("Expected GLC to see 0 incident reports, got %d", len(glcIncidents))
		}
	})

	t.Run("Vent Space IDOR & Role Authorization", func(t *testing.T) {
		assignedCounselor := model.User{
			Email:     "assigned_counselor@sentinel.edu",
			Role:      model.RoleCounselor,
			FirstName: "Assigned",
			LastName:  "Counselor",
			IsActive:  true,
		}
		db.Create(&assignedCounselor)
		assignedToken, _ := middleware.GenerateJWT(assignedCounselor)

		unassignedCounselor := model.User{
			Email:     "unassigned_counselor@sentinel.edu",
			Role:      model.RoleCounselor,
			FirstName: "Unassigned",
			LastName:  "Counselor",
			IsActive:  true,
		}
		db.Create(&unassignedCounselor)
		unassignedToken, _ := middleware.GenerateJWT(unassignedCounselor)

		studentUser := model.User{
			Email:     "vent_student@sentinel.edu",
			Role:      model.RoleStudent,
			FirstName: "Vent",
			LastName:  "Student",
			IsActive:  true,
		}
		db.Create(&studentUser)
		studentToken, _ := middleware.GenerateJWT(studentUser)

		// Create vent thread assigned to assignedCounselor
		thread := model.VentThread{
			StudentID:   studentUser.ID,
			CounselorID: assignedCounselor.ID,
			Status:      "OPEN",
		}
		db.Create(&thread)

		glcUser := model.User{
			Email:     "glc_vent@sentinel.edu",
			Role:      model.RoleGLC,
			FirstName: "GLC",
			LastName:  "Observer",
			IsActive:  true,
		}
		db.Create(&glcUser)
		glcToken, _ := middleware.GenerateJWT(glcUser)

		// 1. Student queries own thread -> 200 OK
		req, _ := http.NewRequest(http.MethodGet, "/api/vent/thread", nil)
		req.Header.Set("Authorization", "Bearer "+studentToken)
		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)
		if w.Code != http.StatusOK {
			t.Fatalf("Expected student to access own thread with 200, got %d", w.Code)
		}

		// 2. Assigned counselor queries student thread -> 200 OK
		req, _ = http.NewRequest(http.MethodGet, fmt.Sprintf("/api/vent/thread?student_id=%d", studentUser.ID), nil)
		req.Header.Set("Authorization", "Bearer "+assignedToken)
		w = httptest.NewRecorder()
		router.ServeHTTP(w, req)
		if w.Code != http.StatusOK {
			t.Fatalf("Expected assigned counselor to access thread with 200, got %d", w.Code)
		}

		// 3. Unassigned counselor queries student thread -> 403 Forbidden
		req, _ = http.NewRequest(http.MethodGet, fmt.Sprintf("/api/vent/thread?student_id=%d", studentUser.ID), nil)
		req.Header.Set("Authorization", "Bearer "+unassignedToken)
		w = httptest.NewRecorder()
		router.ServeHTTP(w, req)
		if w.Code != http.StatusForbidden {
			t.Fatalf("Expected unassigned counselor to receive 403 Forbidden, got %d", w.Code)
		}

		// 4. GLC queries vent thread -> 403 Forbidden
		req, _ = http.NewRequest(http.MethodGet, "/api/vent/thread", nil)
		req.Header.Set("Authorization", "Bearer "+glcToken)
		w = httptest.NewRecorder()
		router.ServeHTTP(w, req)
		if w.Code != http.StatusForbidden {
			t.Fatalf("Expected GLC to receive 403 Forbidden on vent space, got %d", w.Code)
		}

		// 5. SendVentMessage: Unassigned counselor cannot inject messages into thread -> 403
		msgPayload := map[string]interface{}{
			"thread_id": thread.ID,
			"message":   "Unauthorized message injection",
		}
		msgBytes, _ := json.Marshal(msgPayload)
		req, _ = http.NewRequest(http.MethodPost, "/api/vent/message", bytes.NewBuffer(msgBytes))
		req.Header.Set("Authorization", "Bearer "+unassignedToken)
		req.Header.Set("Content-Type", "application/json")
		w = httptest.NewRecorder()
		router.ServeHTTP(w, req)
		if w.Code != http.StatusForbidden {
			t.Fatalf("Expected SendVentMessage to return 403 for unauthorized caller, got %d", w.Code)
		}

		// 6. SendVentMessage: Assigned counselor can send message -> 201
		msgPayload["message"] = "I am here to support you."
		msgBytes, _ = json.Marshal(msgPayload)
		req, _ = http.NewRequest(http.MethodPost, "/api/vent/message", bytes.NewBuffer(msgBytes))
		req.Header.Set("Authorization", "Bearer "+assignedToken)
		req.Header.Set("Content-Type", "application/json")
		w = httptest.NewRecorder()
		router.ServeHTTP(w, req)
		if w.Code != http.StatusCreated {
			t.Fatalf("Expected SendVentMessage to return 201 for assigned counselor, got %d", w.Code)
		}
	})

	t.Run("Canonical Role Validation on CreateUser and UpdateUserRole", func(t *testing.T) {
		admin := model.User{
			Email:     "admin_role_validator@sentinel.edu",
			Role:      model.RoleAdmin,
			FirstName: "Admin",
			LastName:  "Valid",
			IsActive:  true,
		}
		db.Create(&admin)
		adminToken, _ := middleware.GenerateJWT(admin)

		targetUser := model.User{
			Email:     "target_role_user@sentinel.edu",
			Role:      model.RoleStudent,
			FirstName: "Target",
			LastName:  "User",
			IsActive:  true,
		}
		db.Create(&targetUser)

		// 1. UpdateUserRole with invalid role -> 400 Bad Request
		for _, invalidRole := range []string{"SUPERUSER", "ROOT", "PARENT", "GUEST", "", "random"} {
			body, _ := json.Marshal(map[string]string{"role": invalidRole})
			req, _ := http.NewRequest(http.MethodPut, fmt.Sprintf("/api/users/%d/role", targetUser.ID), bytes.NewBuffer(body))
			req.Header.Set("Authorization", "Bearer "+adminToken)
			req.Header.Set("Content-Type", "application/json")
			w := httptest.NewRecorder()
			router.ServeHTTP(w, req)
			if w.Code != http.StatusBadRequest {
				t.Fatalf("Expected 400 Bad Request for invalid role '%s', got %d", invalidRole, w.Code)
			}
		}

		// 2. UpdateUserRole with all 5 canonical roles -> 200 OK
		canonicalRoles := []model.Role{
			model.RoleStudent,
			model.RoleTeacher,
			model.RoleCounselor,
			model.RoleGLC,
			model.RoleAdmin,
		}
		for _, r := range canonicalRoles {
			body, _ := json.Marshal(map[string]model.Role{"role": r})
			req, _ := http.NewRequest(http.MethodPut, fmt.Sprintf("/api/users/%d/role", targetUser.ID), bytes.NewBuffer(body))
			req.Header.Set("Authorization", "Bearer "+adminToken)
			req.Header.Set("Content-Type", "application/json")
			w := httptest.NewRecorder()
			router.ServeHTTP(w, req)
			if w.Code != http.StatusOK {
				t.Fatalf("Expected 200 OK for canonical role '%s', got %d", r, w.Code)
			}
		}

		// 3. CreateUser with invalid role -> 400 Bad Request
		invalidCreate := map[string]string{
			"email":      "badrole@sentinel.edu",
			"first_name": "Bad",
			"last_name":  "Role",
			"role":       "HACKER",
		}
		body, _ := json.Marshal(invalidCreate)
		req, _ := http.NewRequest(http.MethodPost, "/api/users", bytes.NewBuffer(body))
		req.Header.Set("Authorization", "Bearer "+adminToken)
		req.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)
		if w.Code != http.StatusBadRequest {
			t.Fatalf("Expected 400 Bad Request for CreateUser with invalid role, got %d", w.Code)
		}

		// 4. CreateUser with valid canonical role -> 201 Created
		validCreate := map[string]string{
			"email":      "counselor_new@sentinel.edu",
			"first_name": "New",
			"last_name":  "Counselor",
			"role":       "COUNSELOR",
		}
		body, _ = json.Marshal(validCreate)
		req, _ = http.NewRequest(http.MethodPost, "/api/users", bytes.NewBuffer(body))
		req.Header.Set("Authorization", "Bearer "+adminToken)
		req.Header.Set("Content-Type", "application/json")
		w = httptest.NewRecorder()
		router.ServeHTTP(w, req)
		if w.Code != http.StatusCreated {
			t.Fatalf("Expected 201 Created for CreateUser with canonical role COUNSELOR, got %d", w.Code)
		}
	})
}
