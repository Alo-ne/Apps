import { System } from '@wailsio/runtime'
import { toast } from 'react-hot-toast'
import { toBase64 } from '@/lib/crypto'
import { saveFile } from '../lib/device'

export function saveBlob(blob: Blob, name: string): void {
  blob.arrayBuffer()
    .then((data) => saveFile(name.replace(/[<>:"/\\|?*]/g, '_'), toBase64(new Uint8Array(data))))
    .then(() => System.IsMobile() && toast.success('Saved to your downloads'))
    .catch(() => toast.error(`${name} couldn't be saved`))
}
