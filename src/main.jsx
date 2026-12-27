import './style.css';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';

// Passkeys need a name, not a number
if (location.hostname === '127.0.0.1') location.hostname = 'localhost';
else createRoot(document.getElementById('app')).render(<App />);
