package device

import (
	"log"
	"os"
	"runtime"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"
)

const androidDownloads = "/storage/emulated/0/Download/"

type Device struct {
	app *application.App
}

func NewDevice(app *application.App) *Device {
	return &Device{
		app: app,
	}
}

func (device *Device) OpenURL(url string) {
	application.Mobile.OpenURL(url)
}

func (device *Device) SaveFile(name string, data []byte) error {
	if runtime.GOOS == "android" {
		return os.WriteFile(androidDownloads+time.Now().Format("2006-01-02 150405.000 ")+name, data, 0600)
	}
	path, err := device.app.Dialog.SaveFile().SetFilename(name).PromptForSingleSelection()
	if path == "" {
		log.Println("Nothing saved:", err)
		return nil
	}
	if err := os.WriteFile(path, data, 0600); err != nil {
		return err
	}
	if runtime.GOOS == "windows" {
		if err := os.WriteFile(path+":Zone.Identifier", []byte("[ZoneTransfer]\r\nZoneId=3\r\n"), 0600); err != nil {
			log.Println(err)
		}
	}
	return nil
}
