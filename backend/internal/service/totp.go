package service

import (
	"encoding/base64"
	"fmt"
	"strings"

	"github.com/pquerna/otp/totp"
	qrcode "github.com/skip2/go-qrcode"
)

// GenerateTOTPSecret creates a new TOTP secret and provisioning URI for Google Authenticator.
func GenerateTOTPSecret(email string) (secret string, otpauthURL string, err error) {
	key, err := totp.Generate(totp.GenerateOpts{
		Issuer:      "Campus Sentinel",
		AccountName: email,
	})
	if err != nil {
		return "", "", err
	}

	return key.Secret(), key.URL(), nil
}

// GenerateQRCodeDataURL generates a 256x256 PNG QR code encoded as a base64 data URL.
func GenerateQRCodeDataURL(otpauthURL string) (string, error) {
	pngBytes, err := qrcode.Encode(otpauthURL, qrcode.Medium, 256)
	if err != nil {
		return "", err
	}

	b64 := base64.StdEncoding.EncodeToString(pngBytes)
	return fmt.Sprintf("data:image/png;base64,%s", b64), nil
}

// ValidateTOTP validates a 6-digit TOTP code against a base32 secret.
func ValidateTOTP(code string, secret string) bool {
	code = strings.TrimSpace(code)
	secret = strings.TrimSpace(secret)
	if code == "" || secret == "" {
		return false
	}

	return totp.Validate(code, secret)
}
