import tailwindcss from '@tailwindcss/vite'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'

const site = resolve(import.meta.dirname, '../../frontend')
const shim = (name: string) => resolve(import.meta.dirname, 'src/shims', name)

const publicKey = process.env.NEXT_PUBLIC_PASSWORD_PUBLIC_KEY
if (!publicKey) throw new Error('NEXT_PUBLIC_PASSWORD_PUBLIC_KEY is missing, passwords would be sent unsealed')

export default defineConfig({
  plugins: [tailwindcss()],
  define: {
    'process.env.NEXT_PUBLIC_IS_APP': '"1"',
    'process.env.NEXT_PUBLIC_API_ROOT': '"/api"',
    'process.env.NEXT_PUBLIC_PASSWORD_PUBLIC_KEY': JSON.stringify(publicKey),
  },
  resolve: {
    alias: [
      { find: /^(@\/lib|\.\.)\/saveBlob$/, replacement: shim('saveBlob.ts') },
      { find: './MailTotal', replacement: resolve(import.meta.dirname, 'src/components/AppVersion.tsx') },
      { find: 'next/link', replacement: shim('link.ts') },
      { find: 'next/navigation', replacement: shim('navigation.ts') },
      { find: '@', replacement: site },
      { find: /^\/images\//, replacement: `${site}/public/images/` },
      { find: /^(react|react-dom|react-hot-toast|lucide-react)(\/.*)?$/, replacement: `${site}/node_modules/$1$2` },
    ],
  },
  build: { target: ['chrome120', 'safari16.4'] },
})
