import './styles.css';
import './components.css';
import { startRouter } from './router';

document.getElementById('app-version')!.textContent = `v${__APP_VERSION__}`;
// The brand reloads the app, so a new version arrives without closing it.
const brand = document.getElementById('brand-btn')!;
brand.setAttribute('aria-label', `AtomiTron v${__APP_VERSION__}. Reload`);
brand.addEventListener('click', () => location.reload());
startRouter(document.getElementById('view')!);
window.appStarted = true; // index.html says so when this is never reached
