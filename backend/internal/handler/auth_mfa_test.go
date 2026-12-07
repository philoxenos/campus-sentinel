package handler_test

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"time"

	"campus-sentinel/backend/internal/database"
	"campus-sentinel/backend/internal/handler"
	"campus-sentinel/backend/internal/middleware"
	"campus-sentinel/backend/internal/model"
	"campus-sentinel/backend/internal/service"

	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"github.com/pquerna/otp/totp"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

func setupHandlerTestRouter(t *testing.T, googleMockHandler http.HandlerFunc) (*gin.Engine, *gorm.DB) {
	t.Helper()
	gin.SetMode(gin.TestMode)

	dbPath := filepath.Join(t.TempDir(), "handler_test.db")
	db, err := gorm.Open(sqlite.Open(dbPath), &gorm.Config{
		Logger: logger.Default.LogMode(logger.Silent),
	})
	if err != nil {
		t.Fatalf("failed opening sqlite db: %v", err)
	}
	if err := database.AutoMigrate(db); err != nil {
		t.Fatalf("failed automigrate: %v", err)
	}
	database.DB = db
	t.Cleanup(func() {
		if sqlDB, err := db.DB(); err == nil {
			_ = sqlDB.Close()
		}
	})
	database.EnsureDefaultSettings(db)
	database.EnsureCuratedLibraries(db)
	database.SeedSyntheticData(db)
	database.EnsureSuperAdmin(db)

	if googleMockHandler != nil {
		srv := httptest.NewServer(googleMockHandler)
		t.Cleanup(srv.Close)
		handler.SetGoogleVerifier(service.NewGoogleVerifierWithEndpoints(srv.Client(), srv.URL+"/tokeninfo", srv.URL+"/userinfo"))
		t.Cleanup(func() {
			handler.SetGoogleVerifier(service.DefaultGoogleVerifier)
		})
	}

	r := handler.BuildRouter()
	return r, db
}

func makeJWT(t *testing.T, db *gorm.DB, email string) (string, model.User) {
	t.Helper()
	var u model.User
	if err := db.Where("LOWER(email) = ?", email).First(&u).Error; err != nil {
		t.Fatalf("failed finding seeded user %s: %v", email, err)
	}
	tok, err := middleware.GenerateJWT(u)
	if err != nil {
		t.Fatalf("failed signing jwt: %v", err)
	}
	return tok, u
}

func TestGoogleOAuthServerVerificationAndMFAFlow(t *testing.T) {
	os.Unsetenv("DEMO_MODE")
	t.Setenv("GOOGLE_CLIENT_ID", "test-client-id")

	r, db := setupHandlerTestRouter(t, func(w http.ResponseWriter, r *http.Request) {
		token := r.URL.Query().Get("id_token")
		if token == "valid-counselor-idtoken" {
			json.NewEncoder(w).Encode(map[string]interface{}{
				"sub":            "google-sub-910",
				"email":          "counselor.santos@sentinel.edu",
				"email_verified": true,
				"aud":            "test-client-id",
				"given_name":     "Maria",
				"family_name":    "Santos",
			})
			return
		}
		if token == "unverified-idtoken" {
			json.NewEncoder(w).Encode(map[string]interface{}{
				"sub":            "google-unverified",
				"email":          "counselor.santos@sentinel.edu",
				"email_verified": false,
				"aud":            "test-client-id",
			})
			return
		}
		w.WriteHeader(http.StatusBadRequest)
	})

	// 1. CRIT-01: Raw email without Google token must fail when DEMO_MODE is unset
	rawBody, _ := json.Marshal(map[string]string{"email": "counselor.santos@sentinel.edu"})
	req1 := httptest.NewRequest(http.MethodPost, "/api/auth/google", bytes.NewReader(rawBody))
	req1.Header.Set("Content-Type", "application/json")
	w1 := httptest.NewRecorder()
	r.ServeHTTP(w1, req1)
	if w1.Code != http.StatusUnauthorized && w1.Code != http.StatusBadRequest {
		t.Fatalf("expected raw email bypass to be rejected, got %d (%s)", w1.Code, w1.Body.String())
	}

	// 2. Unverified Google email must be rejected
	unverBody, _ := json.Marshal(map[string]string{"id_token": "unverified-idtoken"})
	req2 := httptest.NewRequest(http.MethodPost, "/api/auth/google", bytes.NewReader(unverBody))
	req2.Header.Set("Content-Type", "application/json")
	w2 := httptest.NewRecorder()
	r.ServeHTTP(w2, req2)
	if w2.Code != http.StatusUnauthorized {
		t.Fatalf("expected unverified Google email to fail 401, got %d (%s)", w2.Code, w2.Body.String())
	}

	// 3. Valid Google ID token for Counselor initiates MFA setup
	validBody, _ := json.Marshal(map[string]string{"id_token": "valid-counselor-idtoken"})
	req3 := httptest.NewRequest(http.MethodPost, "/api/auth/google", bytes.NewReader(validBody))
	req3.Header.Set("Content-Type", "application/json")
	w3 := httptest.NewRecorder()
	r.ServeHTTP(w3, req3)
	if w3.Code != http.StatusOK {
		t.Fatalf("expected valid Google login 200, got %d (%s)", w3.Code, w3.Body.String())
	}

	var mfaInit struct {
		Status    string `json:"status"`
		MFATicket string `json:"mfa_ticket"`
		Secret    string `json:"secret"`
	}
	_ = json.Unmarshal(w3.Body.Bytes(), &mfaInit)
	if mfaInit.Status != "MFA_SETUP_REQUIRED" || mfaInit.MFATicket == "" || mfaInit.Secret == "" {
		t.Fatalf("expected MFA_SETUP_REQUIRED with ticket & secret, got %+v", mfaInit)
	}

	// 4. Verify TOTP completes enrollment and issues JWT
	code, err := totp.GenerateCode(mfaInit.Secret, time.Now())
	if err != nil {
		t.Fatalf("totp generate failed: %v", err)
	}
	verBody, _ := json.Marshal(map[string]string{"mfa_ticket": mfaInit.MFATicket, "totp_code": code})
	req4 := httptest.NewRequest(http.MethodPost, "/api/auth/mfa/verify", bytes.NewReader(verBody))
	req4.Header.Set("Content-Type", "application/json")
	w4 := httptest.NewRecorder()
	r.ServeHTTP(w4, req4)
	if w4.Code != http.StatusOK {
		t.Fatalf("expected MFA verify 200, got %d (%s)", w4.Code, w4.Body.String())
	}

	var verifiedUser model.User
	db.Where("email = ?", "counselor.santos@sentinel.edu").First(&verifiedUser)
	if !verifiedUser.TOTPEnabled || verifiedUser.GoogleID != "google-sub-910" {
		t.Fatalf("expected TOTPEnabled=true and GoogleID linked, got %+v", verifiedUser)
	}
}

