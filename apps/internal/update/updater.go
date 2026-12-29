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
	"github.com/wailsapp/wails/v3/pkg/events"
	"github.com/wailsapp/wails/v3/pkg/updater"
	"github.com/wailsapp/wails/v3/pkg/updater/providers/endpoint"
)

type updateService struct {
	app *application.App
}

func StartUpdater(app *application.App) error {
	key, err := base64.StdEncoding.DecodeString(config.UpdateKey)
	if err != nil {
		return err
	}
	if len(key) != ed25519.PublicKeySize {
		return goerrors.New("invalid update key")
	}
	provider, err := endpoint.New(endpoint.Config{
		URL:        config.UpdateURL,
		HTTPClient: &http.Client{Timeout: 15 * time.Minute},
	})
	if err != nil {
		return err
	}
	err = app.Updater.Init(updater.Config{
		CurrentVersion: config.Version,
		Platform:       "windows",
		Arch:           "amd64",
		Providers:      []updater.Provider{provider},
		PublicKey:      key,
	})
	if err != nil {
		return err
	}

	service := &updateService{
		app: app,
	}
	app.Event.OnApplicationEvent(events.Common.ApplicationStarted, func(*application.ApplicationEvent) {
		go service.updateChecker()
	})
	return nil
}

func (service *updateService) removeOldDownloads() error {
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

func (service *updateService) offerUpdate(newVersion string) {
	question := service.app.Dialog.Question().
		SetTitle(config.Name).
		SetMessage("Version " + newVersion + " is out. Do you want to update?")
	question.AddButton("Update").OnClick(func() { go service.installUpdate() })
	question.SetCancelButton(question.AddButton("Later"))
	question.Show()
}

func (service *updateService) installUpdate() {
	install := func() error { return service.app.Updater.CheckAndInstall(service.app.Context()) }
	if runtime.GOOS == "linux" {
		install = func() error { return service.app.Browser.OpenURL(config.ReleaseURL) }
	}
	if err := install(); err != nil {
		log.Println(err)
	}
}

func (service *updateService) updateChecker() {
	if err := service.removeOldDownloads(); err != nil {
		log.Println(err)
	}
	for {
		release, err := service.app.Updater.Check(service.app.Context())
		if err != nil {
			log.Println(err)
		}
		if release != nil {
			service.offerUpdate(release.Version)
			return
		}
		time.Sleep(time.Hour)
	}
}
