package service

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"
)

type GoogleIdentity struct {
	GoogleID      string
	Email         string
	EmailVerified bool
	FirstName     string
	LastName      string
	AvatarURL     string
}

type GoogleVerifier struct {
	Client       *http.Client
	TokenInfoURL string
	UserInfoURL  string
}

var DefaultGoogleVerifier = NewGoogleVerifierWithEndpoints(
	&http.Client{Timeout: 8 * time.Second},
	"https://oauth2.googleapis.com/tokeninfo",
	"https://www.googleapis.com/oauth2/v3/userinfo",
)

func NewGoogleVerifierWithEndpoints(client *http.Client, tokenInfoURL, userInfoURL string) *GoogleVerifier {
	if client == nil {
		client = &http.Client{Timeout: 8 * time.Second}
	}
	return &GoogleVerifier{
		Client:       client,
		TokenInfoURL: tokenInfoURL,
		UserInfoURL:  userInfoURL,
	}
}

// Verify verifies either an OIDC id_token or an OAuth2 access_token directly with Google endpoints.
func (v *GoogleVerifier) Verify(ctx context.Context, idToken, accessToken, expectedClientID string) (*GoogleIdentity, error) {
	idToken = strings.TrimSpace(idToken)
	accessToken = strings.TrimSpace(accessToken)

	if idToken == "" && accessToken == "" {
		return nil, errors.New("Google id_token or access_token is required for server-side verification")
	}

	if idToken != "" {
		return v.verifyIDToken(ctx, idToken, expectedClientID)
	}
	return v.verifyAccessToken(ctx, accessToken)
}

func (v *GoogleVerifier) verifyIDToken(ctx context.Context, idToken, expectedClientID string) (*GoogleIdentity, error) {
	endpoint := fmt.Sprintf("%s?id_token=%s", v.TokenInfoURL, url.QueryEscape(idToken))
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, err
	}

	resp, err := v.Client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("failed contacting Google tokeninfo: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("invalid Google ID token (status %d)", resp.StatusCode)
	}

	var payload struct {
		Sub           string      `json:"sub"`
		Email         string      `json:"email"`
		EmailVerified interface{} `json:"email_verified"`
		Aud           string      `json:"aud"`
		GivenName     string      `json:"given_name"`
		FamilyName    string      `json:"family_name"`
		Name          string      `json:"name"`
		Picture       string      `json:"picture"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&payload); err != nil {
		return nil, fmt.Errorf("invalid Google tokeninfo payload: %w", err)
	}

	if expectedClientID != "" && payload.Aud != expectedClientID {
		return nil, errors.New("Google ID token audience mismatch")
	}

	if !isTruthyVerified(payload.EmailVerified) || strings.TrimSpace(payload.Email) == "" {
		return nil, errors.New("Google account email is missing or unverified")
	}

	first := payload.GivenName
	if first == "" {
		first = payload.Name
	}

	return &GoogleIdentity{
		GoogleID:      payload.Sub,
		Email:         strings.ToLower(strings.TrimSpace(payload.Email)),
		EmailVerified: true,
		FirstName:     strings.TrimSpace(first),
		LastName:      strings.TrimSpace(payload.FamilyName),
		AvatarURL:     strings.TrimSpace(payload.Picture),
	}, nil
}

func (v *GoogleVerifier) verifyAccessToken(ctx context.Context, accessToken string) (*GoogleIdentity, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, v.UserInfoURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+accessToken)

	resp, err := v.Client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("failed contacting Google userinfo: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("invalid or expired Google access token (status %d)", resp.StatusCode)
	}

	var payload struct {
		Sub           string      `json:"sub"`
		Email         string      `json:"email"`
		EmailVerified interface{} `json:"email_verified"`
		GivenName     string      `json:"given_name"`
		FamilyName    string      `json:"family_name"`
		Name          string      `json:"name"`
		Picture       string      `json:"picture"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&payload); err != nil {
		return nil, fmt.Errorf("invalid Google userinfo payload: %w", err)
	}

	if !isTruthyVerified(payload.EmailVerified) || strings.TrimSpace(payload.Email) == "" {
		return nil, errors.New("Google account email is missing or unverified")
	}

	first := payload.GivenName
	if first == "" {
		first = payload.Name
	}

	return &GoogleIdentity{
		GoogleID:      payload.Sub,
		Email:         strings.ToLower(strings.TrimSpace(payload.Email)),
		EmailVerified: true,
		FirstName:     strings.TrimSpace(first),
		LastName:      strings.TrimSpace(payload.FamilyName),
		AvatarURL:     strings.TrimSpace(payload.Picture),
	}, nil
}

func isTruthyVerified(v interface{}) bool {
	switch val := v.(type) {
	case bool:
		return val
	case string:
		return strings.EqualFold(val, "true")
	default:
		return false
	}
}
