package api

import (
	"apps/internal/config"
	"apps/internal/store"
	"bytes"
	"context"
	goerrors "errors"
	"io"
	"log"
	"net/http"
	"strings"
)

var errServerDown = goerrors.New("server is down")

type Response struct {
	Status int    `json:"status"`
	Body   []byte `json:"body"`
}

type API struct {
	store            store.Store
	onOfflineChanged func(isOffline bool)
}

func NewAPI(store store.Store, onOfflineChanged func(isOffline bool)) *API {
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

	response, err := api.send(request)
	api.onOfflineChanged(err != nil)
	if err != nil {
		log.Println(err)
		return api.getStored(request), nil
	}
	return response, nil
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

	if err := api.storeRefreshToken(response); err != nil {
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

func (api *API) storeRefreshToken(response *http.Response) error {
	for _, cookie := range response.Cookies() {
		if strings.HasSuffix(cookie.Name, config.RefreshToken) && cookie.MaxAge > 0 {
			if err := api.store.Clear(); err != nil {
				return err
			}
			return api.store.Save(config.RefreshToken, []byte(cookie.Name+"="+cookie.Value))
		}
	}
	return nil
}

func (api *API) getStored(request *http.Request) *Response {
	if isStored(request) {
		if body, err := api.store.Load(storedName(request)); err == nil {
			return &Response{Status: http.StatusOK, Body: body}
		}
	}
	return &Response{Status: http.StatusServiceUnavailable, Body: []byte(`{"error":"Can't reach alo.ne, try again soon"}`)}
}

func isStored(request *http.Request) bool {
	return request.Method == http.MethodGet || request.URL.Path == "/refresh-token" || request.URL.Path == "/webmail/session/private"
}

func storedName(request *http.Request) string {
	return request.Method + " " + request.URL.RequestURI()
}
