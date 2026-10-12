import React from 'react'
import ReactDOM from 'react-dom/client'
import { NfcFeedbackPreview } from './NfcFeedbackPreview'
import '../styles.css'
import './feedback.css'

const content = import.meta.env.DEV && import.meta.env.MODE === 'feedback'
  ? <NfcFeedbackPreview />
  : <p>Start the local preview with npm run feedback:preview.</p>

ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode>{content}</React.StrictMode>)
