package store

import (
	"apps/internal/config"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	goerrors "errors"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/zalando/go-keyring"
)

const (
	storedFor  = 30 * 24 * time.Hour
	secretName = "store"
)

type Store interface {
	Load(name string) ([]byte, error)
	Save(name string, data []byte) error
	Clear() error
}

type store struct {
	dir    string
	secret string
	cipher cipher.AEAD
}

func NewStore() (Store, error) {
	secret, err := getSecret()
	if err != nil {
		log.Println(err)
		secret = rand.Text()
	}
	return OpenStore(secret)
}

func OpenStore(secret string) (Store, error) {
	configDir, err := os.UserConfigDir()
	if err != nil {
		return nil, err
	}
	dir := filepath.Join(configDir, config.Folder)

	key := sha256.Sum256([]byte(secret))
	block, err := aes.NewCipher(key[:])
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCMWithRandomNonce(block)
	if err != nil {
		return nil, err
	}
	if err := os.MkdirAll(dir, 0700); err != nil {
		return nil, err
	}

	store := &store{
		dir:    dir,
		secret: secret,
		cipher: gcm,
	}
	return store, store.deleteOld()
}

func getSecret() (string, error) {
	secret, isFound, err := application.Mobile.SecureGet(secretName)
	if goerrors.Is(err, application.ErrSecureStorageUnsupported) {
		return getKeyringSecret()
	}
	if err != nil || isFound {
		return secret, err
	}
	secret = rand.Text()
	return secret, application.Mobile.SecureSet(secretName, secret)
}

func getKeyringSecret() (string, error) {
	secret, err := keyring.Get(config.ID, secretName)
	if !goerrors.Is(err, keyring.ErrNotFound) {
		return secret, err
	}
	secret = rand.Text()
	return secret, keyring.Set(config.ID, secretName, secret)
}

func (store *store) path(name string) string {
	return filepath.Join(store.dir, fmt.Sprintf("%x", sha256.Sum256([]byte(store.secret+name))))
}

func (store *store) Load(name string) ([]byte, error) {
	sealed, err := os.ReadFile(store.path(name))
	if err != nil {
		return nil, err
	}
	return store.cipher.Open(nil, nil, sealed, []byte(name))
}

func (store *store) Save(name string, data []byte) error {
	return os.WriteFile(store.path(name), store.cipher.Seal(nil, nil, data, []byte(name)), 0600)
}

func (store *store) Clear() error {
	if err := os.RemoveAll(store.dir); err != nil {
		return err
	}
	return os.MkdirAll(store.dir, 0700)
}

func (store *store) deleteOld() error {
	files, err := os.ReadDir(store.dir)
	if err != nil {
		return err
	}
	for _, file := range files {
		info, err := file.Info()
		if err != nil {
			return err
		}
		if time.Since(info.ModTime()) < storedFor || file.Name() == filepath.Base(store.path(config.RefreshToken)) {
			continue
		}
		if err := os.Remove(filepath.Join(store.dir, file.Name())); err != nil {
			log.Println(err)
		}
	}
	return nil
}
