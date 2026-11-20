package service

import (
	"strings"
	"testing"
	"time"

	"github.com/pquerna/otp/totp"
)

func TestTOTPService(t *testing.T) {
	email := "testuser@sentinel.edu"

	t.Run("GenerateTOTPSecret generates valid secret and otpauth url", func(t *testing.T) {
		secret, otpauthURL, err := GenerateTOTPSecret(email)
		if err != nil {
			t.Fatalf("GenerateTOTPSecret returned unexpected error: %v", err)
		}

		if secret == "" {
			t.Fatal("Expected secret to be non-empty")
		}

		if !strings.HasPrefix(otpauthURL, "otpauth://totp/") {
			t.Fatalf("Expected otpauthURL to start with otpauth://totp/, got: %s", otpauthURL)
		}

		if !strings.Contains(otpauthURL, "Campus%20Sentinel") && !strings.Contains(otpauthURL, "Campus+Sentinel") && !strings.Contains(otpauthURL, "Campus Sentinel") {
			t.Fatalf("Expected otpauthURL to contain issuer 'Campus Sentinel', got: %s", otpauthURL)
		}

		if !strings.Contains(otpauthURL, email) {
			t.Fatalf("Expected otpauthURL to contain email %s, got: %s", email, otpauthURL)
		}
	})

	t.Run("ValidateTOTP succeeds with valid rolling code", func(t *testing.T) {
		secret, _, err := GenerateTOTPSecret(email)
		if err != nil {
			t.Fatalf("Failed to generate secret: %v", err)
		}

		code, err := totp.GenerateCode(secret, time.Now())
		if err != nil {
			t.Fatalf("Failed to generate test totp code: %v", err)
		}

		if !ValidateTOTP(code, secret) {
			t.Fatalf("ValidateTOTP returned false for valid code %s", code)
		}
	})

	t.Run("ValidateTOTP fails with invalid code", func(t *testing.T) {
		secret, _, err := GenerateTOTPSecret(email)
		if err != nil {
			t.Fatalf("Failed to generate secret: %v", err)
		}

		invalidCode := "000000"
		// If 000000 happens to be valid at this exact moment, use 999999
		validCode, _ := totp.GenerateCode(secret, time.Now())
		if invalidCode == validCode {
			invalidCode = "999999"
		}

		if ValidateTOTP(invalidCode, secret) {
			t.Fatalf("ValidateTOTP returned true for invalid code %s", invalidCode)
		}
	})

	t.Run("ValidateTOTP handles malformed code gracefully", func(t *testing.T) {
		if ValidateTOTP("invalid", "JBSWY3DPEHPK3PXP") {
			t.Fatal("ValidateTOTP should return false for non-numeric code")
		}
		if ValidateTOTP("", "JBSWY3DPEHPK3PXP") {
			t.Fatal("ValidateTOTP should return false for empty code")
		}
		if ValidateTOTP("123456", "") {
			t.Fatal("ValidateTOTP should return false for empty secret")
		}
	})

	t.Run("GenerateQRCodeDataURL generates valid base64 PNG data URL", func(t *testing.T) {
		_, otpauthURL, err := GenerateTOTPSecret(email)
		if err != nil {
			t.Fatalf("Failed to generate TOTP secret: %v", err)
		}

		dataURL, err := GenerateQRCodeDataURL(otpauthURL)
		if err != nil {
			t.Fatalf("GenerateQRCodeDataURL returned error: %v", err)
		}

		if !strings.HasPrefix(dataURL, "data:image/png;base64,") {
			t.Fatalf("Expected dataURL to start with data:image/png;base64,, got: %s", dataURL[:30])
		}

		rawB64 := strings.TrimPrefix(dataURL, "data:image/png;base64,")
		if len(rawB64) < 100 {
			t.Fatalf("Expected encoded QR code PNG to have reasonable payload size, got %d chars", len(rawB64))
		}
	})
}
