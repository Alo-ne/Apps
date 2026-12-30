package update

import (
	"errors"
	"time"
)

var (
	taps      = make(chan chan error)
	installed chan error
)

func installOnAndroid() error {
	finished := make(chan error)
	taps <- finished
	return <-finished
}

func WaitForTap(limit time.Duration, hasFailed bool) bool {
	if installed != nil {
		if hasFailed {
			installed <- errors.New("android update failed")
		}
		close(installed)
		installed = nil
	}
	select {
	case installed = <-taps:
		return true
	case <-time.After(limit):
		return false
	}
}
