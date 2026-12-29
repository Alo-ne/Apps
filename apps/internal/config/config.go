package config

const (
	Service      = "webmail"
	RefreshToken = "refreshToken-" + Service
	ID           = "ne.alo.mail"
	Name         = "AloneMail"
	Folder       = "alone-mail"
	ReleaseURL   = "https://github.com/Alo-ne/Apps/releases/latest"
	UpdateURL    = ReleaseURL + "/download/update-mail.json"
	UpdateKey    = "YAd003iKMMdAxpapPLB3pmHWEIfTT3oycbJDQcrE564="
)

var (
	APIRoot = "https://api.alo.ne"
	Version string
)
