import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/globals.css'

const root = document.getElementById('root')
if (!root) throw new Error('DDX React root is missing')
createRoot(root).render(<StrictMode><main data-react-ddx>DDX Connect React</main></StrictMode>)
