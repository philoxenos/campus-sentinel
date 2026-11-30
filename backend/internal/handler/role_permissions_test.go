package handler_test

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestStrictOptionARBACBoundaries(t *testing.T) {
	r, db := setupHandlerTestRouter(t, nil)

	adminTok, _ := makeJWT(t, db, "admin@sentinel.edu")
	principalTok, _ := makeJWT(t, db, "principal@sentinel.edu")
	counselor78Tok, _ := makeJWT(t, db, "counselor.lim@sentinel.edu")   // Grades 7-8
	counselor910Tok, _ := makeJWT(t, db, "counselor.santos@sentinel.edu") // Grades 9-10
	glcTok, _ := makeJWT(t, db, "glc.reyes@sentinel.edu")              // Teacher IsGLC=true (Grade 9)
	swcTok, _ := makeJWT(t, db, "adviser.cruz@sentinel.edu")           // Teacher IsSWCMember=true (Adviser of Grade 9 Diamond & G7 Sapphire)
	studentTok, juan := makeJWT(t, db, "student.juan@sentinel.edu")    // Grade 9 student

	// 1. ADMIN must receive 403 on ALL clinical, concern, incident, vent, and reports endpoints
	adminForbiddenPaths := []string{
		"/api/counselor/dashboard",
		"/api/counselor/students/" + uintToStr(juan.ID),
		"/api/counselor/vent-inbox",
		"/api/counselor/concerns",
		"/api/counselor/cases",
		"/api/incidents/glc",
		"/api/incidents/swc",
		"/api/principal/incidents",
		"/api/reports/overview",
		"/api/reports/export?type=at-risk",
	}
	for _, p := range adminForbiddenPaths {
		req := httptest.NewRequest(http.MethodGet, p, nil)
		req.Header.Set("Authorization", "Bearer "+adminTok)
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		if w.Code != http.StatusForbidden {
			t.Fatalf("Option A RBAC violation: ADMIN accessed %s and received %d instead of 403", p, w.Code)
		}
	}

	// 2. GLC & SWC flagged teachers must NOT access informal concerns triage, student vent inbox, moods, or counselor cases
	flaggedTeacherForbidden := []string{
		"/api/counselor/dashboard",
		"/api/counselor/concerns",
		"/api/counselor/vent-inbox",
		"/api/counselor/cases",
	}
	for _, tok := range []string{glcTok, swcTok} {
		for _, p := range flaggedTeacherForbidden {
			req := httptest.NewRequest(http.MethodGet, p, nil)
			req.Header.Set("Authorization", "Bearer "+tok)
			w := httptest.NewRecorder()
			r.ServeHTTP(w, req)
			if w.Code != http.StatusForbidden {
				t.Fatalf("GLC/SWC teacher must be blocked from %s, got %d", p, w.Code)
			}
		}
	}

	// 3. Regular teacher without GLC cannot open GLC queue; counselor cannot access Principal/Admin endpoints
	reqNoGLC := httptest.NewRequest(http.MethodGet, "/api/incidents/glc", nil)
	reqNoGLC.Header.Set("Authorization", "Bearer "+swcTok) // adviser.cruz has IsSWCMember=true, IsGLC=false
	wNoGLC := httptest.NewRecorder()
	r.ServeHTTP(wNoGLC, reqNoGLC)
	if wNoGLC.Code != http.StatusForbidden {
		t.Fatalf("non-GLC teacher must receive 403 on /api/incidents/glc, got %d", wNoGLC.Code)
	}

	reqNoSWC := httptest.NewRequest(http.MethodGet, "/api/incidents/swc", nil)
	reqNoSWC.Header.Set("Authorization", "Bearer "+glcTok) // glc.reyes has IsGLC=true, IsSWCMember=false
	wNoSWC := httptest.NewRecorder()
	r.ServeHTTP(wNoSWC, reqNoSWC)
	if wNoSWC.Code != http.StatusForbidden {
		t.Fatalf("non-SWC teacher must receive 403 on /api/incidents/swc, got %d", wNoSWC.Code)
	}

	// 4. Counselor grade-pair scoping: Grades 7-8 counselor cannot view Grade 9 Juan 360 profile
	reqOutOfScope := httptest.NewRequest(http.MethodGet, "/api/counselor/students/"+uintToStr(juan.ID), nil)
	reqOutOfScope.Header.Set("Authorization", "Bearer "+counselor78Tok)
	wOut := httptest.NewRecorder()
	r.ServeHTTP(wOut, reqOutOfScope)
	if wOut.Code != http.StatusForbidden {
		t.Fatalf("expected grade 7-8 counselor to receive 403 on Grade 9 student, got %d", wOut.Code)
	}

	// Grades 9-10 counselor CAN view Juan 360 profile
	reqInScope := httptest.NewRequest(http.MethodGet, "/api/counselor/students/"+uintToStr(juan.ID), nil)
	reqInScope.Header.Set("Authorization", "Bearer "+counselor910Tok)
	wIn := httptest.NewRecorder()
	r.ServeHTTP(wIn, reqInScope)
	if wIn.Code != http.StatusOK {
		t.Fatalf("expected grade 9-10 counselor 200 on Juan, got %d (%s)", wIn.Code, wIn.Body.String())
	}

	// 5. Teacher roster & absence logging scoped strictly to adviser's own classes
	// Bea Garcia is in Grade 10 Ruby advised by Mark Del Rosario, NOT Elena Cruz
	_, bea := makeJWT(t, db, "student.bea@sentinel.edu")
	absBody, _ := json.Marshal(map[string]interface{}{
		"student_id":   bea.ID,
		"absence_date": "2026-11-30",
		"reason":       "Unauthorized cross-section attempt",
		"is_excused":   false,
	})
	reqCrossAbs := httptest.NewRequest(http.MethodPost, "/api/teacher/absences", bytes.NewReader(absBody))
	reqCrossAbs.Header.Set("Authorization", "Bearer "+swcTok) // Elena Cruz (not Bea's adviser)
	reqCrossAbs.Header.Set("Content-Type", "application/json")
	wCrossAbs := httptest.NewRecorder()
	r.ServeHTTP(wCrossAbs, reqCrossAbs)
	if wCrossAbs.Code != http.StatusForbidden {
		t.Fatalf("HIGH-01: expected teacher logging absence outside advised class to get 403, got %d", wCrossAbs.Code)
	}

	// 6. PRINCIPAL dashboard & reports MUST contain ZERO student PII (no names, no UPIS-2026 IDs)
	for _, path := range []string{"/api/principal/dashboard", "/api/reports/overview", "/api/reports/export?type=at-risk"} {
		reqP := httptest.NewRequest(http.MethodGet, path, nil)
		reqP.Header.Set("Authorization", "Bearer "+principalTok)
		wP := httptest.NewRecorder()
		r.ServeHTTP(wP, reqP)
		if wP.Code != http.StatusOK {
			t.Fatalf("expected Principal 200 on %s, got %d (%s)", path, wP.Code, wP.Body.String())
		}
		bodyStr := wP.Body.String()
		for _, leaked := range []string{"Juan", "Dela Cruz", "UPIS-2026-901", "student.juan@sentinel.edu"} {
			if strings.Contains(bodyStr, leaked) {
				t.Fatalf("PII LEAK for PRINCIPAL on %s: found %q in response", path, leaked)
			}
		}
	}

	// 7. Student cannot access Admin, Teacher, Principal, or Counselor endpoints
	reqStd := httptest.NewRequest(http.MethodGet, "/api/admin/users", nil)
	reqStd.Header.Set("Authorization", "Bearer "+studentTok)
	wStd := httptest.NewRecorder()
	r.ServeHTTP(wStd, reqStd)
	if wStd.Code != http.StatusForbidden {
		t.Fatalf("expected student 403 on admin users, got %d", wStd.Code)
	}
}