func TestDemoModeSwitcherAndProfileIsolation(t *testing.T) {
	r, db := setupHandlerTestRouter(t, nil)
	adminTok, _ := makeJWT(t, db, "admin@sentinel.edu")
	teacherTok, _ := makeJWT(t, db, "adviser.cruz@sentinel.edu")

	// With DEMO_MODE unset, demo-switch must return 403 even for Admin
	os.Unsetenv("DEMO_MODE")
	swBody, _ := json.Marshal(map[string]string{"email": "counselor.santos@sentinel.edu"})
	req1 := httptest.NewRequest(http.MethodPost, "/api/auth/demo-switch", bytes.NewReader(swBody))
	req1.Header.Set("Authorization", "Bearer "+adminTok)
	req1.Header.Set("Content-Type", "application/json")
	w1 := httptest.NewRecorder()
	r.ServeHTTP(w1, req1)
	if w1.Code != http.StatusForbidden {
		t.Fatalf("CRIT-02: expected 403 when DEMO_MODE disabled, got %d", w1.Code)
	}

	// With DEMO_MODE=true, non-Admin teacher must still get 403
	t.Setenv("DEMO_MODE", "true")
	req2 := httptest.NewRequest(http.MethodPost, "/api/auth/demo-switch", bytes.NewReader(swBody))
	req2.Header.Set("Authorization", "Bearer "+teacherTok)
	req2.Header.Set("Content-Type", "application/json")
	w2 := httptest.NewRecorder()
	r.ServeHTTP(w2, req2)
	if w2.Code != http.StatusForbidden {
		t.Fatalf("expected non-admin demo switch to return 403, got %d", w2.Code)
	}

	// With DEMO_MODE=true, Admin may switch to seeded @sentinel.edu user
	req3 := httptest.NewRequest(http.MethodPost, "/api/auth/demo-switch", bytes.NewReader(swBody))
	req3.Header.Set("Authorization", "Bearer "+adminTok)
	req3.Header.Set("Content-Type", "application/json")
	w3 := httptest.NewRecorder()
	r.ServeHTTP(w3, req3)
	if w3.Code != http.StatusOK {
		t.Fatalf("expected admin demo switch 200 when DEMO_MODE=true, got %d (%s)", w3.Code, w3.Body.String())
	}

	// Non-@sentinel.edu email must remain forbidden in demo switch
	realEmailBody, _ := json.Marshal(map[string]string{"email": "gersanibalerwin@gmail.com"})
	req4 := httptest.NewRequest(http.MethodPost, "/api/auth/demo-switch", bytes.NewReader(realEmailBody))
	req4.Header.Set("Authorization", "Bearer "+adminTok)
	req4.Header.Set("Content-Type", "application/json")
	w4 := httptest.NewRecorder()
	r.ServeHTTP(w4, req4)
	if w4.Code != http.StatusForbidden && w4.Code != http.StatusBadRequest {
		t.Fatalf("expected non-demo domain switch blocked, got %d", w4.Code)
	}
}

