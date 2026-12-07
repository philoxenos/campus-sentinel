package handler

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"strings"
	"time"

	"campus-sentinel/backend/internal/database"
	"campus-sentinel/backend/internal/middleware"
	"campus-sentinel/backend/internal/model"
	"campus-sentinel/backend/internal/service"
	"github.com/gin-gonic/gin"
)

func GetAuthConfig(c *gin.Context) {
	c.JSON(http.StatusOK, gin.H{
		"google_client_id": strings.TrimSpace(os.Getenv("GOOGLE_CLIENT_ID")),
		"demo_mode":        isDemoModeEnabled(),
	})
}

func GetPublicSettings(c *gin.Context) {
	c.JSON(http.StatusOK, gin.H{"settings": buildPublicSettingsMap()})
}

func GoogleAuth(c *gin.Context) {
	var req struct {
		IDToken     string `json:"id_token"`
		AccessToken string `json:"access_token"`
		Email       string `json:"email"` // Only honored in DEMO_MODE=true for synthetic demo sign-in
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid login payload"})
		return
	}

	var verifiedEmail, googleSub, avatarURL string
	hasToken := strings.TrimSpace(req.IDToken) != "" || strings.TrimSpace(req.AccessToken) != ""

	if hasToken {
		ident, err := googleVerifier.Verify(c.Request.Context(), req.IDToken, req.AccessToken, strings.TrimSpace(os.Getenv("GOOGLE_CLIENT_ID")))
		if err != nil {
			middleware.LogSecurityAudit(c, "LOGIN_FAILED", "Auth", nil, fmt.Sprintf(`{"reason":"%s"}`, err.Error()))
			c.JSON(http.StatusUnauthorized, gin.H{"error": err.Error()})
			return
		}
		verifiedEmail = ident.Email
		googleSub = ident.GoogleID
		avatarURL = ident.AvatarURL
	} else {
		if !isDemoModeEnabled() || strings.TrimSpace(req.Email) == "" {
			middleware.LogSecurityAudit(c, "LOGIN_FAILED", "Auth", nil, `{"reason":"missing_google_token"}`)
			c.JSON(http.StatusUnauthorized, gin.H{"error": "Verified Google Sign-In token is required"})
			return
		}
		verifiedEmail = strings.ToLower(strings.TrimSpace(req.Email))
	}

	var user model.User
	if err := database.DB.
		Preload("StudentProfile.Class").
		Preload("ConsentRecord").
		Where("LOWER(email) = ?", verifiedEmail).
		First(&user).Error; err != nil {
		middleware.LogSecurityAudit(c, "LOGIN_REJECTED", "Auth", nil, fmt.Sprintf(`{"email":"%s","reason":"unregistered"}`, verifiedEmail))
		c.JSON(http.StatusForbidden, gin.H{"error": "Your Google account is not registered in the Campus Sentinel directory. Please contact your System Administrator."})
		return
	}

	if !user.IsActive {
		if user.Role == model.RoleStudent && user.ConsentRecord != nil && user.ConsentRecord.Status == "PENDING" {
			c.JSON(http.StatusForbidden, gin.H{"error": "Your student account is awaiting parental/guardian consent verification under RA 10173."})
			return
		}
		c.JSON(http.StatusForbidden, gin.H{"error": "This account is inactive or deactivated."})
		return
	}

	if user.Role == model.RoleStudent && user.ConsentRecord != nil && user.ConsentRecord.Status == "WITHDRAWN" {
		c.JSON(http.StatusForbidden, gin.H{"error": "Student parental consent has been withdrawn."})
		return
	}

	// Preserve user-customized names & avatars; only backfill GoogleID and blank avatar
	dirty := false
	if googleSub != "" && user.GoogleID == "" {
		user.GoogleID = googleSub
		dirty = true
	}
	if avatarURL != "" && user.AvatarURL == "" {
		user.AvatarURL = avatarURL
		dirty = true
	}
	if dirty {
		database.DB.Save(&user)
	}

	requiresMFA := user.TOTPEnabled || user.Role == model.RoleAdmin || user.Role == model.RoleCounselor || user.Role == model.RolePrincipal
	if requiresMFA {
		if !user.TOTPEnabled || user.TOTPSecret == "" {
			secret, otpauthURL, err := service.GenerateTOTPSecret(user.Email)
			if err != nil {
				c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed initializing MFA enrollment"})
				return
			}
			qrDataURL, err := service.GenerateQRCodeDataURL(otpauthURL)
			if err != nil {
				c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed generating MFA QR code"})
				return
			}
			ticket := generateCode("MFA")
			if err := database.SetMFATicket(ticket, database.MFATicketData{
				UserID:        user.ID,
				Email:         user.Email,
				Role:          user.Role,
				PendingSecret: secret,
				IsNewSetup:    true,
			}, 10*time.Minute); err != nil {
				c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed issuing MFA session ticket"})
				return
			}
			c.JSON(http.StatusOK, gin.H{
				"status":     "MFA_SETUP_REQUIRED",
				"mfa_ticket": ticket,
				"secret":     secret,
				"qr_code":    qrDataURL,
				"email":      user.Email,
			})
			return
		}

		ticket := generateCode("MFA")
		if err := database.SetMFATicket(ticket, database.MFATicketData{
			UserID:     user.ID,
			Email:      user.Email,
			Role:       user.Role,
			IsNewSetup: false,
		}, 10*time.Minute); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed issuing MFA challenge"})
			return
		}
		c.JSON(http.StatusOK, gin.H{
			"status":     "MFA_REQUIRED",
			"mfa_ticket": ticket,
			"email":      user.Email,
		})
		return
	}

	jwtToken, err := middleware.GenerateJWT(user)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed issuing access token"})
		return
	}
	model.HydrateUserRBAC(&user, database.GetBootstrapSuperAdminEmail())
	middleware.LogSecurityAudit(c, "LOGIN_SUCCESS", "User", &user.ID, fmt.Sprintf(`{"email":"%s","role":"%s"}`, user.Email, user.Role))

	c.JSON(http.StatusOK, gin.H{
		"status": "OK",
		"token":  jwtToken,
		"user":   user,
	})
}

