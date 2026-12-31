package api

import (
	"apps/internal/config"
	"apps/internal/store"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	goerrors "errors"
	"io"
	"log"
	"net/http"
	"net/url"
	"strings"
	"sync/atomic"
	"time"
)

const (
	offlineWait  = 5 * time.Second
	maxSavedSize = 2 << 20
)

var errServerDown = goerrors.New("server is down")

type Response struct {
	Status int    `json:"status"`
	Body   []byte `json:"body"`
}

type API struct {
	store            store.Store
	onOfflineChanged func(isOffline bool)
	offlineUntil     atomic.Int64
}

func NewAPI(store store.Store, onOfflineChanged func(isOffline bool)) *API {
	http.DefaultTransport.(*http.Transport).HTTP2 = &http.HTTP2Config{SendPingTimeout: offlineWait}
	return &API{
		store:            store,
		onOfflineChanged: onOfflineChanged,
	}
}

func (api *API) Send(ctx context.Context, method, path string, headers map[string]string, body []byte) (*Response, error) {
	request, err := http.NewRequestWithContext(ctx, method, config.APIRoot+"/"+path, bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	for name, value := range headers {
		request.Header.Set(name, value)
	}
	request.Header.Set("X-App", config.Service)
	if cookie, err := api.store.Load(config.RefreshToken); err == nil {
		request.Header.Set("Cookie", string(cookie))
	}
	if path == "logout" {
		if err := api.store.Clear(); err != nil {
			log.Println(err)
		}
	}

	stored, isSaved := api.getStored(request)
	if isSaved {
		if time.Now().UnixNano() < api.offlineUntil.Load() {
			return stored, nil
		}
		timeout, cancel := context.WithTimeout(ctx, offlineWait)
		defer cancel()
		request = request.WithContext(timeout)
	}

	response, err := api.send(request)
	api.onOfflineChanged(err != nil)
	if err != nil {
		log.Println(err)
		api.offlineUntil.Store(time.Now().Add(offlineWait).UnixNano())
		return stored, nil
	}
	api.offlineUntil.Store(0)
	if method == http.MethodGet && (request.URL.Path == "/webmail/sealed" || request.URL.Path == "/webmail/emails") {
		go api.saveEmails(request, response.Body)
	}
	return response, nil
}

func (api *API) saveEmails(list *http.Request, body []byte) {
	var page struct {
		Emails []struct {
			ID     string `json:"id"`
			Size   int    `json:"size"`
			Sealed bool   `json:"sealed"`
		} `json:"emails"`
	}
	if err := json.Unmarshal(body, &page); err != nil {
		log.Println(err)
		return
	}
	for _, email := range page.Emails {
		request := list.Clone(context.Background())
		request.URL.RawQuery = "folder=" + url.QueryEscape(list.URL.Query().Get("folder"))
		request.URL.Path = "/webmail/email/" + email.ID
		if email.Sealed {
			request.URL.Path = "/webmail/sealed/" + email.ID
		} else if list.URL.Path == "/webmail/sealed" {
			request.URL.Path += "/raw"
		}
		if _, isSaved := api.getStored(request); isSaved || email.Size > maxSavedSize {
			continue
		}
		if _, err := api.send(request); err != nil {
			return
		}
	}
}

func (api *API) send(request *http.Request) (*Response, error) {
	response, err := http.DefaultClient.Do(request)
	if err != nil {
		return nil, goerrors.Unwrap(err)
	}
	defer response.Body.Close()
	body, err := io.ReadAll(response.Body)
	if err != nil {
		return nil, err
	}
	if response.StatusCode >= http.StatusBadGateway && response.StatusCode != http.StatusInsufficientStorage {
		return nil, errServerDown
	}

	if err := api.storeLogin(response, body); err != nil {
		log.Println(err)
	}
	cookie, err := api.store.Load(config.RefreshToken)
	if err == nil && response.StatusCode < http.StatusMultipleChoices && isStored(request) && string(cookie) == request.Header.Get("Cookie") {
		if err := api.store.Save(storedName(request), body); err != nil {
			log.Println(err)
		}
	}
	return &Response{Status: response.StatusCode, Body: body}, nil
}

func (api *API) storeLogin(response *http.Response, body []byte) error {
	for _, cookie := range response.Cookies() {
		if strings.HasSuffix(cookie.Name, config.RefreshToken) && cookie.MaxAge > 0 {
			if err := api.store.Clear(); err != nil {
				return err
			}
			return goerrors.Join(
				api.store.Save(config.RefreshToken, []byte(cookie.Name+"="+cookie.Value)),
				api.store.Save("POST /refresh-token", body),
			)
		}
	}
	return nil
}

func (api *API) GetFingerprint() ([]byte, error) {
	cookie, err := api.store.Load(config.RefreshToken)
	if err != nil {
		return nil, err
	}
	_, token, _ := strings.Cut(string(cookie), "=")
	hash := sha256.Sum256([]byte(token))
	return hash[:6], nil
}

func (api *API) getStored(request *http.Request) (response *Response, isSaved bool) {
	if isStored(request) {
		if body, err := api.store.Load(storedName(request)); err == nil {
			return &Response{Status: http.StatusOK, Body: body}, true
		}
	}
	return &Response{Status: http.StatusServiceUnavailable, Body: []byte(`{"error":"Can't reach alo.ne, try again soon"}`)}, false
}

func isStored(request *http.Request) bool {
	return request.Method == http.MethodGet || request.URL.Path == "/refresh-token" || request.URL.Path == "/webmail/session/private"
}

func storedName(request *http.Request) string {
	return request.Method + " " + request.URL.RequestURI()
}
