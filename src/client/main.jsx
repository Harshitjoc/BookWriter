/* Registers the Capacitor native bridge when running in the phone shell
   (window.Capacitor); a harmless no-op shim in a plain browser. The app's
   standalone detection keys off it — see App.jsx. */
import '@capacitor/core';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles/main.css';

createRoot(document.getElementById('root')).render(<App />);