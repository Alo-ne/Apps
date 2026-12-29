package notices

import (
	"apps/internal/api"
	"apps/internal/config"
	"apps/internal/store"
	"context"
	"crypto/hpke"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"
)

const (
	phoneKeyName = "phoneKey"
	nextName     = "nextEmail"
	noticeInfo   = "alo.ne mail notice v1"
	slotLength   = 1120 + 256 + 16
)

type Email struct {
	From    string `json:"from"`
	Subject string `json:"subject"`
	Notice  []byte `json:"notice"`
}

func WaitForEmails(ctx context.Context, store store.Store) ([]Email, error) {
	if _, err := store.Load(config.RefreshToken); err != nil {
		return nil, err
	}
	phoneKey, err := getPhoneKey(store)
	if err != nil {
		return nil, err
	}
	next, _ := store.Load(nextName)

	client := api.NewAPI(store, func(bool) {})
	var session struct {
		AccessToken string `json:"accessToken"`
	}
	if err := post(ctx, client, "refresh-token", "", nil, &session); err != nil {
		return nil, err
	}
	request := struct {
		PhoneKey []byte          `json:"phoneKey"`
		Next     json.RawMessage `json:"next"`
	}{
		PhoneKey: phoneKey.PublicKey().Bytes(),
		Next:     next,
	}
	var response struct {
		Emails []Email         `json:"emails"`
		Next   json.RawMessage `json:"next"`
	}
	if err := post(ctx, client, "webmail/new", session.AccessToken, request, &response); err != nil {
		return nil, err
	}

	for i := range response.Emails {
		openNotice(phoneKey, &response.Emails[i])
	}
	return response.Emails, store.Save(nextName, response.Next)
}

func getPhoneKey(store store.Store) (hpke.PrivateKey, error) {
	seed, err := store.Load(phoneKeyName)
	if err != nil {
		seed = make([]byte, 32)
		rand.Read(seed)
	}
	if err := store.Save(phoneKeyName, seed); err != nil {
		return nil, err
	}
	return hpke.MLKEM768X25519().NewPrivateKey(seed)
}

func openNotice(phoneKey hpke.PrivateKey, email *Email) {
	_, header, _ := strings.Cut(string(email.Notice), ":")
	slots, _ := base64.StdEncoding.DecodeString(strings.Join(strings.Fields(header), ""))
	for slot := range slices.Chunk(slots, slotLength) {
		notice, err := hpke.Open(phoneKey, hpke.HKDFSHA256(), hpke.AES256GCM(), []byte(noticeInfo), slot)
		if err == nil {
			email.From, email.Subject, _ = strings.Cut(strings.ToValidUTF8(strings.TrimRight(string(notice), "\x00"), ""), "\n")
		}
	}
}

func post(ctx context.Context, client *api.API, path, accessToken string, request, response any) error {
	body, err := json.Marshal(request)
	if err != nil {
		return err
	}
	headers := map[string]string{"Content-Type": "application/json", "Authorization": "Bearer " + accessToken}
	result, err := client.Send(ctx, http.MethodPost, path, headers, body)
	if err != nil {
		return err
	}
	if result.Status != http.StatusOK {
		return fmt.Errorf("%s returned %d", path, result.Status)
	}
	return json.Unmarshal(result.Body, response)
}
