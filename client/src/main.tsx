import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import { themeFor } from './app/theme.ts'

document.documentElement.dataset.theme=themeFor(localStorage.getItem('theme'))
createRoot(document.getElementById('root')!).render(<App/>)
