import { Call } from '@wailsio/runtime'

const UPDATER = 'apps/internal/update.Updater'

export const getVersion = (): Promise<string> => Call.ByName(`${UPDATER}.GetVersion`)
export const getNewVersion = (): Promise<string> => Call.ByName(`${UPDATER}.GetNewVersion`)
export const installUpdate = (): Promise<void> => Call.ByName(`${UPDATER}.Install`)
