import './lib/api'
import { createRoot } from 'react-dom/client'
import ClientLayout from '@/app/clientLayout'
import { D2ThemeProvider } from '@/app/dashboard/_components/ThemeProvider'
import WindowButtons from './components/WindowButtons'
import Service from './services/mail'
import './app.css'

if (localStorage.getItem('d2-theme') === 'light') document.documentElement.dataset.d2 = 'light'

createRoot(document.getElementById('root')!).render(
  <D2ThemeProvider>
    <ClientLayout>
      <Service />
      <WindowButtons />
    </ClientLayout>
  </D2ThemeProvider>,
)
