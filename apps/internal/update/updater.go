package update

import (
	"apps/internal/config"
	"crypto/ed25519"
	"encoding/base64"
	goerrors "errors"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/updater"
	"github.com/wailsapp/wails/v3/pkg/updater/providers/endpoint"
)

type Updater struct {
	app *application.App
}

func NewUpdater(app *application.App) (*Updater, error) {
	key, err := base64.StdEncoding.DecodeString(config.UpdateKey)
	if err != nil {
		return nil, err
	}
	if len(key) != ed25519.PublicKeySize {
		return nil, goerrors.New("invalid update key")
	}
	provider, err := endpoint.New(endpoint.Config{
		URL:        config.UpdateURL,
		HTTPClient: &http.Client{Timeout: 15 * time.Minute},
	})
	if err != nil {
		return nil, err
	}
	err = app.Updater.Init(updater.Config{
		CurrentVersion: config.Version,
		Platform:       "windows",
		Arch:           "amd64",
		Providers:      []updater.Provider{provider},
		PublicKey:      key,
	})
	if err != nil {
		return nil, err
	}
	if err := removeOldDownloads(); err != nil {
		log.Println(err)
	}
	return &Updater{
		app: app,
	}, nil
}

func removeOldDownloads() error {
	executable, err := os.Executable()
	if err != nil {
		return err
	}
	downloads, err := filepath.Glob(filepath.Join(filepath.Dir(executable), "wails-update-*"))
	if err != nil {
		return err
	}
	for _, download := range downloads {
		if err := os.RemoveAll(download); err != nil {
			return err
		}
	}
	return nil
}

func (updater *Updater) GetVersion() string {
	return config.Version
}

func (updater *Updater) GetNewVersion() (string, error) {
	release, err := updater.app.Updater.Check(updater.app.Context())
	if err != nil || release == nil {
		return "", err
	}
	return release.Version, nil
}

func (updater *Updater) Install() error {
	switch runtime.GOOS {
	case "android":
		return installOnAndroid()
	case "linux":
		return updater.app.Browser.OpenURL(config.ReleaseURL)
	}
	if err := updater.app.Updater.DownloadAndInstall(updater.app.Context()); err != nil {
		return err
	}
	return updater.app.Updater.Restart(updater.app.Context())
}
