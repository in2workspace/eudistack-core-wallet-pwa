import { BOOTSTRAP_ERROR_ID, showBootstrapError } from './bootstrap-error.util';

function navigatorWith(languages: string[]): Navigator {
  return { languages, language: languages[0] } as unknown as Navigator;
}

describe('showBootstrapError', () => {
  beforeEach(() => {
    document.body.innerHTML = '<app-root></app-root>';
  });

  it('replaces the blank app root with an alert', () => {
    showBootstrapError(document, navigatorWith(['en-GB']));

    expect(document.querySelector('app-root')).toBeNull();
    expect(document.getElementById(BOOTSTRAP_ERROR_ID)?.getAttribute('role')).toBe('alert');
  });

  it.each([
    [['es-ES'], 'No se ha podido iniciar la aplicación'],
    [['ca'], "No s'ha pogut iniciar l'aplicació"],
    [['fr-FR', 'en-US'], 'The app could not start'],
    [['de'], 'The app could not start'],
  ])('writes the message in the browser language %p', (languages, title) => {
    showBootstrapError(document, navigatorWith(languages));

    expect(document.querySelector(`#${BOOTSTRAP_ERROR_ID} h1`)?.textContent).toBe(title);
  });

  it('shows the message only once', () => {
    showBootstrapError(document, navigatorWith(['en']));
    showBootstrapError(document, navigatorWith(['en']));

    expect(document.querySelectorAll(`#${BOOTSTRAP_ERROR_ID}`)).toHaveLength(1);
  });

  it('offers a button to reload the app', () => {
    showBootstrapError(document, navigatorWith(['en']));

    expect(document.querySelector(`#${BOOTSTRAP_ERROR_ID} button`)?.textContent).toBe('Try again');
  });
});
