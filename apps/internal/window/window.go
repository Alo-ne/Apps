package window

import (
	"apps/internal/config"
	"net/http"
	"runtime"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

func BlockCallsFromMail(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, request *http.Request) {
		if request.URL.Path == "/wails/runtime" && request.Method != http.MethodPost {
			http.NotFound(w, request)
			return
		}
		next.ServeHTTP(w, request)
	})
}

func NewWindow(app *application.App, icon []byte) *application.WebviewWindow {
	window := app.Window.NewWithOptions(application.WebviewWindowOptions{
		Title:            config.Name,
		Width:            1280,
		Height:           800,
		MinWidth:         760,
		MinHeight:        560,
		Frameless:        runtime.GOOS != "darwin",
		Mac:              application.MacWindow{TitleBar: application.MacTitleBarHiddenInset},
		BackgroundColour: application.NewRGB(20, 19, 34),
		KeyBindings: map[string]func(application.Window){
			"CmdOrCtrl+Q": func(application.Window) { app.Quit() },
		},
	})
	window.RegisterHook(events.Common.WindowClosing, func(event *application.WindowEvent) {
		window.Hide()
		event.Cancel()
	})

	menu := app.NewMenu()
	menu.Add("Open").OnClick(func(*application.Context) { window.Show().Focus() })
	menu.Add("Quit").OnClick(func(*application.Context) { app.Quit() })
	app.SystemTray.New().SetIcon(icon).SetMenu(menu).OnClick(func() { window.Show().Focus() })

	if runtime.GOOS == "darwin" {
		app.Menu.Set(app.NewMenu().
			AddRole(application.AppMenu).
			AddRole(application.FileMenu).
			AddRole(application.EditMenu).
			AddRole(application.ViewMenu).
			AddRole(application.WindowMenu))
	}
	return window
}
