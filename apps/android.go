//go:build android

package main

/*
#include <jni.h>

static const char *getString(JNIEnv *env, jstring value) { return (*env)->GetStringUTFChars(env, value, NULL); }
static void freeString(JNIEnv *env, jstring value, const char *text) { (*env)->ReleaseStringUTFChars(env, value, text); }
static jbyteArray toBytes(JNIEnv *env, void *data, jsize length) {
	jbyteArray bytes = (*env)->NewByteArray(env, length);
	(*env)->SetByteArrayRegion(env, bytes, 0, length, data);
	return bytes;
}
*/
import "C"

import (
	"apps/internal/notices"
	"apps/internal/store"
	"apps/internal/update"
	"context"
	"encoding/json"
	"log"
	"os"
	"time"
	"unsafe"
)

//export Java_com_wails_app_MailService_waitForEmails
func Java_com_wails_app_MailService_waitForEmails(env *C.JNIEnv, _ C.jclass, home, secret C.jstring) C.jbyteArray {
	emails, err := waitForEmails(goString(env, home), goString(env, secret))
	if err != nil {
		log.Println(err)
		return 0
	}
	return C.toBytes(env, unsafe.Pointer(&emails[0]), C.jsize(len(emails)))
}

//export Java_com_wails_app_MailUpdater_waitForTap
func Java_com_wails_app_MailUpdater_waitForTap(env *C.JNIEnv, _ C.jclass, milliseconds C.jlong, hasFailed C.jboolean) C.jboolean {
	if update.WaitForTap(time.Duration(milliseconds)*time.Millisecond, hasFailed == C.JNI_TRUE) {
		return C.JNI_TRUE
	}
	return C.JNI_FALSE
}

func waitForEmails(home, secret string) ([]byte, error) {
	if err := os.Setenv("HOME", home); err != nil {
		return nil, err
	}
	store, err := store.OpenStore(secret)
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	emails, err := notices.WaitForEmails(ctx, store)
	if err != nil {
		return nil, err
	}
	return json.Marshal(emails)
}

func goString(env *C.JNIEnv, value C.jstring) string {
	text := C.getString(env, value)
	defer C.freeString(env, value, text)
	return C.GoString(text)
}