func VerifyMFA(c *gin.Context) {
	var req struct {
		MFATicket string `json:"mfa_ticket" binding:"required"`
		TOTPCode  string `json:"totp_code" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "MFA ticket and 6-digit TOTP code are required"})
		return
	}

	ticketData, err := database.GetMFATicket(req.MFATicket)
	if err != nil || ticketData == nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Invalid or expired MFA session"})
		return
	}

	var user model.User
	if err := database.DB.Preload("StudentProfile.Class").Preload("ConsentRecord").First(&user, ticketData.UserID).Error; err != nil || !user.IsActive {
		c.JSON(http.StatusForbidden, gin.H{"error": "Account unavailable"})
		return
	}

	secretToVerify := user.TOTPSecret
	if ticketData.IsNewSetup {
		secretToVerify = ticketData.PendingSecret
	}

	if !service.ValidateTOTP(req.TOTPCode, secretToVerify) {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Invalid 6-digit authenticator code"})
		return
	}

	if ticketData.IsNewSetup {
		user.TOTPSecret = ticketData.PendingSecret
		user.TOTPEnabled = true
		database.DB.Save(&user)
	}
	database.DeleteMFATicket(req.MFATicket)

	jwtToken, err := middleware.GenerateJWT(user)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed issuing JWT token"})
		return
	}

	model.HydrateUserRBAC(&user, database.GetBootstrapSuperAdminEmail())
	middleware.LogSecurityAudit(c, "LOGIN_MFA_SUCCESS", "User", &user.ID, fmt.Sprintf(`{"email":"%s"}`, user.Email))
	c.JSON(http.StatusOK, gin.H{
		"status": "OK",
		"token":  jwtToken,
		"user":   user,
	})
}

func DemoSwitchUser(c *gin.Context) {
	if !isDemoModeEnabled() {
		c.JSON(http.StatusForbidden, gin.H{"error": "Demo persona switcher is disabled in production mode"})
		return
	}

	actor, _ := getCurrentUser(c)
	superEmail := database.GetBootstrapSuperAdminEmail()

	var req struct {
		Email string `json:"email" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Target email required"})
		return
	}
	targetEmail := strings.ToLower(strings.TrimSpace(req.Email))
	if !strings.HasSuffix(targetEmail, "@sentinel.edu") {
		c.JSON(http.StatusForbidden, gin.H{"error": "Demo switcher may only impersonate synthetic @sentinel.edu accounts"})
		return
	}

	var target model.User
	if err := database.DB.Preload("StudentProfile.Class").Preload("ConsentRecord").Where("LOWER(email) = ?", targetEmail).First(&target).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Synthetic demo user not found"})
		return
	}
	if !target.IsActive {
		c.JSON(http.StatusForbidden, gin.H{"error": "Target demo user is inactive"})
		return
	}
	if target.ID == actor.ID {
		c.JSON(http.StatusForbidden, gin.H{"error": "Cannot impersonate your own active account"})
		return
	}
	if model.HierarchyRank(actor, superEmail) <= model.HierarchyRank(target, superEmail) {
		c.JSON(http.StatusForbidden, gin.H{"error": "You can only demo-switch to accounts strictly below your own hierarchy rank."})
		return
	}

	tok, err := middleware.GenerateJWT(target)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed generating token"})
		return
	}
	model.HydrateUserRBAC(&target, superEmail)
	middleware.LogSecurityAudit(c, "DEMO_IMPERSONATE", "User", &target.ID, fmt.Sprintf(`{"target_email":"%s","role":"%s"}`, target.Email, target.Role))

	c.JSON(http.StatusOK, gin.H{
		"token": tok,
		"user":  target,
	})
}

