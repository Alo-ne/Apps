import { Browser, Call, System } from '@wailsio/runtime'

const DEVICE = 'apps/internal/device.Device'
const NOTIFICATIONS = 'github.com/wailsapp/wails/v3/pkg/services/notifications.NotificationService'

export const openURL = (url: string): Promise<void> => System.IsMobile() ? Call.ByName(`${DEVICE}.OpenURL`, url) : Browser.OpenURL(url)
export const saveFile = (name: string, base64: string): Promise<void> => Call.ByName(`${DEVICE}.SaveFile`, name, base64)
export const askToNotify = (): Promise<boolean> => Call.ByName(`${NOTIFICATIONS}.RequestNotificationAuthorization`)
export const notify = (title: string, body: string): Promise<void> =>
  Call.ByName(`${NOTIFICATIONS}.SendNotification`, { id: 'mail', title, body })
