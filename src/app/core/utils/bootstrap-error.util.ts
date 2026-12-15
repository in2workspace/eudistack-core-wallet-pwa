/** Start-up error screen. Translations are not loaded yet, so the texts are built in. */
const BOOTSTRAP_ERROR_TEXT: Readonly<Record<string, { title: string; body: string; retry: string }>> = {
  es: {
    title: 'No se ha podido iniciar la aplicación',
    body: 'Comprueba la conexión e inténtalo de nuevo. Si el problema continúa, contacta con soporte.',
    retry: 'Reintentar',
  },
  en: {
    title: 'The app could not start',
    body: 'Check your connection and try again. If the problem persists, contact support.',
    retry: 'Try again',
  },
  ca: {
    title: "No s'ha pogut iniciar l'aplicació",
    body: 'Comprova la connexió i torna-ho a provar. Si el problema continua, contacta amb el suport.',
    retry: 'Torna-ho a provar',
  },
};

export const BOOTSTRAP_ERROR_ID = 'app-bootstrap-error';

function pickLanguage(languages: readonly string[]): string {
  for (const lang of languages) {
    const short = lang.split('-')[0].toLowerCase();
    if (short in BOOTSTRAP_ERROR_TEXT) return short;
  }
  return 'en';
}

/** Replaces the blank page with a short message and a reload button. Plain DOM text only (no HTML injection). */
export function showBootstrapError(doc: Document = document, nav: Navigator = navigator): void {
  if (doc.getElementById(BOOTSTRAP_ERROR_ID)) return;
  const text = BOOTSTRAP_ERROR_TEXT[pickLanguage(nav.languages?.length ? nav.languages : [nav.language ?? 'en'])];

  const box = doc.createElement('div');
  box.id = BOOTSTRAP_ERROR_ID;
  box.setAttribute('role', 'alert');
  box.style.cssText = 'max-width:32rem;margin:20vh auto 0;padding:0 16px;font-family:sans-serif;text-align:center;';

  const title = doc.createElement('h1');
  title.textContent = text.title;
  title.style.fontSize = '1.25rem';
  const body = doc.createElement('p');
  body.textContent = text.body;
  const retry = doc.createElement('button');
  retry.type = 'button';
  retry.textContent = text.retry;
  retry.addEventListener('click', () => doc.defaultView?.location.reload());

  box.append(title, body, retry);
  doc.querySelector('app-root')?.remove();
  doc.body.appendChild(box);
}