func TestStudentConsentAndAssentEnforcement(t *testing.T) {
	r, db := setupHandlerTestRouter(t, nil)
	carloTok, carlo := makeJWT(t, db, "student.carlo@sentinel.edu") // GIVEN consent, assent=false
	adminTok, _ := makeJWT(t, db, "admin@sentinel.edu")

	// Carlo has consent GIVEN but assent=false -> Kudos post blocked until assent
	kudosBody, _ := json.Marshal(map[string]string{
		"recipient_name": "Teacher Elena",
		"message":        "Thank you for guiding our class!",
		"category":       "GRATITUDE",
	})
	req1 := httptest.NewRequest(http.MethodPost, "/api/kudos", bytes.NewReader(kudosBody))
	req1.Header.Set("Authorization", "Bearer "+carloTok)
	req1.Header.Set("Content-Type", "application/json")
	w1 := httptest.NewRecorder()
	r.ServeHTTP(w1, req1)
	if w1.Code != http.StatusForbidden {
		t.Fatalf("expected 403 before student records assent, got %d (%s)", w1.Code, w1.Body.String())
	}

	// Record student assent -> should succeed and unlock Kudos
	reqAssent := httptest.NewRequest(http.MethodPost, "/api/student/assent", nil)
	reqAssent.Header.Set("Authorization", "Bearer "+carloTok)
	wAssent := httptest.NewRecorder()
	r.ServeHTTP(wAssent, reqAssent)
	if wAssent.Code != http.StatusOK {
		t.Fatalf("expected 200 on student assent, got %d (%s)", wAssent.Code, wAssent.Body.String())
	}

	req2 := httptest.NewRequest(http.MethodPost, "/api/kudos", bytes.NewReader(kudosBody))
	req2.Header.Set("Authorization", "Bearer "+carloTok)
	req2.Header.Set("Content-Type", "application/json")
	w2 := httptest.NewRecorder()
	r.ServeHTTP(w2, req2)
	if w2.Code != http.StatusCreated {
		t.Fatalf("expected 201 on kudos after assent, got %d (%s)", w2.Code, w2.Body.String())
	}

	// Admin withdraws consent -> AuthMiddleware immediately blocks student access
	withdrawBody, _ := json.Marshal(map[string]string{
		"status":       "WITHDRAWN",
		"given_by":     "Parent Request",
		"relationship": "Mother",
	})
	reqWithdraw := httptest.NewRequest(http.MethodPut, "/api/admin/consents/"+uintToStr(carlo.ID), bytes.NewReader(withdrawBody))
	reqWithdraw.Header.Set("Authorization", "Bearer "+adminTok)
	reqWithdraw.Header.Set("Content-Type", "application/json")
	wW := httptest.NewRecorder()
	r.ServeHTTP(wW, reqWithdraw)
	if wW.Code != http.StatusOK {
		t.Fatalf("expected 200 updating consent, got %d", wW.Code)
	}

	reqBlocked := httptest.NewRequest(http.MethodGet, "/api/kudos", nil)
	reqBlocked.Header.Set("Authorization", "Bearer "+carloTok)
	wB := httptest.NewRecorder()
	r.ServeHTTP(wB, reqBlocked)
	if wB.Code != http.StatusForbidden {
		t.Fatalf("expected withdrawn consent to block student 403, got %d", wB.Code)
	}
}

func TestRefreshSessionIssuesFreshHydratedJWT(t *testing.T) {
	r, db := setupHandlerTestRouter(t, nil)

	// 1. Unauthenticated refresh must return 401
	reqUnauth := httptest.NewRequest(http.MethodPost, "/api/auth/refresh", nil)
	wUnauth := httptest.NewRecorder()
	r.ServeHTTP(wUnauth, reqUnauth)
	if wUnauth.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 without token, got %d", wUnauth.Code)
	}

	// 2. Authenticated refresh returns fresh token + RBAC-hydrated user
	adminTok, _ := makeJWT(t, db, "admin@sentinel.edu")
	reqOk := httptest.NewRequest(http.MethodPost, "/api/auth/refresh", nil)
	reqOk.Header.Set("Authorization", "Bearer "+adminTok)
	wOk := httptest.NewRecorder()
	r.ServeHTTP(wOk, reqOk)
	if wOk.Code != http.StatusOK {
		t.Fatalf("expected 200 refreshing session, got %d (%s)", wOk.Code, wOk.Body.String())
	}
	var resp struct {
		Token string     `json:"token"`
		User  model.User `json:"user"`
	}
	if err := json.Unmarshal(wOk.Body.Bytes(), &resp); err != nil || resp.Token == "" {
		t.Fatalf("expected non-empty token from refresh, got %+v err=%v", resp, err)
	}
	if resp.User.HierarchyRank != 4 || !resp.User.EffectivePermissions["rbac_manage"] {
		t.Fatalf("expected hydrated RBAC fields on refreshed user, got %+v", resp.User)
	}
}
