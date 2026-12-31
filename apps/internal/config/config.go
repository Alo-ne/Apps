package config

const (
	Service      = "webmail"
	RefreshToken = "refreshToken-" + Service
	ID           = "ne.alo.mail"
	Name         = "AloneMail"
	Folder       = "alone-mail"
	ReleaseURL   = "https://download.alo.ne"
	UpdateURL    = ReleaseURL + "/latest/update-mail.json"
	UpdateKey    = "YAd003iKMMdAxpapPLB3pmHWEIfTT3oycbJDQcrE564="
)

var (
	APIRoot = "https://api.alo.ne"
	Version string
)