func GetMe(c *gin.Context) {
	u, _ := getCurrentUser(c)
	var full model.User
	database.DB.Preload("StudentProfile.Class").Preload("ConsentRecord").First(&full, u.ID)
	model.HydrateUserRBAC(&full, database.GetBootstrapSuperAdminEmail())
	c.JSON(http.StatusOK, gin.H{"user": full})
}

func RefreshSession(c *gin.Context) {
	u, _ := getCurrentUser(c)
	var full model.User
	if err := database.DB.Preload("StudentProfile.Class").Preload("ConsentRecord").First(&full, u.ID).Error; err != nil || !full.IsActive {
		c.JSON(http.StatusForbidden, gin.H{"error": "Account unavailable"})
		return
	}
	model.HydrateUserRBAC(&full, database.GetBootstrapSuperAdminEmail())
	tok, err := middleware.GenerateJWT(full)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed extending session"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"token": tok, "user": full})
}

func UpdateProfile(c *gin.Context) {
	u, _ := getCurrentUser(c)
	var req struct {
		FirstName   string `json:"first_name"`
		LastName    string `json:"last_name"`
		AvatarURL   string `json:"avatar_url"`
		PhoneNumber string `json:"phone_number"`
		Bio         string `json:"bio"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid profile update payload"})
		return
	}

	var dbUser model.User
	if err := database.DB.Preload("StudentProfile.Class").Preload("ConsentRecord").First(&dbUser, u.ID).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "User not found"})
		return
	}

	if fn := strings.TrimSpace(req.FirstName); fn != "" {
		dbUser.FirstName = fn
	}
	if ln := strings.TrimSpace(req.LastName); ln != "" {
		dbUser.LastName = ln
	}
	if req.AvatarURL != "" {
		dbUser.AvatarURL = strings.TrimSpace(req.AvatarURL)
	}
	dbUser.PhoneNumber = strings.TrimSpace(req.PhoneNumber)
	dbUser.Bio = strings.TrimSpace(req.Bio)
	dbUser.ProfileCompleted = true

	if err := database.DB.Save(&dbUser).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed saving profile"})
		return
	}
	model.HydrateUserRBAC(&dbUser, database.GetBootstrapSuperAdminEmail())
	middleware.LogSecurityAudit(c, "PROFILE_UPDATED", "User", &dbUser.ID, `{"profile_completed":true}`)
	c.JSON(http.StatusOK, gin.H{"user": dbUser})
}

func AcceptDisclosure(c *gin.Context) {
	u, _ := getCurrentUser(c)
	var req struct {
		Key string `json:"key" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Disclosure key required"})
		return
	}

	var dbUser model.User
	database.DB.First(&dbUser, u.ID)

	accepted := map[string]string{}
	if strings.TrimSpace(dbUser.DisclosuresAcceptedJSON) != "" {
		_ = json.Unmarshal([]byte(dbUser.DisclosuresAcceptedJSON), &accepted)
	}
	accepted[req.Key] = time.Now().Format(time.RFC3339)
	raw, _ := json.Marshal(accepted)
	dbUser.DisclosuresAcceptedJSON = string(raw)
	database.DB.Save(&dbUser)

	c.JSON(http.StatusOK, gin.H{"disclosures_accepted_json": dbUser.DisclosuresAcceptedJSON})
}

func GetStudentConsentStatus(c *gin.Context) {
	u, _ := getCurrentUser(c)
	var consent model.ConsentRecord
	if err := database.DB.Where("student_id = ?", u.ID).First(&consent).Error; err != nil {
		c.JSON(http.StatusOK, gin.H{"consent_record": model.ConsentRecord{StudentID: u.ID, Status: "PENDING", StudentAssent: false}})
		return
	}
	c.JSON(http.StatusOK, gin.H{"consent_record": consent})
}

func RecordStudentAssent(c *gin.Context) {
	u, _ := getCurrentUser(c)
	var consent model.ConsentRecord
	if err := database.DB.Where("student_id = ?", u.ID).First(&consent).Error; err != nil {
		c.JSON(http.StatusForbidden, gin.H{"error": "Parental consent must be recorded before student assent"})
		return
	}
	if consent.Status != "GIVEN" {
		c.JSON(http.StatusForbidden, gin.H{"error": "Parental consent must be active (GIVEN) before student assent can be recorded"})
		return
	}

	now := time.Now()
	consent.StudentAssent = true
	consent.AssentDate = &now
	database.DB.Save(&consent)

	middleware.LogSecurityAudit(c, "STUDENT_ASSENT_RECORDED", "ConsentRecord", &consent.ID, fmt.Sprintf(`{"student_id":%d}`, u.ID))
	c.JSON(http.StatusOK, gin.H{"consent_record": consent})
}
