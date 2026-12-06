package handler

import (
	"encoding/json"
	"fmt"
	"net/http"
	"sort"
	"strconv"
	"strings"

	"campus-sentinel/backend/internal/database"
	"campus-sentinel/backend/internal/middleware"
	"campus-sentinel/backend/internal/model"
	"github.com/gin-gonic/gin"
)

type rbacMatrixUser struct {
	model.User
	CanEditPermissions bool   `json:"can_edit_permissions"`
	CanResetToDefault  bool   `json:"can_reset_to_default"`
	LockReason         string `json:"lock_reason"`
}

func computeMatrixLock(actor, target model.User, superAdminEmail string) (canEdit bool, canReset bool, lockReason string) {
	if actor.ID != 0 && target.ID == actor.ID {
		return false, false, "SELF"
	}
	if model.HierarchyRank(actor, superAdminEmail) <= model.HierarchyRank(target, superAdminEmail) {
		return false, false, "EQUAL_OR_HIGHER_RANK"
	}
	if target.Role == model.RoleAdmin || model.IsSuperAdminUser(target, superAdminEmail) {
		return false, false, "FULL_ACCESS_ROLE"
	}
	return true, model.CanActorResetUserDefaults(actor, target, superAdminEmail), ""
}

// GetRBACMatrix returns the canonical 26-key permission catalog, role defaults, and hierarchy-annotated user matrix.
func GetRBACMatrix(c *gin.Context) {
	actor, _ := getCurrentUser(c)
	superEmail := database.GetBootstrapSuperAdminEmail()
	model.HydrateUserRBAC(&actor, superEmail)

	var users []model.User
	if err := database.DB.Preload("StudentProfile.Class").Find(&users).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed loading RBAC permission matrix"})
		return
	}
	model.HydrateUsersRBAC(users, superEmail)

	sort.SliceStable(users, func(i, j int) bool {
		if users[i].HierarchyRank != users[j].HierarchyRank {
			return users[i].HierarchyRank > users[j].HierarchyRank
		}
		li := strings.ToLower(users[i].LastName)
		lj := strings.ToLower(users[j].LastName)
		if li != lj {
			return li < lj
		}
		fi := strings.ToLower(users[i].FirstName)
		fj := strings.ToLower(users[j].FirstName)
		if fi != fj {
			return fi < fj
		}
		return users[i].ID < users[j].ID
	})

	matrixUsers := make([]rbacMatrixUser, 0, len(users))
	for _, u := range users {
		canEdit, canReset, reason := computeMatrixLock(actor, u, superEmail)
		matrixUsers = append(matrixUsers, rbacMatrixUser{
			User:               u,
			CanEditPermissions: canEdit,
			CanResetToDefault:  canReset,
			LockReason:         reason,
		})
	}

	roleDefaults := map[model.Role]map[string]bool{
		model.RoleAdmin:     model.DefaultPermissionsForUser(model.User{Role: model.RoleAdmin}),
		model.RolePrincipal: model.DefaultPermissionsForUser(model.User{Role: model.RolePrincipal}),
		model.RoleCounselor: model.DefaultPermissionsForUser(model.User{Role: model.RoleCounselor}),
		model.RoleTeacher:   model.DefaultPermissionsForUser(model.User{Role: model.RoleTeacher}),
		model.RoleStudent:   model.DefaultPermissionsForUser(model.User{Role: model.RoleStudent}),
	}

	c.JSON(http.StatusOK, gin.H{
		"actor_id":           actor.ID,
		"actor_rank":         actor.HierarchyRank,
		"super_admin_email":  superEmail,
		"permission_catalog": model.AllPermissionCatalog,
		"role_defaults":      roleDefaults,
		"users":              matrixUsers,
	})
}

// UpdateUserPermissions validates downward-only permission updates or role-default resets and persists overrides.
func UpdateUserPermissions(c *gin.Context) {
	actor, _ := getCurrentUser(c)
	superEmail := database.GetBootstrapSuperAdminEmail()
	model.HydrateUserRBAC(&actor, superEmail)

	idInt, err := strconv.Atoi(c.Param("id"))
	if err != nil || idInt <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid user ID"})
		return
	}

	var target model.User
	if err := database.DB.Preload("StudentProfile.Class").Preload("ConsentRecord").First(&target, idInt).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "User not found"})
		return
	}

	var req struct {
		Permissions    map[string]bool `json:"permissions"`
		ResetToDefault bool            `json:"reset_to_default"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid permission payload"})
		return
	}

	normalizedJSON, valErr, statusCode := model.ValidatePermissionPatch(actor, target, req.Permissions, req.ResetToDefault, superEmail)
	if valErr != nil {
		c.JSON(statusCode, gin.H{"error": valErr.Error()})
		return
	}

	target.PermissionsJSON = normalizedJSON
	if !req.ResetToDefault && target.Role == model.RoleTeacher {
		if glcVal, ok := req.Permissions["incident_glc"]; ok {
			target.IsGLC = glcVal
		}
		if swcVal, ok := req.Permissions["incident_swc"]; ok {
			target.IsSWCMember = swcVal
		}
		_, custom := model.ResolveUserPermissions(target)
		if len(custom) == 0 {
			target.PermissionsJSON = ""
		} else if raw, marshalErr := json.Marshal(custom); marshalErr == nil {
			target.PermissionsJSON = string(raw)
		}
	}

	if err := database.DB.Save(&target).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed saving updated permissions"})
		return
	}

	model.HydrateUserRBAC(&target, superEmail)
	middleware.LogSecurityAudit(
		c,
		"RBAC_PERMISSIONS_UPDATED",
		"User",
		&target.ID,
		fmt.Sprintf(`{"target_email":"%s","reset_to_default":%t,"permissions_json":%q}`, target.Email, req.ResetToDefault, target.PermissionsJSON),
	)

	c.JSON(http.StatusOK, gin.H{"user": target})
}
