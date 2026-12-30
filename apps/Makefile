.PHONY: ui windows setup update linux packages macos android

WAILS = CGO_ENABLED=0 go run github.com/wailsapp/wails/v3/cmd/wails3@v3.2.0
ANDROID = bin/android/app/src/main
VERSION_CODE = $$(echo "$(VERSION)" | awk -F. '{print $$1 * 1000000 + $$2 * 1000 + $$3 + 1}')
NDK = $(ANDROID_HOME)/ndk/29.0.14206865/toolchains/llvm/prebuilt/linux-x86_64/bin

ui:
	cd ui && npm run build

windows: ui
	mkdir -p bin
	$(WAILS) generate icons -input build/icon.png -windowsfilename bin/icon.ico
	go run github.com/tc-hib/go-winres@v0.3.3 simply --arch amd64 --manifest gui --icon bin/icon.ico --product-name "AloneMail" --file-description "AloneMail" --product-version "$(VERSION)" --file-version "$(VERSION)"
	GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -tags production -trimpath -ldflags "-s -w -H windowsgui -X apps/internal/config.Version=$(VERSION)" -o bin/alone-mail-windows-amd64.exe .

setup: windows
	$(WAILS) generate webview2bootstrapper -dir bin
	makensis -V2 build/setup.nsi

update:
	git log -1 --format=%b > bin/notes.md
	$(WAILS) updater manifest -version $(VERSION) -notes-file bin/notes.md -key $(UPDATE_KEY) -output bin/update-mail.json bin/alone-mail-windows-amd64.exe
	$(WAILS) updater verify -manifest bin/update-mail.json -publickey "$$(sed -n 's/.*UpdateKey *= "\(.*\)"/\1/p' internal/config/config.go)"

linux: ui
	CGO_ENABLED=1 go build -tags production -trimpath -ldflags "-s -w -X apps/internal/config.Version=$(VERSION)" -o bin/alone-mail .

packages: linux
	for format in deb rpm archlinux; do VERSION=$(VERSION) $(WAILS) tool package -format $$format -config build/linux/nfpm.yaml -name AloneMail -out bin || exit 1; done

macos: ui
	mkdir -p "bin/AloneMail.app/Contents/MacOS" "bin/AloneMail.app/Contents/Resources"
	CGO_ENABLED=1 go build -tags production -trimpath -ldflags "-s -w" -o "bin/AloneMail.app/Contents/MacOS/alone-mail" .
	cp build/darwin/Info.plist "bin/AloneMail.app/Contents/"
	sips -s format icns build/icon.png --out "bin/AloneMail.app/Contents/Resources/icon.icns"
	codesign --force --deep --sign - "bin/AloneMail.app"

android: ui
	mkdir -p bin/android
	cp -r --no-preserve=mode "$$(go list -m -f '{{.Dir}}' github.com/wailsapp/wails/v3)/internal/commands/build_assets/android/." bin/android
	$(WAILS) android overlay:gen -out bin/android/overlay.json
	sed -i 's/applicationId = .*/applicationId = "ne.alo.mail"/; s/minSdk = .*/minSdk = 30/; s/versionName = .*/versionName = "$(VERSION)"/; s/versionCode = .*/versionCode = '"$(VERSION_CODE)"'/' bin/android/app/build.gradle
	sed -i '/CAMERA"\|LOCATION"\|BIOMETRIC"\|NOTIFICATIONS"\|roundIcon/d; s/allowBackup="true"/allowBackup="false"/' $(ANDROID)/AndroidManifest.xml
	sed -i 's/Wails App/AloneMail/; s/#1B2636/#141322/' $(ANDROID)/res/values/*.xml
	sed -i 's/<FrameLayout/& android:fitsSystemWindows="true"/' $(ANDROID)/res/layout/activity_main.xml
	rm -r $(ANDROID)/res/mipmap-*
	cp -r build/android/. $(ANDROID)/res
	rm -rf bin/android/app/src/release
	cp -r build/android-release bin/android/app/src/release
	sed -i 's/^        loadApplication();/        webView.setBackgroundColor(0);\n&\n        MailService.start(this);/' $(ANDROID)/java/com/wails/app/MainActivity.java
	GOOS=android GOARCH=arm64 CGO_ENABLED=1 CC=$(NDK)/aarch64-linux-android30-clang go build -buildmode=c-shared -overlay bin/android/overlay.json -tags production,android -trimpath -ldflags "-s -w -X apps/internal/config.Version=$(VERSION)" -o $(ANDROID)/jniLibs/arm64-v8a/libwails.so .
	cd bin/android && sh gradlew --no-daemon -q assembleRelease
	cp bin/android/app/build/outputs/apk/release/app-release.apk bin/AloneMail.apk
