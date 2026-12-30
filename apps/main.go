package main

import (
	"apps/internal/api"
	"apps/internal/config"
	"apps/internal/device"
	"apps/internal/store"
	"apps/internal/update"
	"apps/internal/window"
	"embed"
	"log"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/services/notifications"
)

//go:embed all:ui/dist
var files embed.FS

//go:embed build/icon.png
var icon []byte

func main() {
	if application.Get() != nil {
		return
	}

	store, err := store.NewStore()
	if err != nil {
		log.Fatal(err)
	}

	var appWindow *application.WebviewWindow
	app := application.New(application.Options{
		Name: config.Name,
		Icon: icon,
		Assets: application.AssetOptions{
			Handler:    application.AssetFileServerFS(files),
			Middleware: window.BlockCallsFromMail,
		},
		SingleInstance: &application.SingleInstanceOptions{
			UniqueID:               config.ID,
			OnSecondInstanceLaunch: func(application.SecondInstanceData) { appWindow.Show().Focus() },
		},
	})
	appWindow = window.NewWindow(app, icon)

	notifier := notifications.New()
	notifier.OnNotificationResponse(func(notifications.NotificationResult) { appWindow.Show().Focus() })
	app.RegisterService(application.NewService(notifier))
	app.RegisterService(application.NewService(device.NewDevice(app)))
	app.RegisterService(application.NewService(api.NewAPI(store, func(isOffline bool) {
		app.Event.Emit("offline", isOffline)
	})))

	if config.Version != "" {
		updater, err := update.NewUpdater(app)
		if err != nil {
			log.Fatal(err)
		}
		app.RegisterService(application.NewService(updater))
	}
	if err := app.Run(); err != nil {
		log.Fatal(err)
	}
}
