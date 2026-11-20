package handler

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"campus-sentinel/backend/internal/database"
	"campus-sentinel/backend/internal/middleware"
	"campus-sentinel/backend/internal/model"
	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"github.com/pquerna/otp/totp"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

func setupAuthTestDB(t *testing.T) *gorm.DB {
	db, err := gorm.Open(sqlite.Open(fmt.Sprintf("file:auth_test_%d?mode=memory&cache=shared", time.Now().UnixNano())), &gorm.Config{
		Logger: logger.Default.LogMode(logger.Silent),
	})
	if err != nil {
		t.Fatalf("Failed to open test SQLite database: %v", err)
	}

	err = db.AutoMigrate(
		&model.User{},
		&model.Class{},
		&model.StudentProfile{},
		&model.AuditLog{},
	)
	if err != nil {
		t.Fatalf("Failed to auto migrate test database: %v", err)
	}

	database.DB = db
	return db
}

func setupAuthRouter() *gin.Engine {
	gin.SetMode(gin.TestMode)
	r := gin.New()

	api := r.Group("/api")
	{
		auth := api.Group("/auth")
		{
			auth.POST("/google", GoogleAuth)
			auth.POST("/mfa-verify", MFAVerify)
			auth.GET("/config", GetAuthConfig)
			auth.GET("/demo-switch", DemoSwitch)
		}

		protected := api.Group("/")
		protected.Use(middleware.AuthMiddleware())
		{
			protected.PUT("/auth/profile", UpdateProfile)
			admin := protected.Group("/admin")
			admin.Use(middleware.RequireRole(model.RoleAdmin))
			{
				admin.POST("/users", CreateUser)
				admin.POST("/users/:id/reset-mfa", ResetUserMFA)
			}
		}
	}

	return r
}

