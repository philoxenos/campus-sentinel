package middleware

import (
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"log"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"

	"campus-sentinel/backend/internal/database"
	"campus-sentinel/backend/internal/model"
	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
)

var (
	jwtSecretOnce sync.Once
	jwtSecretKey  []byte
)

// GetJWTSecret returns the runtime JWT signing key from JWT_SECRET env var,
// generating a cryptographically random ephemeral key in release mode if unset
// instead of falling back to a hard-coded predictable secret.
func GetJWTSecret() []byte {
	jwtSecretOnce.Do(func() {
		envSecret := strings.TrimSpace(os.Getenv("JWT_SECRET"))
		if envSecret != "" {
			jwtSecretKey = []byte(envSecret)
			return
		}
		if os.Getenv("GIN_MODE") == "release" {
			buf := make([]byte, 32)
			if _, err := rand.Read(buf); err != nil {
				log.Fatalf("[Security Fatal] JWT_SECRET not set and random entropy failed: %v", err)
			}
			log.Println("[Security Warning] JWT_SECRET is unset in release mode; generated ephemeral 256-bit key.")
			jwtSecretKey = []byte(hex.EncodeToString(buf))
			return
		}
		// Deterministic key only for local test runs when GIN_MODE != release
		jwtSecretKey = []byte("campus-sentinel-dev-ephemeral-local-key")
	})
	return jwtSecretKey
}

type JWTClaims struct {
	UserID    uint       `json:"user_id"`
	Email     string     `json:"email"`
	Role      model.Role `json:"role"`
	FirstName string     `json:"first_name"`
	LastName  string     `json:"last_name"`
	jwt.RegisteredClaims
}

// GenerateJWT creates a signed 24-hour HS256 JWT for an authenticated user.
func GenerateJWT(user model.User) (string, error) {
	claims := JWTClaims{
		UserID:    user.ID,
		Email:     user.Email,
		Role:      user.Role,
		FirstName: user.FirstName,
		LastName:  user.LastName,
		RegisteredClaims: jwt.RegisteredClaims{
			ExpiresAt: jwt.NewNumericDate(time.Now().Add(24 * time.Hour)),
			IssuedAt:  jwt.NewNumericDate(time.Now()),
			Issuer:    "campus-sentinel",
		},
	}

	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return token.SignedString(GetJWTSecret())
}

// AuthMiddleware validates the Bearer JWT and enforces live DB IsActive, consent, and RBAC hydration.
func AuthMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		authHeader := c.GetHeader("Authorization")
		if authHeader == "" {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "Authorization token required"})
			c.Abort()
			return
		}

		parts := strings.Split(authHeader, " ")
		if len(parts) != 2 || parts[0] != "Bearer" {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "Invalid authorization header format"})
			c.Abort()
			return
		}

		claims := &JWTClaims{}
		token, err := jwt.ParseWithClaims(parts[1], claims, func(token *jwt.Token) (interface{}, error) {
			if _, ok := token.Method.(*jwt.SigningMethodHMAC); !ok {
				return nil, fmt.Errorf("unexpected signing method: %v", token.Header["alg"])
			}
			return GetJWTSecret(), nil
		})
		if err != nil || !token.Valid {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "Invalid or expired authorization token"})
			c.Abort()
			return
		}

		var user model.User
		if err := database.DB.Preload("ConsentRecord").First(&user, claims.UserID).Error; err != nil || !user.IsActive {
			c.JSON(http.StatusForbidden, gin.H{"error": "This user account has been deactivated. Access revoked."})
			c.Abort()
			return
		}

		// Enforce student parental consent on active sessions
		if user.Role == model.RoleStudent && user.ConsentRecord != nil && user.ConsentRecord.Status == "WITHDRAWN" {
			c.JSON(http.StatusForbidden, gin.H{"error": "Student parental consent has been withdrawn. Access suspended."})
			c.Abort()
			return
		}

		// Hydrate live DB RBAC hierarchy rank and effective 26-key capabilities on every request
		model.HydrateUserRBAC(&user, database.GetBootstrapSuperAdminEmail())

		c.Set("userID", user.ID)
		c.Set("userEmail", user.Email)
		c.Set("userRole", user.Role)
		c.Set("userName", fmt.Sprintf("%s %s", user.FirstName, user.LastName))
		c.Set("currentUser", user)

		c.Next()
	}
}

// RequireRole strictly enforces specific canonical roles (e.g., student-only consent/assent routes).
func RequireRole(allowedRoles ...model.Role) gin.HandlerFunc {
	return func(c *gin.Context) {
		roleVal, exists := c.Get("userRole")
		if !exists {
			c.JSON(http.StatusForbidden, gin.H{"error": "Access denied: No role assigned"})
			c.Abort()
			return
		}

		currentRole := roleVal.(model.Role)
		for _, role := range allowedRoles {
			if currentRole == role {
				c.Next()
				return
			}
		}

		c.JSON(http.StatusForbidden, gin.H{
			"error": fmt.Sprintf("Access forbidden for role '%s'", currentRole),
		})
		c.Abort()
	}
}

