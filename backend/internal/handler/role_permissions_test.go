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
		// Incidents strictly Guidance Counselor only
		counselorOnly := protected.Group("/")
		counselorOnly.Use(middleware.RequireRole(model.RoleCounselor))
		{
			counselorOnly.GET("/incidents", GetIncidents)
			counselorOnly.PUT("/incidents/:id/status", UpdateIncidentStatus)
		}

		// Super Admin / Admin access
		admin := protected.Group("/")
		admin.Use(middleware.RequireRole(model.RoleAdmin))
		{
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
}