func TestAuthMFAFlow(t *testing.T) {
	db := setupAuthTestDB(t)
	router := setupAuthRouter()

	t.Run("GetAuthConfig returns configured google client id", func(t *testing.T) {
		os.Setenv("GOOGLE_CLIENT_ID", "test-google-client-id-12345")
		defer os.Unsetenv("GOOGLE_CLIENT_ID")

		req, _ := http.NewRequest(http.MethodGet, "/api/auth/config", nil)
		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)

		if w.Code != http.StatusOK {
			t.Fatalf("Expected 200, got %d: %s", w.Code, w.Body.String())
		}

		var res map[string]string
		if err := json.Unmarshal(w.Body.Bytes(), &res); err != nil {
			t.Fatalf("Failed to parse JSON response: %v", err)
		}
		if res["google_client_id"] != "test-google-client-id-12345" {
			t.Fatalf("Expected google_client_id 'test-google-client-id-12345', got: %s", res["google_client_id"])
		}
	})

	t.Run("GoogleAuth rejects unregistered user with 403", func(t *testing.T) {
		payload := map[string]string{
			"email": "unknown@example.com",
		}
		body, _ := json.Marshal(payload)
		req, _ := http.NewRequest(http.MethodPost, "/api/auth/google", bytes.NewBuffer(body))
		req.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)

		if w.Code != http.StatusForbidden {
			t.Fatalf("Expected 403 Forbidden, got %d: %s", w.Code, w.Body.String())
		}
	})

	t.Run("GoogleAuth rejects inactive user with 403", func(t *testing.T) {
		inactiveUser := model.User{
			Email:     "inactive@sentinel.edu",
			FirstName: "Inactive",
			LastName:  "User",
			Role:      model.RoleStudent,
			IsActive:  true,
		}
		db.Create(&inactiveUser)
		db.Model(&inactiveUser).Update("is_active", false)

		payload := map[string]string{
			"email": "inactive@sentinel.edu",
		}
		body, _ := json.Marshal(payload)
		req, _ := http.NewRequest(http.MethodPost, "/api/auth/google", bytes.NewBuffer(body))
		req.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)

		if w.Code != http.StatusForbidden {
			t.Fatalf("Expected 403 Forbidden, got %d: %s", w.Code, w.Body.String())
		}
	})

	t.Run("New User Setup: GoogleAuth initiates setup, MFAVerify enables TOTP", func(t *testing.T) {
		newUser := model.User{
			Email:       "newstudent@sentinel.edu",
			FirstName:   "New",
			LastName:    "Student",
			Role:        model.RoleStudent,
			IsActive:    true,
			TOTPEnabled: false,
		}
		if err := db.Create(&newUser).Error; err != nil {
			t.Fatalf("Failed to create user: %v", err)
		}

		// Step 1: GoogleAuth
		payload := map[string]string{
			"email":      newUser.Email,
			"google_id":  "gid-987654",
			"avatar_url": "https://avatar.example.com/pic.png",
		}
		body, _ := json.Marshal(payload)
		req, _ := http.NewRequest(http.MethodPost, "/api/auth/google", bytes.NewBuffer(body))
		req.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)

		if w.Code != http.StatusOK {
			t.Fatalf("Expected 200, got %d: %s", w.Code, w.Body.String())
		}

		var googleRes struct {
			MFARequired bool   `json:"mfa_required"`
			MFATicket   string `json:"mfa_ticket"`
			Enrolled    bool   `json:"enrolled"`
			Secret      string `json:"secret"`
			OtpauthURL  string `json:"otpauth_url"`
			QRCode      string `json:"qr_code"`
			Email       string `json:"email"`
		}
		if err := json.Unmarshal(w.Body.Bytes(), &googleRes); err != nil {
			t.Fatalf("Failed to decode response: %v", err)
		}

		if !googleRes.MFARequired {
			t.Fatal("Expected mfa_required to be true")
		}
		if googleRes.Enrolled {
			t.Fatal("Expected enrolled to be false for new setup")
		}
		if googleRes.MFATicket == "" {
			t.Fatal("Expected mfa_ticket to be non-empty")
		}
		if googleRes.Secret == "" || googleRes.OtpauthURL == "" {
			t.Fatal("Expected secret and otpauth_url to be returned for new setup")
		}
		if !strings.HasPrefix(googleRes.QRCode, "data:image/png;base64,") {
			t.Fatalf("Expected qr_code to start with 'data:image/png;base64,', got: %s", googleRes.QRCode)
		}

		// Step 2: MFAVerify with invalid code returns 401
		invalidVerifyPayload := map[string]string{
			"mfa_ticket": googleRes.MFATicket,
			"totp_code":  "000000",
		}
		invBody, _ := json.Marshal(invalidVerifyPayload)
		req, _ = http.NewRequest(http.MethodPost, "/api/auth/mfa-verify", bytes.NewBuffer(invBody))
		req.Header.Set("Content-Type", "application/json")
		w = httptest.NewRecorder()
		router.ServeHTTP(w, req)

		if w.Code != http.StatusUnauthorized {
			t.Fatalf("Expected 401 Unauthorized for invalid code, got %d: %s", w.Code, w.Body.String())
		}

		// Step 3: MFAVerify with valid code returns token & user, and saves TOTP
		validCode, err := totp.GenerateCode(googleRes.Secret, time.Now())
		if err != nil {
			t.Fatalf("Failed to generate totp code: %v", err)
		}

		validVerifyPayload := map[string]string{
			"mfa_ticket": googleRes.MFATicket,
			"totp_code":  validCode,
		}
		valBody, _ := json.Marshal(validVerifyPayload)
		req, _ = http.NewRequest(http.MethodPost, "/api/auth/mfa-verify", bytes.NewBuffer(valBody))
		req.Header.Set("Content-Type", "application/json")
		w = httptest.NewRecorder()
		router.ServeHTTP(w, req)

		if w.Code != http.StatusOK {
			t.Fatalf("Expected 200 OK for valid verify, got %d: %s", w.Code, w.Body.String())
		}

		var verifyRes struct {
			Token string     `json:"token"`
			User  model.User `json:"user"`
		}
		if err := json.Unmarshal(w.Body.Bytes(), &verifyRes); err != nil {
			t.Fatalf("Failed to decode verify response: %v", err)
		}

		if verifyRes.Token == "" {
			t.Fatal("Expected JWT token in verify response")
		}
		if !verifyRes.User.TOTPEnabled {
			t.Fatal("Expected user.TOTPEnabled to be true in verify response")
		}

		// Verify database was updated
		var updatedUser model.User
		db.First(&updatedUser, newUser.ID)
		if !updatedUser.TOTPEnabled || updatedUser.TOTPSecret != googleRes.Secret {
			t.Fatalf("Expected user to have TOTPEnabled=true and secret=%s, got enabled=%v secret=%s", googleRes.Secret, updatedUser.TOTPEnabled, updatedUser.TOTPSecret)
		}

		// Re-using the ticket should fail with 401
		req, _ = http.NewRequest(http.MethodPost, "/api/auth/mfa-verify", bytes.NewBuffer(valBody))
		req.Header.Set("Content-Type", "application/json")
		w = httptest.NewRecorder()
		router.ServeHTTP(w, req)
		if w.Code != http.StatusUnauthorized {
			t.Fatalf("Expected 401 on re-used ticket, got %d: %s", w.Code, w.Body.String())
		}
	})

	t.Run("Enrolled User: GoogleAuth requests TOTP code, MFAVerify verifies and logs in", func(t *testing.T) {
		enrolledKey, err := totp.Generate(totp.GenerateOpts{
			Issuer:      "Campus Sentinel",
			AccountName: "enrolled@sentinel.edu",
		})
		if err != nil {
			t.Fatalf("Failed to generate enrolled secret: %v", err)
		}

		enrolledUser := model.User{
			Email:       "enrolled@sentinel.edu",
			FirstName:   "Enrolled",
			LastName:    "User",
			Role:        model.RoleTeacher,
			IsActive:    true,
			TOTPEnabled: true,
			TOTPSecret:  enrolledKey.Secret(),
		}
		if err := db.Create(&enrolledUser).Error; err != nil {
			t.Fatalf("Failed to create user: %v", err)
		}

		// GoogleAuth
		payload := map[string]string{
			"email": enrolledUser.Email,
		}
		body, _ := json.Marshal(payload)
		req, _ := http.NewRequest(http.MethodPost, "/api/auth/google", bytes.NewBuffer(body))
		req.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)

		if w.Code != http.StatusOK {
			t.Fatalf("Expected 200, got %d: %s", w.Code, w.Body.String())
		}

		var googleRes struct {
			MFARequired bool   `json:"mfa_required"`
			MFATicket   string `json:"mfa_ticket"`
			Enrolled    bool   `json:"enrolled"`
			Secret      string `json:"secret"`
			Email       string `json:"email"`
		}
		if err := json.Unmarshal(w.Body.Bytes(), &googleRes); err != nil {
			t.Fatalf("Failed to decode response: %v", err)
		}

		if !googleRes.MFARequired || !googleRes.Enrolled {
			t.Fatalf("Expected mfa_required=true, enrolled=true; got required=%v enrolled=%v", googleRes.MFARequired, googleRes.Enrolled)
		}
		if googleRes.Secret != "" {
			t.Fatalf("Expected secret to be empty for already enrolled user, got: %s", googleRes.Secret)
		}

		// Verify with valid code
		code, _ := totp.GenerateCode(enrolledUser.TOTPSecret, time.Now())
		verifyPayload := map[string]string{
			"mfa_ticket": googleRes.MFATicket,
			"totp_code":  code,
		}
		vBody, _ := json.Marshal(verifyPayload)
		req, _ = http.NewRequest(http.MethodPost, "/api/auth/mfa-verify", bytes.NewBuffer(vBody))
		req.Header.Set("Content-Type", "application/json")
		w = httptest.NewRecorder()
		router.ServeHTTP(w, req)

		if w.Code != http.StatusOK {
			t.Fatalf("Expected 200 OK, got %d: %s", w.Code, w.Body.String())
		}
	})

	t.Run("Admin Management: CreateUser and ResetUserMFA", func(t *testing.T) {
		admin := model.User{
			Email:     "admin_auth@sentinel.edu",
			Role:      model.RoleAdmin,
			FirstName: "Admin",
			LastName:  "Master",
			IsActive:  true,
		}
		db.Create(&admin)
		token, _ := middleware.GenerateJWT(admin)

		// CreateUser
		createPayload := map[string]string{
			"email":      "newbie@sentinel.edu",
			"first_name": "Newbie",
			"last_name":  "User",
			"role":       "STUDENT",
		}
		cBody, _ := json.Marshal(createPayload)
		req, _ := http.NewRequest(http.MethodPost, "/api/admin/users", bytes.NewBuffer(cBody))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Authorization", "Bearer "+token)
		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)

		if w.Code != http.StatusCreated && w.Code != http.StatusOK {
			t.Fatalf("Expected 200 or 201 for admin CreateUser, got %d: %s", w.Code, w.Body.String())
		}

		var createdUser model.User
		if err := db.Where("email = ?", "newbie@sentinel.edu").First(&createdUser).Error; err != nil {
			t.Fatalf("Created user not found in database: %v", err)
		}
		if !createdUser.IsActive || createdUser.TOTPEnabled {
			t.Fatalf("Expected IsActive=true, TOTPEnabled=false; got %v, %v", createdUser.IsActive, createdUser.TOTPEnabled)
		}

		// Set TOTPEnabled to true on createdUser to test ResetUserMFA
		createdUser.TOTPEnabled = true
		createdUser.TOTPSecret = "SECRETTEST12345"
		db.Save(&createdUser)

		// ResetUserMFA
		req, _ = http.NewRequest(http.MethodPost, fmt.Sprintf("/api/admin/users/%d/reset-mfa", createdUser.ID), nil)
		req.Header.Set("Authorization", "Bearer "+token)
		w = httptest.NewRecorder()
		router.ServeHTTP(w, req)

		if w.Code != http.StatusOK {
			t.Fatalf("Expected 200 for ResetUserMFA, got %d: %s", w.Code, w.Body.String())
		}

		var reloadedUser model.User
		db.First(&reloadedUser, createdUser.ID)
		if reloadedUser.TOTPEnabled || reloadedUser.TOTPSecret != "" {
			t.Fatalf("Expected TOTPEnabled=false and empty secret, got enabled=%v secret=%s", reloadedUser.TOTPEnabled, reloadedUser.TOTPSecret)
		}
	})

	t.Run("UpdateProfile updates user personal info and picture", func(t *testing.T) {
		profileUser := model.User{
			Email:     "profiler@sentinel.edu",
			Role:      model.RoleStudent,
			FirstName: "Initial",
			LastName:  "Student",
			IsActive:  true,
		}
		db.Create(&profileUser)

		token, err := middleware.GenerateJWT(profileUser)
		if err != nil {
			t.Fatalf("Failed to generate JWT: %v", err)
		}

		profilePayload := map[string]string{
			"first_name":   "Lerwin",
			"last_name":    "Gersaniba",
			"avatar_url":   "https://api.dicebear.com/7.x/bottts/svg?seed=Lerwin",
			"phone_number": "0917-555-1234",
			"bio":          "System Super Administrator",
		}
		body, _ := json.Marshal(profilePayload)

		req, _ := http.NewRequest(http.MethodPut, "/api/auth/profile", bytes.NewBuffer(body))
		req.Header.Set("Authorization", "Bearer "+token)
		req.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)

		if w.Code != http.StatusOK {
			t.Fatalf("Expected 200 for UpdateProfile, got %d: %s", w.Code, w.Body.String())
		}

		var updated model.User
		db.First(&updated, profileUser.ID)
		if updated.FirstName != "Lerwin" || updated.LastName != "Gersaniba" || !updated.ProfileCompleted {
			t.Fatalf("UpdateProfile did not persist: firstName=%s, lastName=%s, completed=%v", updated.FirstName, updated.LastName, updated.ProfileCompleted)
		}
		if updated.PhoneNumber != "0917-555-1234" || updated.Bio != "System Super Administrator" {
			t.Fatalf("Phone or bio not persisted: phone=%s, bio=%s", updated.PhoneNumber, updated.Bio)
		}
	})
}