// RequirePermission enforces that the authenticated user's effective RBAC map holds the given key.
func RequirePermission(key string) gin.HandlerFunc {
	return func(c *gin.Context) {
		uVal, exists := c.Get("currentUser")
		if !exists {
			c.JSON(http.StatusForbidden, gin.H{"error": "Access denied: no authenticated user context"})
			c.Abort()
			return
		}
		user := uVal.(model.User)
		if user.EffectivePermissions != nil && user.EffectivePermissions[key] {
			c.Next()
			return
		}
		log.Printf("[RBAC] Denied %s (%s) on %s: insufficient permission (requires %s)", user.Email, user.Role, c.Request.URL.Path, key)
		c.JSON(http.StatusForbidden, gin.H{
			"error": fmt.Sprintf("Insufficient permission: requires '%s'", key),
		})
		c.Abort()
	}
}

// RequireAnyPermission enforces that the authenticated user holds at least one of the listed keys.
func RequireAnyPermission(keys ...string) gin.HandlerFunc {
	return func(c *gin.Context) {
		uVal, exists := c.Get("currentUser")
		if !exists {
			c.JSON(http.StatusForbidden, gin.H{"error": "Access denied: no authenticated user context"})
			c.Abort()
			return
		}
		user := uVal.(model.User)
		for _, key := range keys {
			if user.EffectivePermissions != nil && user.EffectivePermissions[key] {
				c.Next()
				return
			}
		}
		log.Printf("[RBAC] Denied %s (%s) on %s: insufficient permission (requires one of %v)", user.Email, user.Role, c.Request.URL.Path, keys)
		c.JSON(http.StatusForbidden, gin.H{
			"error": fmt.Sprintf("Insufficient permission: requires one of [%s]", strings.Join(keys, ", ")),
		})
		c.Abort()
	}
}

// RequireStudentConsentAndAssent ensures STUDENT callers have GIVEN parental consent and recorded assent.
func RequireStudentConsentAndAssent() gin.HandlerFunc {
	return func(c *gin.Context) {
		uVal, exists := c.Get("currentUser")
		if !exists {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
			c.Abort()
			return
		}
		user := uVal.(model.User)
		if user.Role != model.RoleStudent {
			c.Next()
			return
		}
		var consent model.ConsentRecord
		if err := database.DB.Where("student_id = ?", user.ID).First(&consent).Error; err != nil {
			c.JSON(http.StatusForbidden, gin.H{"error": "Parental consent record is required before accessing student modules"})
			c.Abort()
			return
		}
		if consent.Status != "GIVEN" || !consent.StudentAssent {
			c.JSON(http.StatusForbidden, gin.H{"error": "Active parental consent and student assent are required under RA 10173"})
			c.Abort()
			return
		}
		c.Next()
	}
}

// LogSecurityAudit logs technical authentication, RBAC, provisioning, CSV, settings, and disposal events.
func LogSecurityAudit(c *gin.Context, actionType, targetResource string, targetID *uint, metadata string) {
	if database.DB == nil {
		return
	}
	var actorID *uint
	actorEmail := "anonymous"
	actorRole := "PUBLIC"

	if c != nil {
		if idVal, exists := c.Get("userID"); exists {
			id := idVal.(uint)
			actorID = &id
		}
		if emailVal, exists := c.Get("userEmail"); exists {
			actorEmail = emailVal.(string)
		}
		if roleVal, exists := c.Get("userRole"); exists {
			actorRole = string(roleVal.(model.Role))
		}
	}

	ip := "127.0.0.1"
	ua := ""
	if c != nil {
		ip = c.ClientIP()
		ua = c.Request.UserAgent()
	}

	audit := model.SecurityAuditLog{
		ActorID:        actorID,
		ActorEmail:     actorEmail,
		ActorRole:      actorRole,
		ActionType:     actionType,
		TargetResource: targetResource,
		TargetID:       targetID,
		IPAddress:      ip,
		UserAgent:      ua,
		Metadata:       metadata,
		CreatedAt:      time.Now(),
	}
	database.DB.Create(&audit)
}

// LogClinicalAudit logs Guidance Counselor clinical actions & handoffs under PMP 6.10.
func LogClinicalAudit(c *gin.Context, actionType string, studentID *uint, targetResource string, targetID *uint, metadata string) {
	if database.DB == nil {
		return
	}
	var actorID *uint
	actorEmail := "system"
	actorName := "System"

	if c != nil {
		if idVal, exists := c.Get("userID"); exists {
			id := idVal.(uint)
			actorID = &id
		}
		if emailVal, exists := c.Get("userEmail"); exists {
			actorEmail = emailVal.(string)
		}
		if nameVal, exists := c.Get("userName"); exists {
			actorName = nameVal.(string)
		}
	}

	academicYear := database.GetSetting(database.DB, "academic_year", "2026-2027")

	audit := model.ClinicalAuditLog{
		ActorID:        actorID,
		ActorEmail:     actorEmail,
		ActorName:      actorName,
		AcademicYear:   academicYear,
		ActionType:     actionType,
		StudentID:      studentID,
		TargetResource: targetResource,
		TargetID:       targetID,
		Metadata:       metadata,
		CreatedAt:      time.Now(),
	}
	database.DB.Create(&audit)
}
