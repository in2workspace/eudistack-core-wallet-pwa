# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed (EUD-394, version 3.25.0)

- **Empty data reads "No consta" instead of being hidden**: the review of an attestation and its detail show every datum the issuer describes, and one with no value reads "No consta" (Spanish and Catalan) or "Not provided" (English), muted and in italics. Before, an absent, null or blank datum, or an empty list, was left out; this includes an empty list of compliant credentials of a label.
- **One rule decides what is empty**: absent or null, blank text, an empty list or one whose elements are all empty, and an object without properties. `false` and `0` are data.
- **The cards of the list still leave out the empty data**, so the holder's name is never "No consta".
- The English text of `confirmation.offer.not-stated` is now "Not provided" (was "Not stated").

### Tests (EUD-394)

- Unit tests for the empty rule, the claim sections, the card fields, the review of the attestation and its detail.

### Added (copy of the credential and account of the wallet, contract C4)

- **Return with a ticket**: when the redemption has `hasPasskeys: true` AND a registration ticket, the access screen shows "Abre tu cartera" with the banner "Ya tienes una cartera. Entra para guardar tu acreditación.", the sign-in button (the ticket is passed) and "¿No has usado tu cartera aquí? Es la primera vez en este equipo", which opens Crear passkey with the same ticket. The pending offer and the device registration go on as before. If the authenticator says the key already exists on this device (`excludeCredentials`), the holder goes back to sign in with a message. `hasPasskeys: true` without a ticket is unchanged (new entry `ticket-return`).
- **Crear passkey from a ticket is shorter**: "Protege tu cartera", "Entrarás con tu huella, tu cara o tu PIN.", "Crear llave de acceso". The notice "Aquí no verás lo que guardaste con otra llave." shows only with passkey custody and when the account has other keys. The shared-computer tip shows only on a computer. The tour is now the help link "¿Necesitas ayuda?". The route with email and code keeps its texts.
- **"Llaves de acceso"** (menu): each key with the device names or "Llave de acceso", the date it was added, "Esta llave" and "Permisos completos: dd/mm/aaaa". Remove asks for confirmation; with passkey custody it says that what was saved with that key is lost and has to be requested again. Errors `last_passkey` and `passkey_locked`. Removing the current key goes to the access screen. The Signal API gets the new list (it needs the user handle of a sign-in of this app run; after a reload it signals nothing). `PasskeyApiService.deletePasskey`, new fields `current`, `fullPermissionsAt`, `deviceNames`.
- **"Mis correos"** (menu): the emails of the account, the badge "Recibe los avisos", add an email (email, then the code, with `app-otp-input`), use one for the notices, remove with confirmation. Errors `email_in_use`, `notices_email` and the code errors. A 404 to the list (an older service) hides the entry. `AccountEmailsService`.
- **Lock notice** for any 403 `passkey_locked` (devices, keys, emails): "Aún no puedes quitar otras llaves" / "Añadiste esta llave hace menos de 7 días. Hazlo desde tu otra llave o espera al dd/mm/aaaa." / "Entendido". The title follows what was tried. Nothing is removed from the screen (`PasskeyLockAlertService`).
- **Fields of the credential card per type (optional)**: the tenant's `theme.json` can have `cardFields`, a map from credential type to the ordered claim names shown on the card. A claim name is the last segment of the claim path in the issuer metadata, or the whole path with dots. Without the block, for a type that is not in it, or when no named claim exists in the credential, the card shows the first 3 claims as before. A block with the wrong shape is ignored (`ThemeService.cardFieldsFor`). Example for the tenant's `theme.json`:

  ```json
  "cardFields": { "DoctorID": ["fullName", "collegeName", "membershipNumber"] }
  ```

- **"No he sido yo" says what was undone**: the text follows `undone` of the answer (`PASSKEY`, `EMAIL`, `DEVICE`). When the service does not say it (an older one answers 204) or says a kind this version does not know, the page says "Hemos recibido tu aviso." instead of "Hecho", so it never claims a change that may not have been undone (`wallet-access.not-me.done-unknown`, es, ca and en).
- Texts in es, ca and en: `wallet-access.ticket-return.*`, `wallet-access.create-passkey.{ticket-subtitle,other-key-notice,help-link}`, `wallet-access.errors.key-already-here`, `passkeys.*`, `account-emails.*`, `passkey-lock.*`, `menu.passkeys`, `menu.emails`.

### Removed (copy of the credential and account of the wallet)

- **The "Otras sesiones" screen**, for every tenant: the step after adding a key to an account that had one ("Has añadido una llave de acceso", close the other sessions) is gone, and so are `RemoteAuthService.endOtherSessions()` and the keys `wallet-access.other-sessions.*`. The service endpoint stays. Other sessions are closed from "Dispositivos"; the service now sends the email about the new key at once, and the 7-day lock protects the other keys.

## [3.24.0] - 2026-12-22

### Changed (hotfix/cgcom-ux-improvements, pending client approval)

- **A shorter passkey tour (UX CGCOM, 16/12/2026)**: each of the 4 screens has one short line and no title, and the tour plays once in 12 s (3 s a screen, was 7 s). The Windows screen loses its two extra lines. "Anterior" and "Siguiente" give way to the dots, which are buttons: a dot shows its screen and stops the play. "¿No usas Windows?" / "¿No usas un Mac?" plays the tour of the other system from the start, also after the play ended or a dot stopped it (not with reduced motion). "Entendido" closes it. The caption is not read aloud while it plays. The link says "¿Cómo es? Míralo en 12 s". Keys `step-*-title`, `windows-pin`, `windows-alt`, `previous` and `next` removed, `go-to` added (es, ca, en).
- **The share confirmation says the passkey will be asked**: with passkey custody, signing the presentation asks for the passkey, and the system window only says "Sign in" (WebAuthn lets no site set its text). The confirmation now says it before the click: "Te pediremos … para firmarlo", with the unlock of this equipment (Touch ID or the Mac password, Windows Hello, or fingerprint, face or PIN). Only key storages that ask for a passkey (`KeyStorageProvider.asksForPasskey`) add it. Keys `passkey-unlock.*`, `vc-selector.share-message-passkey` and `choose-message-passkey` added (es, ca, en). A text in the waiting screen was tried and dropped: the system window covers it at once, so nobody can read it.
- **"Abre tu cartera": each link on the line of its question** ("¿No tienes aquí tu llave de acceso? Entrar con mi email"), as in the design canvas. A narrow screen wraps the link under its question.
- **The activity detail scrolls again**: "Acreditación presentada" cut the list of shared attributes on a laptop screen. The component host forced `display: block` and overrode Ionic's `.ion-page` layout, so `ion-content` had no height to scroll in.
- **Darker dim behind every overlay**: `--ion-backdrop-opacity` is 0.5 for the whole wallet (Ionic's default was 0.32 on desktop). The offer panel, the presentation request and the other modals and alerts dim the page the same way.
- **The passkey tour matches what the browsers show** (checked with Edge on a Mac, 15/12/2026): step 2 is a generic window with a main button ("Crear" or "Create"), because Chrome and Edge open their own password manager first and Safari opens the system window. Step 3 says "Si te lo pide" before Touch ID, Windows Hello or the PIN. The QR tip says to go back and choose another option; Edge has no "Otras opciones" or "este ordenador". New keys `passkey-tour.browser-*`; `save-key`, `window-mac` and `window-other` removed (es, ca, en).
- **"Abre tu cartera" says less**: one action and two quiet links.
  - The subtitle is gone, because the button already says it. The button names the unlock of this equipment: "Entrar con Touch ID o contraseña" on a Mac (it cannot tell whether the Mac has Touch ID), "Entrar con Windows Hello" on Windows, the generic text elsewhere (`wallet-access.access.passkey-button-mac` / `-windows`).
  - In restricted mode the signup notice is no longer a card with the signup host: it is a prompt and a link ("¿Aún no tienes cartera?" / "Conseguir mi cartera"), as the email link above it. The email prompt is shorter ("¿No tienes aquí tu llave de acceso?"). Without a signup address, one line says the organisation will tell how to get it.
  - Keys `wallet-access.access.subtitle` and `restricted-text` removed (es, ca, en).
- **The offer panel dims the page behind it**: the credential offer panel opens with the Ionic backdrop (`showBackdrop: true`), as the presentation request does, so the eye goes to the credential. A tap outside still does not close it.
- **Creating the passkey: fewer screens, and a tour of the system window**: the hardest step of the doctor's journey (user test of 15/12/2026).
  - "Protege tu cartera" names the window of this equipment: Touch ID or the Mac password on a Mac, Windows Hello (PIN, fingerprint or face) on Windows, and the generic text elsewhere (`auth.passkey.setup-subtitle-mac` / `-windows`). The equipment comes from `proposeDevice()`, as `passkeyPlatform()`.
  - A link "¿Es la primera vez que creas una llave de acceso? Mira cómo es (30 s)" opens a 4-screen tour (`PasskeyTourComponent`): the button, the system window, the gesture and the result, drawn with theme tokens (not screenshots), for the detected equipment. "¿No usas un Mac?" / "¿No usas Windows?" switches it. It advances every 7 s and stops on the last screen; with reduced motion it does not advance on its own. It also says what to do when a phone QR code shows up. Keys `passkey-tour.*` (es, ca, en).
  - Registration hints put this device first: `WEBAUTHN_CREATE_HINTS` is now `client-device`, `hybrid`, `security-key`. With hybrid first, Chromium opened the phone QR picker and users did not know they had to go back. Not yet checked on Edge for Windows.
  - "Ponle nombre a este dispositivo" is no longer a screen: the device is registered on its own with the proposed name, under "Preparando tu cartera…" (`device-registration.preparing`). The name can be changed later in the device list. The form shows only when registering fails.
  - The notice "Solo tú puedes usar tu acreditación" after creating a passkey is gone from the access flow. On a first passkey nothing changes for the user; the warning that matters, when another passkey is created, stays (`attestations-warning`). The browser-mode sign-in keeps the notice.
  - Less on the screen: the subtitle is one line ("Entrarás con …"), the tour link is "¿Cómo es? Míralo en 30 s", and the shared-device tip is not shown when the user comes from the onboarding link, because the issuance portal already warned when "En este ordenador" was chosen.

- **A link opens the wallet in its own tab**: a tab opened on an offer, an onboarding ticket or another wallet link (for example from the issuance portal, "En este ordenador") takes the wallet over when another tab already has it open. The new tab sends `TAKEOVER`; the open tab stops its session work, releases the leader Web Lock and reloads on the wallet root, where it says "Tu cartera sigue en otra {{type}}" (`single-instance.title-moved` / `subtitle-moved`, es, ca, en). Before, the new tab handed the link to the open tab and showed only a text page, and a page cannot bring another tab to the front. If the open tab does not step down in 3 s, the hand-off works as before. A plain new tab and the election without Web Locks are unchanged.
- **The presentation screen is a request, not a list**: the bottom tab bar is hidden while it is shown and comes back when it is left. The page shows only who asks ("{{verifier}} te pide tu {{credential}}", or "… te pide una acreditación"), dimmed behind one consent alert that opens at once. One valid credential: "¿Compartir tu {{credential}}?" / "Vas a compartir tu {{credential}} con {{verifier}}." Several: "¿Qué acreditación compartes con {{verifier}}?" with one radio option each ("{{credential}} · holder · del {{date}}", so two copies of the same credential are told apart), the most recent checked. Buttons "Cancelar" and "Compartir con {{verifier}}". Cancelling answers the Verifier `error=access_denied` with the `state` (OpenID4VP 1.0 §8.5; PRD EUD-12 FR-08 and FR-13): in the same-device login the wallet follows the `redirect_uri` of the answer, so the holder is back in the application instead of a login that waits until it expires; without one (QR login), or when the Verifier refuses the answer, it goes back to the attestations with no error. The alert cannot be closed by tapping outside and closes with the page. Radio options in alerts now use the theme tokens (text colour, action colour), because Ionic painted them with the card surface and the tenant primary, which can be white. The card list and its scroll indicator are removed. No valid credential: unchanged, except that "Cancelar" also answers `access_denied`. The page stays cached between requests: each new request starts from a clean state, a consent of the previous request still open closes without cancelling the new one, and late answers of the previous request are ignored, so a second presentation in a row asks again. New keys `vc-selector.request-*`, `vc-selector.choose-title` and `vc-selector.issued-on`; unused `vc-selector.*` keys removed (es, ca, en).
- **Passkey notice only after creating a passkey**: every tenant with the `passkey-prf` key manager saw the notice again in each new tab, also when only signing in. It now shows once after a passkey is created and stays due on that browser until accepted.
- **One verb to share, and a reject title for any credential**: the presentation confirmation asks "¿Compartir tu {{credential}}?" (key `vc-selector.share-title`; `confirmation.header` removed) and the offer panel "¿Rechazar tu {{name}}?", which works for names of any gender.

- **Say what is shared, with whom, and how to sign in (synthetic user test)**: the passkey sign-in button reads "Entrar con huella, cara o PIN" (es, ca, en; creation button unchanged). The presentation confirmation names the verifier (`client_metadata.client_name`) and the credential: message "Vas a compartir tu {{credential}} con {{verifier}}." and button "Compartir con {{verifier}}"; fallbacks "esta plataforma", "acreditación" and "Compartir" (`vc-selector.share-*`). The shared claims are not listed: the screen only shows the card fields.

- **Same-device return of a presentation (OpenID4VP 1.0 §8.2, HAIP 1.0 §5.1)**: if the Verifier answers the Authorization Response with a `redirect_uri` (absolute https, same origin as the `response_uri`), the whole tab goes there. A `redirect_uri` that cannot be followed (not https, another origin or not a URL) is an error and not "Listo": the presentation is still logged and the holder reads that the data was shared but the wallet could not go back to the page that asked for it (`errors.verifier-redirect-refused`). `resolveVerifierRedirect` answers `follow`, `none` or `refused`. Without it (QR scanned on another device) the wallet shows a "Listo" screen with a button to the attestations instead of a toast. A presentation request (`/protocol/callback?authorization_request=...`) is now handled in the tab where it arrives, with or without another wallet tab open; offers and onboarding links still go to the leader tab. The activity log writes under a Web Lock so two tabs do not lose entries. Texts in es, ca and en (`presentation-done.*`).

- **Plain language for the doctor's journey (UX review CGCOM)**: Spanish, Catalan and English texts follow one glossary. "Cartera" (never "wallet" or "EUDI Wallet") in Spanish, "llave de acceso" (Catalan "clau d'accés") next to what the user does (fingerprint, face or device PIN) instead of "passkey", and "acreditación" instead of "atestación" or "credencial". The offer panel and the pending-offer banner use the credential type name (`{{name}}`). Short sentences, "código de 6 cifras" and "código QR" as separate words, "comprobar" instead of "verificar", "quitar el acceso" instead of "revocar". Shared computer tip: it is safe when each person has their own user; the risk is a shared user.

- **Credential offer panel (UX review CGCOM, point 1)**: no visible countdown; the holder has 10 minutes to decide (`DECISION_WINDOW_MS`, below the issuer's 15-minute access token, needed to notify the decision). The X only closes the panel: the offer stays pending, with a "Revisar" banner on the attestations list that reopens it until the deadline and says until when ("Disponible hasta las {{time}}.", in the 12 or 24 hour format of the language); after it, the same outcome as a timeout (`credential_failure`). One offer stays pending at a time: deciding another offer keeps it, closing another one replaces it and notifies `credential_failure` ("Replaced by a newer offer") to its issuer, and leaving the attestations page, for example on sign-out, does the same ("Offer left without a decision") and stops the timer. The panel takes its window from the same `DECISION_WINDOW_MS` (`credential-offer.constants.ts`). The primary action is "Guardar en mi wallet"; rejecting is "No son mis datos" and asks for confirmation before notifying `credential_deleted`. Values `true`/`false` read as "Sí"/"No" and empty values as "No consta"; the format badge (SD-JWT) is gone. Texts in es, ca and en (`confirmation.offer.*`, `credentials.pending-offer.*`).

- **Link that no longer works (UX review CGCOM, point 3)**: the invalid onboarding link says that each link works once and expires, and to open it again from the page where it was obtained, instead of "Pide uno nuevo a quien te lo dio".

- **Passkey notice (UX review CGCOM, point 4)**: the notice after creating the passkey says, in plain words, that the attestation goes with the passkey: it works on every device that has it (for example a passkey synced in an Apple or Google account) and another passkey means obtaining it again; no "tenant" or "passkey+prf". Only texts change: the tenant branding (colours, icons, buttons) stays as before.

## [3.23.1] - 2026-12-17

### Added (EUD-334, version 3.23.0)

- **Device registration after the session (EUD-15)**: once a session is opened (passkey, email recovery or onboarding ticket), the Wallet App binds it to the device it remembers for the account (`PUT /wallet-instances/current`, IndexedDB store `wallet-instance` keyed by the account `sub`, never the email) with no step for the user. Without a remembered device, or with a revoked or unknown one (forgotten then), it shows the new route `/registrar-dispositivo` ("Registrar este dispositivo") with a proposed name (equipment and browser, or "App instalada" for the installed PWA; editable, 1 to 50 characters without control, format or separator characters, the rule of the Wallet Unit Service, counted in characters (code points) like the service; the field does not cut by UTF-16 units, the counter and Continue apply the limit) and registers it on Continue, then asks once for persistent storage (`navigator.storage.persist()`).
  - Nothing of the wallet runs before: the attestations of the session are loaded only once it is bound, and a guard on `/tabs`, `/protocol/callback` and `/passkey-prf-onboarding` sends a session without device to the registration first, keeping the saved offer or presentation request to resume it afterwards. Leaving the screen keeps the session without a device: the screen comes back on the next entry.
  - A 403 `instance_required` on any call binds the session again once and retries it; without an active device it goes to the registration. Never on the device routes themselves, and a token without `sub` never loops between the registration and the access screen.
  - A temporary failure of the binding (no network, 5xx, 408, 429) shows the wallet with scanning disabled (Scan tab and the empty-list button) and binds again in the background with exponential backoff and jitter (5 s up to 60 s); once bound, the attestations load and an offer or presentation request opened meanwhile (scan, protocol callback, offer and request links) resumes (EUD-15 design §2.2). The local copy of the attestations is kept meanwhile. Any other answer, or an error that is not an HTTP answer, is final for the session: the attestation actions stay disabled and it is not retried.
  - A session opened by another tab for an account without a device here drops the previous account's attestations and goes to "Registrar este dispositivo".
  - Registrations of the same account are serialized across tabs: the tab that waited first binds to the device the other tab has just registered. If that binding fails for any reason other than `instance_not_found` / `instance_revoked` (no network, 5xx, 429...), "Registrar este dispositivo" shows the error and registers nothing, instead of registering a second device that would orphan the first and send another new-device email.
- **"Dispositivos" over the Wallet Instances (EUD-15)**: the active devices of the account with their type icon, name, registration date and last use ("ahora" for this one), the current one first and marked "Este dispositivo", then by last use; loading placeholders and an error with Retry. The [...] menu renames (dialog with the character counter, Guardar disabled while the name is not valid, open on a failure) and revokes after a confirmation that says the attestations and passkeys do not change, with "Revocando" and a wait indicator on its button while it runs (EUD-15 wireframes); revoking this device warns that the session ends, forgets it and goes to the access screen. "Volver" goes back to Ajustes (`/tabs/settings`, wireframe "Dispositivos").
- **Language of the emails (EUD-8 AD-10)**: every call to the Wallet Unit Service carries `Accept-Language` with the active language of the Wallet App (es, ca or en).
- Texts in Spanish, Catalan and English (`device-registration.*`, `devices.*`).

### Changed (EUD-334)

- **Crear passkey no longer asks for the device name** (EUD-8 prd 1.4.0): the name is the device's, in its own step. `PasskeyApiService` only lists the passkeys (Signal API): renaming, deleting a passkey and ending its sessions are gone with their routes (EUD-15 AD-4).

### Fixed (EUD-334, QA review)

- **The icon of "Registrar este dispositivo" is visible in the light theme**: it used the tenant primary (`--ion-color-primary`), white in cgcom; it now uses the action color.
- **The device name field never holds more than 50 characters**: in "Registrar este dispositivo" and in "Renombrar dispositivo", what is typed or pasted beyond the 50 characters is dropped (by code points, so an emoji is never split; still no HTML `maxlength`, which counts UTF-16 units).
- **The menu and dialogs of "Dispositivos" have the wallet's look in both themes**: the [...] menu is a popover like the main menu (the Ionic action sheet drew white text on white in the light theme), and "Renombrar dispositivo" and "Revocar" are wallet modals (the shared `ConfirmModalComponent` and the new `RenameDeviceModalComponent`) instead of Ionic alerts. They keep the behaviour of the wireframes: counter under the field, Guardar disabled while the name is not valid, "Revocando" with a wait indicator, the dialog open with a message on a failure. `ConfirmModalComponent` gains optional `titleParams`, an async `action` with `busyKey` / `errorKey`, a danger icon, and its primary button uses the action color instead of the tenant primary (a white button on the white modal in cgcom).
- **"Revisar mis dispositivos" of the "Nuevo dispositivo" email opens "Dispositivos" when the wallet is already open in another tab**: the new tab used to hand any non-offer link to the open one, which ignored it. `/tabs/devices` is now handed over like the onboarding links: the open wallet shows "Dispositivos", or keeps it for after login, and the new tab says it went on there. In a single tab the destination was already kept through login and device registration.

### Fixed (EUD-392, version 3.23.1)

- **Migrated (legacy) credentials are shown like the current ones**: a credential with an old type name (`LEARCredentialEmployee`, `LEARCredentialMachine`, `gx:LabelCredential`) takes its name, card fields and detail sections from the newest W3C version of its type that the issuer publishes, and shares its entry in the type filter. Before, it depended on the old versions enabled in the tenant: `dome` showed "LEAR Credential Employee (DOME v2)", and `dome-dev2` the raw type with no detail sections.
- **Mandator email of the oldest credentials**: `emailAddress` is read as `email`.
- **Compliant credentials of a label**: the detail shows each one with its ID, type and digest SRI. They were drawn as powers: only the digest was shown, overlapping its name. A claim whose list is empty is no longer shown as an empty field.

### Tests (EUD-334)

- Unit tests for `WalletInstanceService`, the device proposal, the device guards, `RegisterDevicePage`, the new `DevicesPage`, the device state of `RemoteAuthService` and the interceptor (`instance_required` retry, `Accept-Language`).
- QA review: the 50-character cap of both name fields, `RenameDeviceModalComponent`, `DeviceMenuComponent`, `ConfirmModalComponent` (action, busy, error) and the hand-over of `/tabs/devices` between tabs.

## [3.22.0] - 2026-12-01

### Added

- **DOME DEV2 tenant (EUD-392)**: `dome-dev2` is a known tenant (`KNOWN_TENANTS`), so the wallet resolves it from `dome-dev2.stg.eudistack.net` and from the `wallet.dome-marketplace-dev2.org` entry of `custom-domain.json`.
- **Onboarding with a ticket (EUD-315)**: a system authorised by the tenant can hand a user an onboarding address `<wallet URL>/t#<ticket>` (the routes `/t` and `/not-me` under the base path where the Wallet App is served, `/wallet/` on the tenant hosts) (usually as a QR). The ticket and the "it was not me" token go in the fragment, which never reaches the server, and the wallet sends no `Referer` (`<meta name="referrer" content="no-referrer">`).
  - New public route `/t` (`OnboardingTicketPage`): reads the ticket from the fragment, removes it from the address bar and the history, checks passkey support (Requisitos no cumplidos otherwise, without redeeming), redeems it with `POST /auth/onboarding-tickets/redeem` and goes to Crear passkey without email, code or step texts (email without account or without passkeys), to Acceso with the notice "Ya tienes un wallet…" (account with passkeys), straight to the wallet (a session of the ticket's account is open) or to the new Ticket no válido screen (`invalid_ticket`). A session of another account is closed first. Temporary failures keep the ticket in memory and offer a retry.
  - Ticket no válido in a tab with a session: the access screen, where it lives, is out of reach of a signed-in tab, so the ticket page shows it itself, with "Back to wallet".
  - Ticket no válido says "This link is not valid or can no longer be used. Ask whoever gave it to you for a new one." (provisional): the service answers the same for any reason, and an expired or used ticket is not the only one (another tenant, malformed).
  - The offer that comes with the ticket is kept as the pending deep link `/tabs/credentials?credential_offer_uri=…` and resumed once the session is open; without an offer nothing is resumed.
  - The auth interceptor sends the session token to the redemption only when a session is open, and never renews nor retries it on a 401; the disavowal is public.
  - New public route `/not-me` (`NotMePage`, token in the fragment): the holder confirms or cancels "No he sido yo" from the new-account email; it calls `POST /auth/onboarding-tickets/disavowals` only on confirm, never starts a session, and shows the result or "Este enlace ya no es válido.".
  - With the Wallet App already open in another tab, the new tab of `/t#…` or `/not-me#…` hands the address, fragment included, to the open one through the same-origin `BroadcastChannel` (single active tab), which opens it with or without a session; the new tab removes the fragment, does not redeem the ticket and says it carried on in the other tab (provisional texts). After "it was not me" is confirmed in a tab with a session, one renewal tells whether that session was ended with the account: if so it is forgotten and "Sign in" leads to Access; a session of another account stays. Before, the open tab ignored these links and the ticket or token was lost.
- **Restricted onboarding mode (EUD-315)**: the wallet reads `onboarding_mode` and `signup_url` from `/.well-known/wallet-config-metadata` (absent = `open`, unknown = `restricted`, `signup_url` only as an http(s) URL; `open` when the metadata is unavailable).
  - In restricted mode Acceso changes the email prompt to "¿Ya tienes wallet y no tienes tu passkey aquí?" and adds the notice "¿Aún no tienes wallet?" with "Obtener mi wallet" to `signup_url` (no button without it).
  - A 403 `no_account` from `POST /auth/verify-email` shows the new Sin wallet screen with the masked email and the button to the signup address; the saved offer is discarded (and the screen says so) and the email forgotten.
- Texts in Spanish, English and Catalan (`wallet-access.ticket.*`, `invalid-ticket.*`, `no-wallet.*`, `not-me.*`, `access.ticket-has-wallet`, `access.restricted-*`).

### Fixed

- **The credentials watermark stays behind every block**: `.page-watermark` moves to `z-index: -1`, so the "No credential matches the filters." text is no longer hidden under it and new blocks no longer need their own `z-index` to stay above it.
- **Links use the app's action color instead of the tenant's brand color**: Ionic gave every link `--ion-color-primary`, which is the tenant's header color, so on tenants with a white brand (cgcom) the "support team" link of the error alerts, the one of the credentials load error and the links of the legal documents were white. On the dark error alert, links keep the message color.

### Tests

- Unit tests for the new pages, `OnboardingTicketService`, the interceptor routes, the metadata readers, `noAccountSignupUrl`, and regression tests that standard offers (scanner, `/protocol/callback?credential_offer_uri=`, pending deep link) keep working unchanged.

## [3.20.0] - 2026-11-11

### Added

- **On-demand synchronization (EUD-325)**: pulling the list down and the new sync button in the header synchronize with the Wallet Unit Service and check the status again. The list stays visible while it runs.
- **Time of the last synchronization** under the title ("Updated at …"), and "Updating…" while it runs.
- **Notices when the synchronization fails**: if the session opens without its attestations the list shows "We couldn't load your credentials" with a retry and no attestation of an earlier session; if a later one fails the list stays visible with a notice that it may be out of date and a retry.
- **Filters by type, issuer and status**, which combine, with "Clear filters" and a "no results" state. Unsigned attestations are only listed without a status filter.
- **Status that could not be checked**: when the status list of an issuer does not answer, the detail says so and shows the last known status.
- **Notice when an attestation cannot be deleted**: it stays in the local copy and the user is told to try again.
- **Specs** for the status check service, the filters, the synchronization state, the deletion during a synchronization and the access entry.

### Changed

- **The list waits for the synchronization on every way in** (passkey access, resume on reload and protocol link), not only with a protocol link.
- **The status check is a single service** (`CredentialStatusCheckService`) instead of logic inside the list page; it flags the attestations whose status list did not answer.
- **A synchronization no longer brings back an attestation deleted while it was running.**
- **The list no longer reads the local copy while the session attestations are loading or failed to load**, so the loading and error states are not replaced by an empty wallet.

## [3.19.0] - 2026-11-04

### Added

- **Passkey custody: the holder key is derived on the device on every signature (EUD-326)**: with `key_manager = passkey-prf` the Wallet App asks the Wallet Unit Service for the salt of the attestation, uses the passkey of the session with the PRF extension (user verification required), derives a non-extractable P-256 key with HKDF-SHA-256, signs the proof of possession or the presentation itself and drops the key. There is no cache: each signature uses the passkey once.
- **Public key check before presenting**: the derived public key is compared with the one the service stores for the attestation; if they differ the Wallet App does not sign and shows a notice (`errors.passkey-key-mismatch`, in English, Spanish and Catalan).
- **Public key sent when an attestation is stored**: the payload that saves the attestation carries `holder_public_jwk`, so the service can check it against the `cnf` of the attestation.
- **Specs** for the shared derivation, the holder key service, the salt API, the passkey and server key storage providers, and the OID4VP and OID4VCI changes.

### Changed

- **Server custody: the presentation finds the key by the `holder_key_id` of the chosen attestation** instead of going through all of them by `kid`.
- **P-256 derivation core shared** in `core/utils/p256-key-derivation.util.ts`, with a range check of the private scalar and zero-filling; the browser mode keeps its own salt and info.

### Removed

- **Encrypted-key model of the passkey custody**: wrap, unwrap, sign and memory services, their APIs, the 5-minute key cache and the calls to `/onboarding/*`, `/sign/*` and `/constraint-accepted`.
- **Calls to key endpoints the service does not have** (`GET` and `DELETE /keys/{id}`, `/keys/{id}/export`, `/keys/import`), and `exportKey`/`importKey` from the key storage SPI.

## [3.18.3] - 2026-11-06

### Fixed

- **Sign-up with Windows Hello on tenants with passkey custody**: Creating the passkey now also asks for the PRF, so Windows Hello confirms it and no second dialog opens. The PRF output is wiped and never sent to the service. Managers that do not confirm the PRF at creation still get the check with one use of the passkey.
- **Silent return after the PRF check**: Cancelling the check, or letting it time out, now says that the passkey was not registered and that the user can try again or save it somewhere else. Added the message in English, Spanish and Catalan.

## [3.18.2] - 2026-11-04

### Added

- **Install entry in Settings**: Settings shows "Install App" again while the app is not installed and the browser can install it. Chromium launches the native prompt; iOS and macOS Safari, which have no prompt, show the manual steps. On iOS in browser mode the steps warn that credentials stored in Safari do not carry over to the installed app. Added the warning in English, Spanish and Catalan.

### Fixed

- **Actions invisible on light tenant brands**: Text and outline buttons, links, icon badges and state borders on content surfaces no longer use the tenant primary color, which is white on CGCOM. They use the new brand-independent `--action-color` tokens, so the color of these elements changes on every tenant; the header, footer and filled buttons keep the brand color.
- **iOS install page theme**: The page follows the theme chosen in the app instead of the operating system's.
- **Dark titles on the dark theme**: The titles of the multi-device notice, the signing error and "Tenant not found" use `--text-primary`, so they stay readable.
- **Wallet usable in two tabs at once**: The leader tab is now elected with the Web Locks API, so a leader that is slow to answer can no longer end up with a second one. Browsers without Web Locks keep the previous election.

## [3.18.1] - 2026-10-27

### Added

- **Detailed OID4VCI error handling (RFC 7807 Problem Details)**: The wallet now recognizes and specifically handles machine-readable error types from the Issuer and EBW backends.
  - Introduced `ApiError` interface and parser to extract stable error identifiers (`type`) from RFC 7807 Problem Details responses.
  - New dedicated error classes: `CredentialOfferExpiredError` (HTTP 410), `CredentialOfferNotFoundError` (HTTP 404), and `CredentialAlreadyIssuedError`.
  - `credential_already_issued` tells the holder the credential is no longer available and how to proceed ("La credencial no se encuentra disponible. Solicite una nueva o contacte con soporte.", with the tenant support link), instead of claiming it is already in the wallet — the Issuer also returns it for a consumed offer, so the wallet cannot assume the credential was stored on this device.
  - Added specific English, Spanish, and Catalan translations for these scenarios (e.g., distinguishing between an expired offer and one already processed).
  - Updated `HttpErrorInterceptor` and the core error mapping logic to prioritize these specific backend signals over generic HTTP status codes when showing alerts.
- **Test coverage for error infrastructure**: Added unit and integration tests for `ApiError` parsing, `Oid4vciError` hierarchy, and the `CredentialOffer` service error paths. `jest.config.js` was updated to include these new components in coverage reports.

### Fixed

- **QR scanner only read codes from about 20 cm**: the scanner never asked the camera for a resolution, so browsers opened it at their 640×480 default and a QR on a screen (e.g. the verifier login) had to be very close to be decoded. The new `scanner-resolution.ts` patches zxing's `BrowserCodeReader.getUserMedia` so every scanner stream asks for at least 720 px per side and ideally 1920×1080; if the camera cannot reach the minimum (`OverconstrainedError`) it is requested again straight away without it, so the scanner opens with the best resolution available. Any other camera error (permission denied, camera in use, abort) is propagated unchanged and keeps being handled by `CameraService`. The resolution has to be set when the stream is opened: `[videoConstraints]` in `@zxing/ngx-scanner` 19 is only applied to an already open stream, after zxing has sized its capture canvas, so it cannot set the initial resolution nor the minimum-with-fallback logic. The patch lives on zxing's class rather than on `navigator.mediaDevices.getUserMedia` because iOS restored the browser method intermittently, falling back to 640×480. It applies to every `BrowserCodeReader` in the app (today only the QR scanner) and depends on `getUserMedia`, a private member of `@zxing/browser`: if it disappears the patch logs a warning and the camera keeps the browser default, and a spec fails, so it must be checked on every `@zxing/browser` upgrade. `tryHarder` is also enabled on the scanner. `@zxing/browser` (already installed through `@zxing/ngx-scanner`) is now a direct dependency since it is imported.

- **Unit test coverage**: `jest.config.js` only measured a hand-maintained list of 78 files, so files with passing tests were reported at 0%. `collectCoverageFrom` now mirrors `sonar.exclusions` and covers the whole source tree (overall 41% → 84%).
  - New specs: `did-key.utils`, `credential-parser.util`, `issuer-metadata-cache.service`, `credential-preview-builder.service`, `pre-authorized-token.service`, `passkey-prf-key-storage.service`.
  - Extended specs: `credential-display.service`, `credential-verification.service`, `theme.service`, `oid4vp.engine.service`, `vc-view.component`, `credential-confirmation-modal.component`, `credentials.page`.

- **Settings did not list the cameras until "Sin dispositivo" was pressed**: opening Settings never enumerated the cameras — `CameraService.availableDevices$` was only filled by the scanner flow or by changing the selector — so on a device that had never opened the camera the selector showed "Sin dispositivo" (or blank labels, since Chrome hides device names until the permission is granted) and the cameras only appeared after pressing it. Expanding the camera panel now calls the new `CameraService.loadCamerasForSelector()` when the list is empty or unlabelled:
  - With the camera permission already granted (Permissions API) it only enumerates devices, so the camera is never switched on and the browser's "camera in use" indicator does not appear.
  - Otherwise it asks for the permission once and then enumerates; a denied permission or an empty list is reported like in the scanner flow. If the Permissions API is unavailable it falls back to asking.
  - The stored camera is restored as the selected one when none is selected yet. Unlike `getCameraFlow()`, it does not probe the rear camera with `facingMode`, which would open the camera a second time.
  - Tests: `loadCamerasForSelector` in `camera.service.spec.ts` and the panel trigger in `settings.page.spec.ts`.
- **A camera already in use blocked the Scan page with an error modal**: when another application (e.g. a video call) was holding the camera, opening Scan showed the blocking "camera not readable" alert, which had to be dismissed before the manual code entry could be used. `CameraService` now treats it like a denied permission — a dismissible, non-blocking toast — so the page stays usable; the rest of the camera errors keep the blocking alert.
- **The three-dots menu stayed open after choosing an option**: Activity, Connected devices, Settings and About navigate through `routerLink`, which does not close the Ionic popover, so the dropdown and its grey backdrop remained on top of the destination screen. `MenuComponent` now dismisses the popover as soon as any navigation starts (mouse or keyboard); a dismiss on an already closed popover (e.g. after *Log out*) is ignored.
- Tests: new "closing the menu on navigation" cases in `menu.component.spec.ts`.
- **Duplicate error alerts during credential activation**: `CredentialsPage` now avoids stacking generic "Failed QR" alerts when the underlying OID4VCI engine has already presented a specific, more informative error modal to the user.
- **iOS Safari install wizard was shown in server mode**: the wizard was always shown on iOS Safari before login, even when the credentials live in the backend and nothing is lost by signing up in Safari and installing the app later. It is now shown only in browser mode; in server mode the user goes straight to login/register, `/ios-install` redirects to `/`, and "Continue in browser" no longer asks for confirmation.
- The decision is centralized in `IosInstallService.shouldShowInstallWizard()`, shared by `iosInstallGuard` and `authLandingGuard` (now exported from `ios-install.guard.ts`).
- **Wrong wizard texts**: "Why is this necessary?" now explains the real browser-mode reason (Safari deletes the data of a website not opened for 7 days; the installed app does not), instead of claiming that all data would be lost. The subtitles now state that on iOS links and QR codes from the camera or email always open in Safari, never in the installed app. Updated in es/en/ca.
- Tests: updated the guard, service, onboarding page and routing specs to cover both wallet modes.

- **I-04 — logging in to the Issuer with a revoked credential showed "We couldn't send the login response"**: when the verifier rejects the presentation with HTTP 403 `credential_revoked`, the wallet now shows a dedicated message (`errors.credential-revoked`, en/es/ca) instead of the generic `errors.verifier-post-failed`. Any other failure of that POST keeps the generic message. New helper `isCredentialRevokedResponse` (`http-error-message.ts`) with unit tests.

- **About: legal documents still showed the connection error on DEV/PRO (S3 + CloudFront)**: a document that is not published is answered with **HTTP 403** by S3/CloudFront (no `ListBucket` permission ⇒ a missing key is indistinguishable from a forbidden one), not with the 404 nginx gives locally, so `LegalContentService` classified it as `unavailable` and the page kept showing "Check your connection" with a useless Retry. 403 is now treated like 404 for same-origin legal assets: single fallback to `es`, then `not-found` (truthful "not available yet — managed by EUDIStack" message, no Retry).

- **Activity: the "Presented to" name was a technical identifier instead of a friendly name**: presentations were logged with the verifier's `client_id` (e.g. `x509_hash:…`, a `did:` or a URL), which is meaningless to the user. The activity history, the detail view and the CSV export now show the verifier's name.
- The name is the verifier's `client_name` (localized as in the consent screen); when it is missing, the hostname of the verifier's response URI is used instead of the technical `client_id`.
- The stored name is capped at 30 characters, and the subtitle in the activity list is truncated with an ellipsis on a single line.
- Entries already stored are not migrated; the `details` field and the activity API contract are unchanged.
- Tests: new `resolveCounterpartyName` cases in `activity-format.util.spec.ts`, and updated `oid4vp.engine.service.spec.ts` and `vc-selector.page.spec.ts`.

- **#1061961 — "Cerrar sesiones" removed from the other devices in "Dispositivos conectados"**: each card under "Otros dispositivos" with live sessions offered a "Cerrar sesiones" action next to *Renombrar* and *Eliminar dispositivo*. It is no longer shown; the page's `revokeSessions()` handler and the `devices.close-sessions` i18n key (es/en/ca) are removed with it. `PasskeyApiService.revokeSessions()` and the EBW `revoke-sessions` endpoint are left untouched. "Última actividad" now reflects real device activity thanks to the matching `eudistack-core-wallet-ebw` fix; no change is needed here.

- **About: misleading error on Privacy policy / Legal notice / Terms of service, and no SBOM links in Open-Source licences**: the legal documents are fetched from `assets/legal/<lang>/<docId>.html`, but those files were never shipped. Two things made the failure invisible or wrong: (1) nginx/CloudFront answer a missing file with the SPA `index.html` and HTTP 200, so the request never failed and the panel rendered the app shell; (2) when a request did fail, the page always showed "Check your connection and try again" with a Retry that could never succeed, and nothing said who manages the documentation. `LegalContentService` now treats the SPA `index.html` as a missing document (falls back to `es`, then reports `not-found`), and a document that is not published shows a truthful "not available yet — managed by EUDIStack" message with the support email and no Retry; Retry remains only for timeouts and network failures. The Open-Source licences panel now links the published frontend and backend SBOMs (`SBOM_FRONTEND_URL` / `SBOM_BACKEND_URL` in `support.constants.ts`, pointing at each repo's latest GitHub release), also when the dependency list fails to load. New i18n keys `about.legal-document.not-published-*` and `about.oss-licenses.sbom-*` (es/ca/en). The legal HTML itself still has to be provided by Legal/DPO: once `src/assets/legal/{es,en,ca}/<docId>.html` ships in a release, the message disappears on its own.

- **The activity history CSV declared a "Details" column that was always empty**: the exported file had five columns in the header but the fifth never carried data, because no activity flow fills `details`. The export now has four columns (type, credential, counterparty and date), the same in the header and in every row.
- Removed the now unused `activity.csv-header-details` i18n key (es/ca/en).
- The `details` field itself is unchanged in the data model and in the API.
- Tests: updated `activity-export.service.spec.ts` and `activity.page.spec.ts`, with a new check that the header and every row have the same number of columns.

- **The PIN modal for credentials issued with pre-authorization had no way to submit the code except pressing Enter**: the modal only offered *Cancel*, so on mobile keyboards without an Enter key the user could not continue. It now has a primary **Validate** button, enabled once the whole PIN is typed, in addition to Enter.
- On narrow screens the buttons are stacked at full width.
- New i18n key `confirmation.validate` (es/ca/en).
- Tests: new `tx-code-modal.component.spec.ts`, now part of the coverage report.

- **Cancelling the OS passkey prompt showed a raw browser error ("The operation either timed out or was not allowed…")**: when the user pressed *Cancel* on the native passkey dialog (e.g. Windows Hello), the browser rejects with a `NotAllowedError` `DOMException` — it does not resolve `null` — and `LoginPage` displayed its English, technical `message` as an error. Every WebAuthn ceremony now goes through a single entry point, `runPasskeyCeremony()`, that turns whatever the browser rejects with into a classified `PasskeyError` (`passkey_cancelled`, `passkey_timeout`, `passkey_not_found`, `passkey_already_registered`, `passkey_not_supported`, `passkey_security`, `passkey_failed`), so no raw `DOMException` text reaches the user.
- Login: a cancel or timeout is treated as an expected outcome — a neutral notice in an `<output>` live region ("Has cancelado el inicio de sesión con Passkey. Puedes intentarlo nuevamente cuando lo desees." / "La operación ha expirado. Inténtalo nuevamente."), not logged with `console.error`, and the button stays enabled to retry. Real failures are logged and shown with a translated message.
- Browsers report cancel and timeout with the same `NotAllowedError` on purpose (WebAuthn privacy), so a timeout is inferred when the ceremony ran for the `timeout` it was given (60 s assertion, 120 s creation, 2 s margin). Ceremonies without a `timeout` (PRF signing) cannot tell them apart and report a cancel.
- A missing local passkey is now a typed `passkey_not_found` ("No hay ninguna passkey registrada en este dispositivo.") instead of an untyped `Error('No passkey found')` that fell into the generic failure message.
- `PrfClientService` (hybrid key manager) now uses the same entry point as login and PRF signing. Its `hybrid.error.*` translation keys did not exist in any locale, so cancelling the biometric prompt on a hybrid tenant showed the literal key "hybrid.error.assertionFailed"; cancel, timeout and `SecurityError` are now classified like everywhere else. "Authenticator answered without PRF output" is identified by the `prf_unavailable` code (instead of comparing a translation key) and shows `errors.prf-unsupported`.
- The default cancel text is context-neutral ("Has cancelado la verificación con passkey…"), since the same assertion backs issuance and presentation signing; only the login uses the sign-in wording. The OID4VCI and OID4VP engines no longer show an error alert when the user cancels the passkey prompt (same as `user_cancelled`); timeouts and real failures are still shown.
- New i18n keys under `auth.errors.passkey-*` (es/en/ca). Tests: `PasskeyError.spec.ts` (classification and `runPasskeyCeremony`), `passkey-prf.service.spec.ts`, `prf-client.service.spec.ts`, `hybrid-key-enrollment.service.spec.ts`, both engine specs and `login.page.spec.ts` (success, cancel without error log, retry, timeout, real failure, no raw text, missing passkey, notice rendering).

- **Credential powers were shown untranslated, ignoring the wallet language**: the function and actions of each power (e.g. `Onboarding`, `Execute`) were rendered exactly as issued, in the credential detail and in the acceptance modal, even though the `vc-fields.power.*` translations already existed in English, Spanish and Catalan. `CredentialDisplayService` now translates them into the language selected in the wallet.
- Functions or actions without a translation, and the power domain, are shown as issued by the issuer.
- Power actions are now kept as a list instead of being split from a comma-joined string, so a translation containing a comma is not broken into several actions.
- Added the missing translations for the system administrator power (`System` / `Administration`) in English, Spanish and Catalan.

- **SonarCloud quality gate failing on `main` (new-code reliability rating C)**: floating promises flagged by `typescript:S9383` are now either explicitly fire-and-forget (`void` on router navigations, haptics and `StorageService.set`) or get a rejection handler (`bootstrapApplication`, `SettingsPage` language load — falls back to the current/default language, `ToastServiceHandler.showToast`). Also cleared the new-code smells: parallel eviction in `UiTranslationCacheService.evictBeyondLimit()`, `replaceAll()` in `compareCredentialIds()` (`tsconfig` `lib` gains `es2021.string`), an unused import in `LoginPage` and a `TODO` marker in the Activity page. The sequential chunk loop in `BrowserTranslatorEngineAdapter` is kept on purpose (bounded concurrency + progress) and annotated `NOSONAR`.
- **Generic "Algo ha salido mal" modal after logging in, opening Actividad or saving a credential although the operation succeeded (W-10)**: those screens trigger background calls to the wallet's own backend that the user never started directly — activity history sync after login (`GET /api/v1/activity`), the Actividad list, the activity append after saving/deleting a credential (`POST /api/v1/activity`) and the credential lifecycle status persistence (`PATCH /api/v1/credentials/{id}/status`). Their callers already treat them as best-effort (local cache stays authoritative), but `HttpErrorInterceptor` still turned any failure into the generic error modal on top of a flow that had worked. They are now handled silently. In addition, for errors that do reach the user, the fallback message now describes the HTTP status (`defaultHttpToTranslationKey`: network, invalid request, not authorized, not found, server error) instead of always showing the generic text: `eudistack-core-wallet-ebw` answers with RFC 7807 ProblemDetails (`detail`, no `message`), so the backend text practically never matched a known message. `ToastServiceHandler.showErrorAlert()` takes an optional fallback key for this.
- **Generic error message on 410 Gone responses**: When a credential offer refresh was rejected by the backend with an HTTP 410 (Gone) because the offer was no longer in DRAFT state, the UI displayed a generic "An unknown error occurred" message. Now maps HTTP 410 to a dedicated `errors.credential-offer-already-processed` translation key across English, Spanish, and Catalan locales. The `HttpErrorInterceptor` and `defaultHttpToTranslationKey` helper were updated to handle this status specifically, and comprehensive unit tests were added to ensure correct mapping and alert behavior.
- **Invisible text caret on the device-name and email inputs during passkey device registration**: `.auth-input` (`login.page.scss`) set `--highlight-color: transparent`, which Ionic's `ion-input` consumes internally as `caret-color: var(--highlight-color)` on `.has-focus` — so the caret vanished while typing on both the email and device-name steps, with no visual indication of where text was being entered. The theme already defines `--ui-caret` for this exact purpose (used correctly by `otp-input.component.ts`) but `.auth-input` never wired it up. Now sets `--highlight-color: var(--ui-caret)`.

- **#1061173 — an expired OTP forced the user back to the email step**: on a 401 from `verify-email` the login page showed the backend's raw English message and left any resend cooldown running, so going back and re-typing the email was the only obvious way out. EBW now answers `expired_code` for an expired OTP; the page stays on the code step with the same email, clears the typed code, drops the residual cooldown so **Reenviar** is available at once, disables *Continuar* and shows a translated "El código ha caducado" message (new `codeExpired` signal, reset on resend, send and back). A wrong code (`invalid_code`) now shows a translated message too, and a 429 on verify (attempts exhausted) also releases the resend cooldown, since that code can no longer succeed. New i18n keys `auth.errors.otp-expired`, `auth.errors.otp-invalid` and `auth.register.code-expired-prompt` (es/ca/en).

- **W-17 — a 429 on the email code asked for a new code that could not be requested**: `LoginPage` showed "Demasiados intentos incorrectos. Por favor, solicita un nuevo código" for every 429 from `verify-email`, but EBW answers 429 for two different reasons. Only `too_many_attempts` (this code used up its 5 attempts) is fixed by a new code. The other one is the per-email/IP rate limit (`EmailRateLimiter` / `RateLimitWebFilter`, ProblemDetail + `Retry-After`, e.g. 10 verifications per hour): a new code is rejected too, even when typed correctly, and *Reenviar* then hit its own 429 and showed a one-hour countdown, contradicting the message. Now:
  - `too_many_attempts`: the message still asks for a new code, *Reenviar* is available at once, the typed code is cleared and *Continuar* stays disabled until a new code is sent, so the exhausted code can no longer be re-submitted and eat the per-email verify budget.
  - Rate limit: the message asks the user to wait for the countdown (`auth.errors.too-many-attempts-wait`), the countdown follows `Retry-After` ("Podrás solicitar un nuevo código en mm:ss", `auth.register.new-code-in`), and *Reenviar* and *Continuar* stay disabled until it ends.
  - The code's status is a single `codeState` signal (`active` / `expired` / `exhausted`, replacing the `codeExpired` boolean), and *Continuar* and `verifyCode()` share one `canSubmitCode` gate, so a code typed after it expired is no longer auto-submitted by the OTP input either. While the code can't be checked, typing doesn't clear the message explaining why.
  - A 429 (send/resend or verify) is now kept as a `Retry-After` deadline for that email, independent of the visual countdown: going *Atrás* or leaving the page no longer re-enables *Enviar código* for an email the server is still rejecting, while typing a different email lifts it, so the user can always go back and try another one. The countdown is computed from the deadline, so it also stays exact when the tab was throttled in the background. A send/resend 429 only blocks sending; *Continuar* stays usable for the code already received.
  - `Retry-After` is readable by the PWA because it calls EBW on its own origin (`server_url` is empty: `/business-wallet/api/*` is routed by nginx locally and by CloudFront in DEV/PRO), so no `Access-Control-Expose-Headers` is needed.
  - When the rate limit's countdown reaches zero, its message (send/resend or verify) is cleared, so "wait for the countdown to end" no longer stays on screen with no countdown left. A message shown later for something else is kept.
  - New i18n keys `auth.errors.too-many-attempts-wait`, `auth.register.new-code-in` and `auth.register.code-exhausted-prompt` (es/ca/en).
  - Known limitation: the countdown is only as accurate as EBW's `Retry-After`, which is always the full rate-limit window (1 hour) rather than the time actually left. The user may be asked to wait longer than needed, and the countdown restarts from 1 hour if they reload and try again. The fix belongs in EBW (return the remaining time); the PWA needs no change for it. Registered in `eudistack-platform-dev/docs/_shared/reference/tech-debt-register.md`.

- **A credential lacking the power a relying party actually required could still be offered as selectable**: DCQL queries were only ever matched against credential type/`vct`, so any credential of the right type showed up regardless of what the relying party's `claims` constraints declared — the wallet ignored that field entirely. `CredentialCacheService` now evaluates `claims` against the candidate credential (walking `path`, matching `values`, with a `"*"` segment meaning "any element of this array satisfies the rest of the path"). Claims that share the same array position are required to be satisfied by the SAME element, not by two different, unrelated ones — otherwise a credential holding two separate powers could look like it held both together. A credential query with no `claims` behaves exactly as before (type/`vct` match only), so this is fully backward compatible with relying parties that don't declare any.

- **Credential selector didn't make it obvious there was more than one candidate credential**: on small viewports a single tall card could fill the whole screen, hiding that the list continued below with no visual cue — a holder without technical curiosity could assume it was the only option. Added a text counter ("Hay N credenciales válidas para presentar") shown whenever more than one credential matches the request, plus a persistent scrollbar-style indicator (rendered in `ion-content`'s `fixed` slot) that stays visible while the list scrolls, since iOS Safari never renders a native, styleable scrollbar.
- **A device already linked to the account was sent back to email + OTP after its second logout, and "randomly" ~14 minutes after a passkey resume**: `RemoteAuthService.refreshAccessToken()` cached its in-flight request (`shareReplay({ refCount: true })`) and only cleared that cache from a `complete`/`error` hook on the observable it returned. `unlockWithPasskey()` and `ensureAccessToken()` consume it through `firstValueFrom()`, which unsubscribes right after the first value, so the hook never ran: the next refresh (the second passkey resume, or the scheduled refresh before the access token expires) re-subscribed to the stale request and re-sent the refresh token it had **already rotated**. `eudistack-core-wallet-ebw` correctly treats that as token reuse (`401 token_compromised`) and revokes every session of the device, and `clearState()` then dropped `wallet_refresh_token` — the only credential that lets a device resume with its passkey — so `LoginPage` fell back to the email step. The cache is now cleared with `finalize()` when the request itself settles, and `refCount: false` keeps a caller that leaves early from cancelling a rotation the server may already have applied. Related hardening:
- The refresh token is only dropped when the server rejects it (`isRefreshTokenRejected`: HTTP 400/401/403). A transient failure (offline, 5xx, 429) keeps it: the background/interceptor path does a soft logout back to the passkey screen, and `LoginPage.verifyPasskey()` stays on the passkey step with `errors.network-error` instead of asking for a new OTP. `authInterceptor` no longer forces a hard logout after a refresh that already ended the session.
- The refresh token is read from `localStorage` (source of truth) before each refresh, so an instance never presents a token another context already rotated.
- Tests: logout + re-entry with the local passkey three times in a row, scheduled refresh after a passkey resume, token rotated by another context, concurrent refresh coalescing, transient vs rejected refresh failures (`auth.service.spec.ts`, `auth.interceptor.spec.ts`, `login.page.spec.ts`).

- **Reopening the wallet after a version update could show the "install this app" screen again on an already-installed PWA**: `PwaInstallService.installDecision$` already treats `isStandalone` as authoritative, but that check runs again from scratch on the full-page reload `SwUpdateService` triggers once a new version activates (`VERSION_READY`) — a moment where display-mode detection is more likely to misread transiently, notably on macOS Safari "Add to Dock". `SwUpdateService` now marks the session as standalone (`PwaInstallService.markPreUpdateReload()`) right before that reload, and `PwaInstallService` trusts that one-shot marker on the very next boot alongside `isStandalone`/`navigator.standalone`, so an update never forces a reinstall prompt on a session that was already running as an installed app. `manifest.webmanifest` is now also part of the Angular Service Worker's precached "app" asset group, closing a related gap where it could be served stale across a version boundary.
  - The holder now sees a one-shot toast ("La aplicación se ha actualizado a la versión X.X.X") the first time the wallet reopens after such an update, never on a plain reopen with no pending update.
  - `manifest.webmanifest` now also declares an explicit `id`, so the browser has a stable identity to match an already-installed PWA against — without it, a plain browser tab could fail to recognize an existing install and offer the install screen again even though the app was already installed elsewhere.
- **Opening the wallet from an emailed "Open in Wallet" link while another tab was already open left the user on an unexplained screen**: the new tab forwarded the offer to the original tab and immediately showed a generic "sent / already open" message, without knowing what the original tab did with it and with a "Ctrl+Tab" hint that did not say where to continue. The new tab now waits for the original tab's answer and tells the user what happened: the credential is ready to approve in the wallet tab they already had open, or they need to sign in there first (the offer is applied after login). The copy names a "tab" or a "window" according to where the wallet is actually open, so a link opened in a browser tab no longer talks about a tab when the wallet lives in the installed PWA window. If the original tab does not answer, the previous message is kept.
  - The original tab now prefixes its title with "(1) Credencial pendiente" while it sits in the background with an offer the user has not seen yet, and restores it once the tab is shown, so it can be found among the open tabs.
  - Browsers do not let a page bring another tab to the front without user interaction, so the original tab cannot be focused automatically. Closing the new tab automatically was ruled out because it left the user without an explanation and without landing on the wallet. Focusing the tab would only be possible through a system notification, which needs the user's permission and is left as a separate decision.
- **Deep-link handling in `SingleInstanceService` was duplicated**: the "navigate if logged in, otherwise queue until login" logic lived separately in the `NAVIGATE` handler and in the `launchQueue` consumer, and the deep-link path prefixes were repeated in several places. Both entry points now share a single implementation and the prefixes live in `deep-link.constants.ts`. `SingleInstanceService` is now part of the coverage report.
- **An expired session showed the notice but did not redirect to login, leaving the user stuck in the app**: when the scheduled background refresh ran with no refresh token available (e.g. cleared from storage), `RemoteAuthService.refreshAccessToken()` failed before reaching any of its logout handling, so only the "session expired" notice was shown and the user stayed on the current screen. The session is now ended in that case, redirecting to login (or to registration when the device has no passkey), the same behaviour as when the server rejects the refresh token. Requests made without an active session are not redirected.
  - Tests: new `auth.service.session-expiry.spec.ts` covering the background refresh with a rejected token, with a server error and without a stored token, and the cases where no redirect must happen.
- **A request that was rejected again right after a successful token refresh sent the user back to email + OTP**: the refresh had just succeeded, but the resulting logout also dropped the still-valid device refresh token, so the passkey could no longer resume the session. That logout now keeps the refresh token (`forceLogout({ keepRefreshToken: true })`) and returns to the passkey screen; the email + OTP step is only needed when the token is missing or was rejected by the server.
- **Automatic translation failed on first use and could not be cancelled (Settings → Language)**: the whole activation (language-pack download plus translating the interface) shared a single 20 s timeout, so the first activation of a language over a slow connection ended in "Translation could not be prepared". The engine is now prepared separately with no timeout, and the translation itself only fails if it stalls.
  - A **Cancel** button is shown while the translation is being prepared, restoring the native language (and cancelling right after switching the interface language no longer puts back the texts of the previous one).
  - Automatic translation now always translates from English, whatever native language is shown (Chrome covers English far better than Catalan or Spanish), so the list of available languages no longer depends on the language selected and picking one that Chrome could not translate from the current language can no longer fail. The native language is untouched while the translation is on, so switching it off returns to the one the user had; credential vocabulary and verification results stay in the native language.
  - The language selector now lists the languages the tenant actually loads and marks the one really shown, instead of a fixed list that could show Catalan as selected while the interface was in English.
  - The saved automatic translation is restored at startup again even when its language is one the tenant does not load natively: the check ran before the tenant's languages were registered (initializers run concurrently), so such a language was mistaken for a native one and dropped until Settings was opened.
  - The language names in "Translate to" follow the language shown on screen (the translated one while the translation is on) instead of staying in the native language while the rest of the screen was translated.
  - A language the wallet ships but the tenant does not load (e.g. Catalan in a tenant that only enables English and Spanish) is now offered as an automatic translation target when the browser can translate it, instead of being missing from both the language cards and the translation list.
  - Applying the translation is no longer cut after a fixed 20 s: it only fails when it stalls (30 s without completing a batch), so a slow first activation of a heavy language no longer ends in an error that then works on retry.
  - The progress bar now fills once, from the language-pack download to applying the translation, with a text indicating each phase (it used to restart several times), and the name of the error behind a failed activation is recorded in telemetry.
  - Automatic translation and the three native languages (en/es/ca) are now mutually exclusive: picking a native language switches the translation off instead of leaving it applied on top of it (going back to Castellano used to bring back the previous automatic translation), and no native language is shown as selected while the translation is on.
  - The automatic translation control no longer sits inside its own nested box in the Language panel, but right below the native language options.

### Added

- **Install guidance for macOS Safari**: Safari fires no `beforeinstallprompt` on any platform, so the install screen never appeared on a Mac, and the manual guide at `/ios-install` is scoped to iOS devices by design (AC-008.6) — a Mac user had no way to install the wallet. The access screen now also shows on macOS Safari, where its primary button opens a modal with the manual "File → Add to Dock" steps instead of triggering a prompt that cannot exist; the screen keeps both options ("install" and "continue in browser") side by side, as on every other platform. Other browsers are untouched and keep the native prompt. The modal also notes that installing later may require signing in again.
- **Robust credential matching via base64url normalization**: introduced a comparison utility that accounts for encoding variations (such as padding or different character sets) in base64url-encoded credential IDs, preventing authentication failures and duplicate device registrations caused by strictly binary mismatches of semantically identical identifiers.
- **Core services test coverage**: implemented full unit test suites for `passkey-api.service`, `local-auth.service`, `url-resolver.service`, `credential-decision.service`, `issuer-notification.service`, and `passkey-prf.service`, achieving >98% line coverage for the core service layer. `jest.config.js` was updated to include these services in the coverage reports.
- **EUD-38 — CycloneDX inventory and license gate**: the repository generates its CycloneDX 1.6 inventory on every build, publishes it as an asset for each release (`sbom-v<version>.cdx.json`, verifying that the inventory version matches the artifact version) and evaluates each pull request against the list of allowed licenses (`.github/license-policy.json`, transcription of `conv-quality-security-gates.md` §16.1). The evaluator and its test suite live in `.github/scripts/`, without third-party dependencies and without depending on any other repository. Operating guide: `docs/_shared/guides/license-gate-and-sbom.md` in `eudistack-platform-dev`.
- **CI — Software Composition Analysis (SCA)**
  - **Trivy** added to `pr.yml`: `fs` scan of the repository root (reads `package-lock.json`), `HIGH,CRITICAL` severity, with vulnerability database cache, JSON report as an artifact and `config/trivy/.trivyignore` for documented accepted risks. Trivy's npm parser omits development dependencies by default, so the scan reflects what reaches the browser.
  - **`exit-code: 0` deliberately**: enters as a baseline, not yet as a gate. The production dependency tree drags HIGH advisories in `@angular/common`, `@angular/core` and `@angular/compiler`. A patch bump to `19.2.25` (last published 19.x) closes CVE-2026-50170 and CVE-2026-50171; the remaining six (CVE-2026-54266, 54267, 54268, 68945 and 69151) only have a fix in `20.3.25+`, `21.2.17+` or `22.x`, so cleaning the tree requires an Angular major upgrade. It will turn to `1` when that upgrade lands or when the accepted risks are listed in `.trivyignore`.
  - **CycloneDX SBOM** (`@cyclonedx/cyclonedx-npm@6.0.1`, spec 1.6, production dependencies only) generated in `ci-cd.yml`, published as an artifact with 90 days retention and attached to the GitHub Release as `sbom.cdx.json`.
  - **Dependabot**: update configuration for `npm` and `github-actions`. Having alerts activated is not enough — without a configuration file, the dependency graph was not producing alerts in this repository.
  - `config/trivy/**` added to `paths-ignore` in `ci-cd.yml`: changing the exclusion list is a policy change, not a deployment.

### Changed

- **The "session expired" notice is now informative instead of an error**: it was shown in the red error alert, which made an expected event look like a failure. It is still an alert that stays on screen until the user accepts it, but now uses an informative blue style (new `showInfoAlertByTranslateLabel`), both when the background refresh fails and when a request is rejected with an expired session.
- **CodeQL-compliant test domains**: replaced generic `example.com` and `test.com` domains in `url-resolver.service.spec.ts` with `.local` suffixes to prevent static analysis tools from flagging literal URL strings as unescaped regular expressions.
- **Fixed and reproducible inventory generation**: `@cyclonedx/cyclonedx-npm` becomes a `devDependency` with an exact version and is executed via `npm run sbom` after `npm ci`, instead of being downloaded with `npx --yes` at build time. Development components are kept marked in the inventory instead of being omitted: the gate already distinguishes by scope and only blocks what is distributed at runtime.

- **Environment label on non-production deployments (DEV / STG)**: `sandbox.dev.eudistack.net` and `sandbox.stg.eudistack.net` were installable under the same name and icon and showed nothing at runtime, so from a phone or the installed app there was no way to tell which environment the user was in. A new `EnvironmentService` derives the label from the hostname at runtime (`*.dev.eudistack.net` → `DEV`, `*.stg.eudistack.net` → `STG`, anything else — including PRO — gets no label), because the SPA bundle is built once and promoted STG → PRO, so the environment cannot be baked in at build time and tenant branding in `platform-assets` is shared across environments.
  - **Installed name**: the runtime-generated manifest now uses `<name> Wallet (DEV)` as `name` and `<name> DEV` as `short_name`, and `apple-mobile-web-app-title` carries the short form so iOS "Add to Home Screen" is labelled too. The browser tab title (`document.title`) is intentionally left unchanged.
  - **In-app badge**: a pill with the label in the header toolbar, visible on every route that shows the header (login, register, tabs…). It uses the header text colour (`--header-text`, falling back to `--primary-contrast-color`), so it follows the tenant theme instead of adding a new hue.
  - **Not covered**: the PWA icon is not differentiated (there is no per-environment icon source), and custom domains such as `dome-marketplace-*.org` get no label because they do not follow the `<tenant>.<env>.eudistack.net` convention.

### Fixed

- **QR scanner kept firing the "invalid QR" alert repeatedly while the camera stayed pointed at an unreadable code**: `zxing-scanner` decodes continuously and fires `scanSuccess` on every frame, and `BarcodeScannerComponent.onCodeResult()` forwarded each one straight through with no gate at all — so `ScanPage.qrCodeEmit()`'s `unsupported` branch re-triggered the error alert on every decode, stacking `ion-alert`s until the camera was moved away. A first attempt paused decoding via `scanner.scanStop()`/`scanStart()` on every result, but toggling the physical camera stream that fast raced with zxing's own decode loop — a frame already mid-flight when `scanStop()` ran could still resolve and fire another result — and after a few pause/resume cycles the camera visibly flickered and desynced, producing the very overlapping alerts it was meant to prevent. Replaced with a purely software gate: `BarcodeScannerComponent` now tracks whether the last result is still awaiting handling (`isAwaitingResultHandling`) and ignores any decode until the caller calls `resultHandled()`, plus a 3s dedupe window for repeats of the same content — the camera stream itself is never touched. `ScanPage` calls `resultHandled()` only once the error alert is dismissed. That dismissal was itself defeated by a second, independent bug in `ToastServiceHandler.showErrorAlertByTranslateLabel`: `map(async (translatedMessage) => { ...; await alert.onDidDismiss(); })` doesn't await the async callback — `map` just emits whatever the function *returns*, and an async function returns a pending Promise immediately — so the Observable actually completed right after the alert was created, not when it was dismissed. Replaced with `switchMap((translatedMessage) => from(this.presentErrorAlert(translatedMessage)))`, which genuinely waits for `present()` + `onDidDismiss()` before completing.

- **Hotfix — wallet degraded to browser mode on server tenants**: `HttpErrorInterceptor` resolved `AuthService` in a field initializer, and Angular builds the DI interceptor chain lazily on the first HTTP request — the wallet-discovery call fired from `APP_INITIALIZER`. `AUTH_SERVICE_PROVIDER` therefore ran `WalletDiscoveryService.mode()` before the snapshot existed, fell back to `environment.wallet_mode`, and pinned the root `AuthService` to `LocalAuthService` for the whole session: every own-backend request went out without `Authorization` and the resulting 401 forced a logout. Deterministic on every load, but only visible where the `WALLET_MODE` fallback disagreed with the tenant's real mode (dev: `browser` vs a `server` tenant). The interceptor now injects `Injector` and resolves `AuthService` at the point of use, and returns early on wallet-discovery errors so a failing well-known cannot resolve it either. Two regression tests cover both entry points.

- **A 429 while sending/resending the OTP code showed a duplicate generic error modal on top of the inline banner, and "Enviar código" stayed clickable with no cooldown**: `HttpErrorInterceptor` silenced toasts for auth endpoints via `pathname.startsWith('/api/v1/auth/')`, but `UrlResolverService.serverUrl()` falls back to `${origin}/business-wallet` in every real deployment (nginx routes the wallet's own backend under that prefix), so the actual request path is `/business-wallet/api/v1/auth/register` — a `startsWith` check never matched it outside unit tests, so the generic modal (`ToastServiceHandler.showErrorAlert`) fired alongside `LoginPage`'s own inline banner on every rate-limited send/resend. Changed to `pathname.includes('/api/v1/auth/')`, robust to any backend prefix. Separately, `sendCode()`/`resendCode()` cleared `loading` on a 429 with no cooldown, so the button was immediately clickable again despite the backend still rejecting the request — they now read the backend's `Retry-After` header (`RateLimitWebFilter`, `eudistack-core-wallet-ebw`) and start the existing resend-cooldown timer with that exact value (falling back to the default 180s if the header is ever missing), disabling "Enviar código" and showing a live "Reintentar en mm:ss" countdown until it can be clicked again. `resendCountdown()` now also formats hours, since a Retry-After cooldown can run well past the few minutes the format was originally sized for.

- **Inconsistent WebAuthn authenticator picker between Chrome and Edge on Windows during passkey login/registration**: with no explicit `hints` on `navigator.credentials.create()`/`.get()`, Chrome's account chooser surfaced every option (this device, phone/tablet via hybrid/QR, roaming security key) while Edge defaulted straight to the Windows Hello PIN prompt and never offered cross-device sign-in — the two browsers were reading different, undocumented heuristics off the same request. `hints` is a *descending preference order* (WebAuthn L3), not a filter, so a single shared array was wrong for every call site: `WEBAUTHN_CREATE_HINTS = ['hybrid', 'security-key', 'client-device']` is used on registration (`create()`, no `authenticatorAttachment`) to nudge Edge away from jumping straight to Windows Hello, while `WEBAUTHN_ASSERTION_HINTS = ['client-device']` is used on every assertion of an already-known local credential (`get()` with `allowCredentials`) — `LoginPage.authenticateLocally`, `PasskeyPrfService.evaluatePrf` (master key derivation), and `PrfClientService.detectPrfSupport`/`evaluateForWrap` (hybrid-keymanager) — so Chrome doesn't offer a phone/QR picker for a credential that lives on this device. Since `hints` is only advisory and Edge's native picker still isn't fully under the app's control, `LoginPage` also shows a dedicated hint (`auth.passkey.edge-windows-hint`, es/en/ca) on the exact Edge+Windows combination — but only on the registration screens (browser-mode create, device passkey setup), never on the verify-passkey/login screen, where the credential is already local and "open Chrome to use your phone" would be actively wrong advice. Tests: `passkey-prf.service.spec.ts` (`create` gets the hybrid-first hints, `get` gets the assertion-only hints), `login.page.spec.ts` (login `get()` never sends `hybrid` first; the Edge/Windows hint text is shown only for Edge+Windows on registration and never on the verify-passkey screen, even on that exact combination).

- **Device re-registration demanded again on a different-day login, non-deterministically — even on a device already linked to the account**: `resolvePasskeySetupStep()` forced `needsPasskeySetup = true` on the very first `listPasskeys()` failure, turning any transient network/5xx blip into a forced device re-registration indistinguishable from a genuinely unlinked device — now retries once before falling back. Neither login path told the backend which session its passkey belonged to: the "device already recognized" path never called the (already existing but unused) `POST /passkeys/{id}/confirm-session`, and `createPasskeyForDevice()` never sent its `refreshToken` on `POST /passkeys` either, so most sessions stayed unattributed and one device's refresh-token race could still knock out others (see the `eudistack-core-wallet-ebw` changelog for the matching backend fix). Attribution runs on both entry points now, including the different-day resume path (`ionViewWillEnter` with a stored refresh token), which never lists passkeys — there this device's server passkey is resolved from its local credential id before calling `confirm-session`. `createPasskeyForDevice()` also left the local `credential_id` pointing at a passkey the server never learned about whenever the server-side `POST` failed after the WebAuthn ceremony had already succeeded, and every attempt minted a brand-new random WebAuthn `user.id` — a retry created another orphaned resident credential instead of replacing the failed one. Local state now rolls back on a failed registration, and the WebAuthn user handle (`PasskeyStoreService`) is stable and persisted **per account** (`webauthn_user_id:<email>`), so a retry by the same account reuses its handle while a different account on the same browser profile gets its own and never overwrites the first account's resident credential.

- **Error pop-ups showed their own HTML markup as visible text**: several `errors.*` keys deliberately embed a support link, but `ToastServiceHandler` escaped the whole translated string before injecting it into the alert, so users saw `<a href='...'>` mid-sentence and the link was unusable. The escape came from the EUD-142 security review — runtime-translated text reaches an `innerHTML` sink — so it was replaced with real sanitization (`DomSanitizer`) rather than removed: authored markup renders, while `<script>`, event handlers and `javascript:` hrefs are stripped. Applies to the three alert/toast paths; the F2 regression tests were updated to assert removal instead of escaping.

- **Support link hardcoded to the DOME marketplace ticketing site, and shown as raw unrendered text on the credentials load-error screen**: `ToastServiceHandler`'s "contact support" link was hardcoded to `https://ticketing.dome-marketplace.eu/` regardless of tenant, instead of reusing the tenant-aware resolution already in place for the About section (`SupportChannelService`, EUD-135/AD-4) — moved to `core/services/` so both features can depend on it. `SupportChannels` gained a `supportUrl` field (the theme's existing `content.supportUrl`, previously declared but unused — see `content.issueTrackerUrl`, a different, unrelated field pointing at the wallet's own GitHub bug tracker) so each tenant keeps its own support destination (DOME's ticketing site for the `dome` tenant, `docs.eudistack.net` elsewhere) without it being hardcoded in `ToastServiceHandler`. Separately, the credentials list's load-error state bound the translated message straight to `[innerHTML]`, bypassing the sanitization/link-substitution `ToastServiceHandler` already does for alerts — holders saw the literal `{{supportLink}}` placeholder instead of a clickable link. Extracted that logic into a reusable `supportLink` pipe so both paths share the same sanitization.

- **"Connected devices" never finished loading on browser-mode tenants**: where the wallet runs without a server account (KPMG), no passkey request is ever issued, so the page's initial `loading` state was never cleared. The mode check could not simply be dropped — that endpoint needs a token browser mode does not have, and the resulting 401 makes `authInterceptor` force a logout. The page now shows a dedicated "requires a server account" state instead of redirecting to settings, the menu entry is hidden only when discovery positively reports browser mode (so a failed probe never hides it from an EBW tenant like Dome), and the list request got a 10s timeout falling back to the existing retry state.

- **The "copy token" button on machine credentials disappeared in the UI redesign**: the credential detail drawer still renders the encoded token (`vc-fields.credentialEncoded`, added only for `LEARCredentialMachine` and `gx:LabelCredential`), but the redesign dropped the copy control that sat next to it, leaving a truncated, unselectable string as the only way to get at the token. `copyToClipboard()` had survived untouched in the component — only the template markup was missing, so it was re-added against the new `field-grid` layout (value box + button sharing the same border and surface tokens as the surrounding fields) rather than restoring the old `ion-button`. New `vc-fields.copy` key for the button's `aria-label`, in the three locales.
  - Copy confirmation moved from `showToast()` to `showInfoToastByTranslateLabel()`: the former builds an `ion-alert`, i.e. a centred modal with a backdrop that blocks interaction until it auto-dismisses — disproportionate for acknowledging a clipboard write. The latter is the existing non-blocking floating pill (already used by the `unknown` verification notice), here at 2s instead of its 5s default.

- **Surfaced session expiry during passkey verification**: when a passkey login fails due to an expired refresh token (e.g., resuming a deep-link flow after a long period), the wallet now distinguishes between a WebAuthn failure (staying on the passkey step with the original error) and a token failure. Token failures now trigger a controlled state clearance (`onAuthFailure: 'clear-only'`) and return the holder to the initial email step with a dedicated "session expired" message (`auth.errors.session-expired-request-code`), instead of potentially leaving the wallet in an inconsistent state or showing a generic WebAuthn error.

- **Passkey resume did not restore the in-memory access JWT before server calls**: after a reload the refresh token survived in `localStorage` but `LoginPage.verifyPasskey()` only exchanged it when a private flag was set, so the credentials list (IndexedDB) looked logged-in while DELETE/generate went out without `Authorization` and the interceptor treated the 401 as session expiry. `RemoteAuthService.unlockWithPasskey()` now performs local WebAuthn and, if a refresh token is present and there is no access token, calls `refreshAccessToken({ onAuthFailure: 'clear-only' })`. The auth interceptor retries own-backend 401s once via `refreshAccessToken()` before `forceLogout()`. Server-mode login does not navigate until `getToken()` is non-empty. Browser mode is unchanged (`getToken()` stays empty).

- **Wallet sessions could be silently closed with no warning, sometimes less than 20 minutes after login (E-02)**: when the automatic background token refresh failed, `RemoteAuthService` redirected straight to the login screen with no explanation. It now shows the existing "your session has expired" notice in that case too. A redundant duplicate `forceLogout()` call on the same failure was also removed.
  - Some error toasts (`errors.default`, `pin-expired`, `incorrect-pin`, `failed-qr-process`, `loading-VCs`, `navigation`) render a "contact support" link that used to show up as raw, unrendered HTML tags instead of a clickable link, because the message escaping added for EUD-142 (F2) — kept in place — was also escaping that intentional markup. The support link is now built in code from a placeholder instead of being embedded in the translated string.
  - A second, unrelated "something went wrong" toast could stack on top of the dedicated session-expired one when another in-flight request failed right after `forceLogout()`. `HttpErrorInterceptor` now skips its generic toast once the user is already logged out.

- **Wallet stuck on a spinner or an unrendered form at `/auth/login`, sometimes only recovering after a manual page refresh**: `PwaInstallService.installDecision$` — which `LoginPage` waits on before it will render the login form, to decide whether to show the "install this app" screen first — had no upper bound. It resolved once the `beforeinstallprompt` event fired or the active Service Worker took control of the page (`controllerchange`), but if neither ever happened in a given session (SW registration blocked/slow, browser never offering the install prompt), the underlying `race()` waited forever and the login form never appeared. A refresh often "fixed" it only because the SW from the previous load was already controlling the page by then. Added a 4s hard-ceiling fallback so `installDecision$` always settles.
  - `LoginPage` also gained a local initialization watchdog: a "this is taking longer than expected" message after 3s, and — as a safety net independent of the fix above — a friendly error screen after 8s. Its "try again" action forces past the stuck installability check (proceeding as if it had resolved to "not installable") rather than merely retrying the same subscription, since `installDecision$` is a `shareReplay` and a fresh subscription cannot restart it — so it genuinely recovers without a manual browser reload (a "reload the app" fallback stays available too). The watchdog's timers are also now cleared on `ionViewWillEnter`/`ngOnDestroy` so they can't fire against an unmounted page.

- **Credential issuance failing at the token endpoint with `invalid_client` after a recent Issuer hardening**: the Issuer now requires OAuth Attestation-Based Client Authentication (`OAuth-Client-Attestation` / `OAuth-Client-Attestation-PoP` headers) on `POST /issuer/oauth/token` for the `haip` profile, not only on PAR — `ClientAttestationValidationService.validateHeaders()` is invoked from both `ParServiceImpl` and `TokenServiceImpl.authenticateClient()` in `eudistack-core-issuer`, since PAR having validated the attestation says nothing about who is presenting the authorization code minutes later. `AuthorizationCodeTokenService.exchangeCodeForToken()` only ever built the `DPoP` header for the token request; the attestation headers it fetches for PAR (`WiaService.fetchAttestationHeaders()`) were never re-fetched for the subsequent token exchange, so the Issuer rejected the request with `Missing OAuth-Client-Attestation header` / `invalid_client`. Fixed by requesting a fresh WIA+PoP pair for the token endpoint the same way PAR does — `WiaService` mints a new PoP JWT (fresh `jti`/`iat`, bound to `aud`) off the already-initialized instance key, so it isn't a PoP replay against the Issuer's jti cache (SEC-19). `aud` is set to `metadata.issuer` (falling back to the token endpoint URL), matching the `publicIssuerBaseUrl` the Issuer validates against, consistent with the PAR call's own audience choice.

- **`package-lock.json` referenced `bytes@3.7.2`, a version that does not exist in the registry**: `npm ls` marked it as invalid and, with it, no component inventory could be generated. Re-resolved to `bytes@3.1.2`, the last published version and the one requested by `body-parser`, `compression` and `raw-body`.



### Changed

- **Removed the bundled credential-schema registry — the issuer metadata endpoint is now the single source of truth for credential display metadata**: the wallet used to carry its own local copy of the JSON Schema profiles (`CredentialSchemaRegistryService`, synced at build time from `dev-tools/schemas/` into `src/assets/schemas/` and shipped in the SPA bundle), in parallel with the metadata already served live by `/.well-known/openid-credential-issuer`. That meant a config-only change (a display label, a new `value_map`) required a full app rebuild and redeploy, plus extra requests on every cold start. `CredentialDisplayService` now resolves claims, display names and `summary_claims` exclusively through `IssuerMetadataCacheService`; `CredentialSchemaRegistryService`, `scripts/sync-schemas.js` and the CI steps that checked out `dev-tools/schemas` were removed entirely.
  - Trade-off accepted: the wallet can no longer render a credential's fields when the issuer metadata isn't cached and the issuer is unreachable (previously the bundled schemas covered that gap for the non-legacy types). Legacy credential types already worked this way.

- **UX/UI redesign of the credentials section, login and header menu** — presentation only; no change to protocol flows, credential storage or verification logic.
  - **Credentials list**: full-width, flat cards replace the gradient + Apple Wallet-style overlap, with a four-column preview (Name, Issuer ID, Status, Expiry) and a colour-coded status badge. New header with the section title and a Show/Hide data toggle — hiding now masks every value with a fixed-length string instead of blurring the card, and leaves the lifecycle status readable.
  - **Empty state**: illustration, a "Scan QR code" CTA wired to the scanner, and a three-step "How does it work?" guide.
  - **Credential detail**: now a right-hand drawer on desktop (full-screen sheet on mobile) with a pinned header. Verification runs inside it — spinner, then a green/red result shield — replacing the separate verification modal; the check button stays disabled for a few seconds after each run.
  - **Login**: device-name field restored on the passkey step (lost in an earlier redesign pass), plus spacing and layout fixes.
  - **Header menu**: new "Signed in as" block showing the signed-in email.
  - `ion-button` no longer uppercases its label app-wide (Ionic's Material default), replacing four per-page overrides.
- **Scanner extracted into its own tab, plus the modals and drawers around it** — presentation and navigation only; the OID4VCI/OID4VP flows themselves are untouched.
  - **Scan page**: the scanner is now `/tabs/scan`, its own page, instead of a query-param mode of the credentials page (`showScannerView`/`showScanner`) reached through an intermediate screen with a "start scan" button — the tab opens the camera directly. On a valid code it hands the URI to `/tabs/credentials` via the same query params the deep-link path already used, so issuance and presentation keep running where they did. QR classification moved out to `QrContentService`.
  - **Manual code entry**: the textarea under the viewfinder is replaced by a `manual-code-modal` dialog opened from a link, sized to its content (bottom sheet on phones, centred card from tablet up).
  - **Credential acceptance modal**: countdown, structured-claim (powers) band and footer reworked; Decline now uses the error colour instead of the primary, and the powers band gets the same dark-mode treatment as the detail drawer.
  - **Tab bar**: two tabs (Scan, Credentials). Buttons span the full width, the active tab is filled with a neutral tone, and a top shadow plus a slightly taller bar separate it from the body.
  - **Credentials page**: scanner markup and styles removed, PWA install banner moved here from the old home screen, and `/tabs/credentials` becomes the app's landing route — login, protocol callbacks and the presentation selector now return there instead of `/tabs/home`.
- **Menu pages redesigned, with Settings as a single accordion screen** — presentation only; no change to what any of these settings do.
  - **Header menu**: the Language entry becomes **Settings** (gear icon) pointing at `/tabs/settings`; the menu is now Activity, Connected devices, Settings, About and Logout.
  - **Settings**: rebuilt as three collapsible sections following the About page pattern — **Language** (native language cards plus the runtime UI-translation controls), **Theme** (light/dark switch) and **Selected camera** (device picker). Both dropdowns now open from anywhere in their row, not just the caret.
  - **About, Activity and Connected devices**: adapted to the new mock — collapsible rows in About, a redesigned activity list with its filter and empty-state illustration, and a reworked device list.
  - **Dark mode**: the expand/collapse chip, the toggles and the translation progress bar were rendering in the brand primary, which has no contrast against the dark surfaces (`.dark-theme` never redefines `--primary-color`). All three now use neutral greys, so a single rule serves both themes.
  - Missing `menu.activity`, `menu.connected-devices` and `menu.about` strings added to `es`/`ca` — they only existed in `en`, so those entries rendered their raw key.
- **EUD-221 — `@ngx-translate/http-loader` aligned to `16.0.1`**: was pinned to `^8.0.0`, resolving `8.0.0`, which publishes `"SEE LICENSE IN LICENSE"` instead of a machine-readable SPDX identifier (SPDX License List / SPDX License Expressions), an auditability gap under NIS2 Art. 21.2(d) and CRA Annex I Part II. `16.0.1` declares `MIT` explicitly and is already the version used by `eudistack-mfe-login`/`eudistack-cgcom-mfe-issuance-portal`, same loader instantiation signature. No application code change, no observable behavior change.

### Added

- **EUD-142 US-07 — runtime UI translation to languages not natively supported** (FR-24, FR-25, FR-26): opt-in, reversible layer over the native language (es/en/ca, US-02) that translates the app's static interface text via the browser's on-device Translator API (Chrome 138+/Edge 148+ desktop) — never a cloud endpoint, never the credential screen. New "Automatic translation" section in Configuration → Language: toggle (off by default, hidden entirely when the device has no on-device engine), target-language selector, progress indicator during first preparation, and unavailable/error states with retry.
  - **Privacy boundary (FR-25/NFR-Pr-03), four independent controls**: (1) provenance — the only input to the engine is the release i18n bundle, never the DOM or credential storage; (2) a nominal-branded `UiTextKey`, producible only by `flattenUiBundle()`, makes it a compile-time error to hand arbitrary text to the engine; (3) a runtime fail-closed guard in `BrowserTranslatorEngineAdapter` aborts the whole batch if any key falls outside the allowed set; (4) an ESLint `no-restricted-imports` rule forbids the translation layer from importing credential/activity/auth code, enforced in CI.
  - **Credential-content shielding against the browser's own page-translation** (independent of and complementary to the above, AD-4): every DOM surface rendering credential content (`vc-view`, the acceptance modal, the presentation selector, activity detail, the credentials grid) is marked non-translatable via Angular's `[attr.translate]="'no'"` binding — not the plain HTML attribute, which collides with `@ngx-translate`'s own `[translate]` directive selector in this codebase.
  - Interpolation markers (`{{ param }}`) are masked with MT-resistant sentinels before translation and validated for integrity after — a mismatched marker falls back to the native text for that key, never a broken interpolation (NFR-S-142-06).
  - Bounded, LRU-evicted translation cache (≤ 3 languages, ≤ 200 KB each) keyed by source+target+content-hash, so a release with different text misses cleanly instead of serving stale translations.
  - `UserPreferencesService.persist()` now does read-modify-write (rereads `localStorage` immediately before writing) instead of serializing every in-memory signal — a transversal fix so two tabs/instances changing different preference keys no longer clobber each other.
- **EUD-215 — recognize `eu.europa.ec.eudi.pid.1` as a supported credential type**: the PID schema/profile files were already bundled under `assets/schemas/` but never activated — `CredentialSchemaRegistryService.SUPPORTED_SCHEMAS` excluded the id (so the wallet never loaded its display metadata) and `CREDENTIAL_TYPES_ARRAY` didn't include it either (so it wasn't a valid `CredentialType` at the type-system level). Both fixed, plus the matching `CredentialTypeMap` icon entry and `VerifiableCredentialSubjectDataNormalizer` case (identity normalizer — the PID has flat claims, no `mandate` structure).

### Fixed

- **Wallet session expiry surfaced as a generic "Something went wrong" instead of a clear sign-in prompt**: `authInterceptor` and `HttpErrorInterceptor` independently caught the same expired-session `401` on the way back up the interceptor chain — `authInterceptor` logged the user out and redirected to `/auth/login`, then `HttpErrorInterceptor`, unaware the 401 was already handled, fell through to its generic branch and showed an unrelated duplicate error toast on top of the redirect. New `SessionExpiryMarkerService` (`WeakSet`-backed, keyed by the exact `HttpErrorResponse` instance) lets `authInterceptor` flag the error it already acted on; `HttpErrorInterceptor` now shows one dedicated `errors.session-expired` message instead of duplicating/defaulting. Some EBW key-manager endpoints still report session failures as `403` rather than `401` and are not covered here — treating every `403` as a session expiry risks logging users out on legitimate permission-denied responses, so it needs its own look.
- **EUD-142 US-07 — post-`/verify` and post-`/code-review` hardening of runtime UI translation**:
  - **Restore-on-startup (AC-06)**: the persisted preference was only re-applied from `language-selector.page.ts`'s `ngOnInit()`, so a Holder who enabled translation, closed the tab and reopened the app saw the native language until they revisited the language selector. Fixed with a new `main.ts` `APP_INITIALIZER` (`restoreUiTranslation`) that calls `UiTextTranslationService.restoreFromPreference()` at boot, app-wide.
  - **Deny-list over-exclusion (AC-02/AD-3)**: `RUNTIME_TRANSLATION_EXCLUDED_KEY_PREFIXES` blanket-excluded the whole `vc-fields.`/`verification.` namespaces, which also host pure app chrome (the credential-detail modal title, delete/verify buttons, result banners) — so that chrome silently stayed untranslated. Narrowed to the specific sub-namespaces that are genuinely credential-claim vocabulary.
  - **Concurrent language-selection bug (EC-07/ES-03)**: `activate()` coalesced *any* concurrent call onto the in-flight operation regardless of target, so picking a second language before the first finished preparing silently discarded the newer choice and persisted the (often accidental) first one. Fixed by tracking `_inFlightTarget` and only coalescing when the target matches; a different target now supersedes the in-flight operation instead.
  - **User-activation gate for the on-device engine's cold start**: `Translator.create()` requires real user activation the first time a language model needs downloading — an `APP_INITIALIZER` firing on a cold, untouched load never has it, which left login-screen translation stuck on the native language until the Holder interacted with the page. `restoreFromPreference()` now waits for the first `pointerdown`/`keydown` before activating when the page has no activation yet.
  - **Activity list credential-name shielding (AC-10/NFR-S-142-08)**: `.activity-credential-name`/`.activity-subtitle` in `activity.page.html` rendered credential names without `[attr.translate]="'no'"`, and the credential name leaked into `[attr.aria-label]` too — both fixed.
  - **Verification-modal shielding (AC-10/NFR-S-142-08, security-auditor full-mode finding)**: the verification modal's content container and its per-check detail span (issuer name, issuance/expiry dates) had no `[attr.translate]="'no'"` — unlike every other credential surface — exposing that data to the browser's own page-translation feature. Both now shielded.
  - **Verification-verdict integrity (AD-3, security-auditor full-mode finding)**: `verification.result-*`/`detail-*`/`check-issuance`/`check-expiration` were left translatable by the deny-list narrowing above — MT negation-dropping or polarity flips on short declarative strings ("la credencial es válida" vs. "tiene problemas") risked showing the Holder the wrong validity verdict. Re-added to the deny-list.
  - **Cached-translation text validation (security-auditor full-mode finding)**: a cache-hit record was only validated by key (a legitimate key from a tampered IndexedDB record was accepted with arbitrary text). `doActivate()` now also bounds each cached entry's text against its pristine counterpart (no `<`/`>`, bounded length) via `isSafeTranslatedText()`.
  - **Unescaped alert sinks (security-auditor full-mode finding)**: `ToastServiceHandler.showErrorAlertByTranslateLabel()`/`showToast()` interpolated translated text directly into an `alertController` HTML message without escaping, unlike the sibling `showInfoToastByTranslateLabel()`. Both now escape via the existing `escapeHtml()` helper.
  - **Restored-preference validation (security-auditor full-mode finding)**: `UserPreferencesService.load()` spread parsed `localStorage` JSON without validating shape, letting a corrupt/tampered `uiTranslation` value throw at boot or smuggle an arbitrary `targetLanguage` into `documentElement.lang`. `load()` now type-guards the shape; `restoreFromPreference()` also rejects any target outside `RUNTIME_TRANSLATION_CANDIDATE_LANGUAGES`.
- **EUD-215 — issuer well-known metadata URL now follows OID4VCI 1.0 §12.2.2**: `CredentialIssuerMetadataService` was appending `.well-known/openid-credential-issuer` after the full `credential_issuer` identifier (including its path), which happens to match what the current CloudFront/ALB routing accepts but is not what the spec requires — a compliant client must insert the well-known path between the origin and the issuer's own path instead (e.g. `https://host/tenant` → `https://host/.well-known/openid-credential-issuer/tenant`). Confirmed against the real OIDF conformance suite run: it requests metadata this way and gets a 403 today, since `sandbox`/`dome-marketplace-lcl.org`/`dome-marketplace-sbx.org` routing only forwards paths starting with `/issuer/*`. **Must ship together with the matching CloudFront/ALB routing change in `eudistack-platform-iac`** (adds `/.well-known/openid-credential-issuer/issuer*` and `/.well-known/oauth-authorization-server/issuer*` to all three distributions) — deploying this alone breaks metadata discovery for every real wallet until that routing fix lands too.
- **TECH-DEBT #1046140 — EBW onboarding on Windows never registered the device, so it never showed up in "My Devices"**:
  - Root cause: `needsPasskeySetup` in `login.page.ts` decided "register new device" vs. "verify existing passkey" using only the local IndexedDB flag (`PasskeyStoreService`), which is scoped per **browser**, not per **account** — a leftover passkey from a previously onboarded account on the same device/browser made a brand-new account silently skip device registration.
  - Fix: right after `verifyEmail()` succeeds, `LoginPage` now checks the backend (`GET /api/v1/auth/passkeys`, the same endpoint "My Devices" already uses) for *that account's* registered devices, instead of trusting the local flag.
  - Fail-safe: if that check fails (network error), `needsPasskeySetup` defaults to `true` — registration is never silently skipped.
  - `WalletDiscoveryService` (`wallet_mode` discovery/fallback) was investigated and ruled out as the cause.
- **Revocation status check failed open: a failed status-list request was shown as "not revoked"**: `CredentialVerificationService.isRevoked()`/`checkStatusList()` caught any failure of the HTTP request to the bitstring status list (network down, 5xx, CORS, timeout) and silently collapsed it into "not revoked" — a network error rendered as a successful check, both in the explicit "Verify Credential" modal and in the passive background check in `credentials.page.ts`. Both methods now share a single `checkRevocationStatus()`, which resolves to a tri-state result (`'revoked' | 'not-revoked' | 'unknown'`); a request failure is never reported as `'not-revoked'`. The modal now shows an explicit third state ("Revocation status could not be checked", amber) that neither persists a false `REVOKED` nor gets confused with a confirmed revocation; the background check leaves the cached status untouched under uncertainty. A credential already known locally as `REVOKED` stays `REVOKED` even if the network fails afterwards.

## [3.18.0] - 2026-10-14

### Added

- **Passkey-verified access in server mode (EUD-308, feature EUD-8)**: the Wallet Unit Service now issues every WebAuthn challenge and verifies every passkey; a session only opens after that verification. Requires the Wallet Unit Service with the EUD-8 registration and access API (`/auth/passkeys/registration*`, `/auth/sessions*`, cookie-based `/auth/refresh`).
  - Ceremonies run with `@simplewebauthn/browser` 14 and the options the service returns (`ceremonyId` + `publicKey`); the response goes back as `{ ceremonyId, credential }`, without any PRF output.
  - New single access screen (`/auth/access`): sign-in with the system passkey picker (no email, any passkey of the wallet, including a nearby device), and "Sign in with my email" for the first registration and recovery (email, code, then use a passkey of the account or create a new one). Also the screens for unsupported browsers, rejected sign-in, unknown passkey, passkey without PRF and "close the other sessions" after adding a passkey. `/auth/login` and `/auth/register` stay for browser mode and redirect to the access screen in server mode.
  - With passkey custody (`passkey-prf`), a passkey whose creation does not confirm the PRF is used once to check it; without a PRF result it is not registered.
  - WebAuthn Signal API, when the browser offers it: unknown or rejected passkeys are hidden from the passkey manager, and after signing in the manager learns the account's accepted passkeys and its email.
  - Install suggestion on the access screen (browser prompt, or the add-to-home-screen steps on iOS and macOS Safari).
  - Logout asks for confirmation and ends the session in the service.
  - Texts in es, en and ca.

### Changed

- **Session**: the access token lives in memory only and the refresh token only in the `HttpOnly` cookie set by the service. On start-up the wallet resumes the session with `POST /auth/refresh`; it renews the token 30 s before expiry only while there is user or API activity, and otherwise lets it expire (the service applies the 15-minute inactivity and 8-hour maximum limits). A session that has ended takes the user to the access screen with a "session expired" notice instead of a toast. Renewals stay single-flight per tab and are serialized across tabs with a Web Lock.
- **Interceptor**: sends the registration ticket to the passkey registration and sign-in endpoints, the session token to the rest, and `X-Wallet-Request: 1` with credentials to the cookie endpoints; errors are read from the RFC 9457 `type`.
- **Attestations**: the local copy is replaced when a session starts and dropped when it ends, and a presentation looks the attestations up in `GET /api/v1/credentials`, so the wallet never offers one the service no longer returns for the session's passkey. Passkey custody evaluates the PRF with the passkey that opened the session.
- **Connected devices**: the current device is the passkey that opened the session.

### Fixed

- **Session robustness (EUD-308 review)**:
  - A renewal that finishes after a logout, after another tab ended the session or after a new sign-in no longer revives the old session (session epoch).
  - Logout ends the session locally at once and confirms it in the service: a missing or about-to-expire token is renewed first, a 401 is answered with one silent renewal and a retry, and when the service cannot be reached the access screen says the logout is pending, the next start-up does not resume that session, and the logout is retried when the connection returns.
  - Only a rejected renewal (`invalid_session`) ends the session; an offline, 5xx or 429 renewal fails the call but keeps the session, and background renewals back off exponentially instead of retrying on every interaction.
  - A renewal is treated as rejected by its RFC 9457 `type`, not its status: only a 401 `invalid_session` (or a 401 without a readable problem body) ends the session. A 400, a 403 (e.g. `forbidden` after a missing `X-Wallet-Request`, CORS or proxy misconfiguration) or a 404 is handled like a temporary failure: the session is kept, the start-up resume no longer drops the local attestations and no expired notice is shown.
  - The start-up resume retries a temporary failure (when back online or after 3 s) before showing the access screen, keeps the local attestations meanwhile, and resumes in the background once the connection returns.
  - A signed-in session whose token expired while idle renews it before an API call instead of sending the call without a token.
  - With activity pending, the token is renewed when the page is hidden, so inactivity is counted from the last activity. Known limit: that renewal is a normal request (`sendBeacon`/`keepalive` cannot carry `X-Wallet-Request`), so it may not complete if the page is discarded right away.
  - Server-mode attestation copies are dropped from IndexedDB on `pagehide` when there is no live session.
  - Other tabs show the "session expired" notice when the session expired in one of them.
  - Known limit: renewals are serialized across tabs with the Web Locks API; a browser without it (none of the supported ones) only gets the in-tab single-flight.
- **`X-Wallet-Request: 1`** is also sent on `POST /auth/sessions` and `POST /auth/passkeys/registration`, which now read the refresh cookie (renamed `__Host-wallet_refresh` by the service; transparent to the app).
- **PRF check on Safari**: a check rejected almost at once (the browser dropped the user gesture after the creation dialog) now shows "Comprueba tu passkey" with a button that runs it from a fresh tap, instead of being taken as a cancel.
- **Signal API**: the accepted passkeys are only signalled when the list from the service contains the passkey of the session.
- **Deep links on a cold launch** wait for the start-up session resume before deciding whether to open them or keep them for after sign-in.
- **Access screen**: the registration ticket is forgotten every time the screen is entered; focus moves to the heading on first render; inputs are labelled with `aria-labelledby`. The email claim is decoded as UTF-8. Unused texts removed (es, en, ca).

### Removed

- Server mode no longer creates passkeys with a local challenge and user id, no longer keeps `wallet_refresh_token` in localStorage, and no longer calls `POST /auth/passkeys`, `/auth/passkeys/{id}/confirm-session` or `/keys/passkey-prf/onboarding/block`. At start-up it deletes the old local data: `credential_id`, `has_passkey` and `webauthn_user_id:<email>` from IndexedDB and `wallet_refresh_token` from localStorage. The unused post-login PRF probe (`OnboardingPasskeyPrfComponent`, `detectPrfSupport`) is gone. Browser mode is unchanged.

## [3.17.0] - 2026-10-14

### Changed

- **The `hybrid` key manager is now `passkey-prf` (EUD-309)**: the key manager that wraps the holder key with the passkey PRF output is selected by `keyManager = 'passkey-prf'` in the wallet configuration and calls the Wallet Unit Service routes under `/api/v1/keys/passkey-prf/**` (same sub-paths as before). Code, files, i18n keys, telemetry events and UI texts were renamed accordingly (user-facing name: "passkey+prf"). Requires a Wallet Unit Service with the same change. The HKDF label `hybrid-wrap-v1` keeps its value so keys already wrapped stay readable. The session flag that records the accepted onboarding is now `passkey-prf-onboarding-accepted`, so a holder with an open session sees the onboarding screen once more.

## [3.16.13] - 2026-10-13

### Fixed

- **Credential offer lost when opening the wallet from "Open in wallet" on hybrid key-manager tenants**: with the wallet closed, the hybrid onboarding screen dropped the incoming offer, so after accepting it the user landed on the credentials list with no issuance started.
  - The hybrid onboarding guard now keeps the original destination and the onboarding resumes it once accepted.
  - The pending deep link is read and cleared through a single shared helper, also used by the login page.
- **Credential offer redeemed and passkey requested in a tab the user was not looking at**: when the link was opened while the wallet was already running, the issuance (and its passkey prompt) started in the hidden wallet tab, and cancelling it lost the one-shot offer. The flow now waits until the wallet tab is visible.

## [3.15.0] - 2026-08-07

### Added

- **EUD-135 US-06 — "About" section and support channels** (FR-19, FR-20, FR-21, FR-23, NFR-T-01): new `/tabs/about` section, identical in browser mode (EUDIW) and server mode (EBW) — no capability is hidden by mode (AC-10). Three blocks:
  - **Version and build**: `BUILD_INFO` (`src/app/core/constants/build-info.constants.ts`, generated by `scripts/generate-build-info.js` from `package.json` + `git rev-parse --short HEAD`, falling back to `'local'` when there is no `.git`) replaces `environment.appVersion`, which had drifted out of sync (hardcoded `3.7.0` vs. the real `3.14.1`). Shown alongside the wallet type badge (moved here from Settings), as selectable/copyable text.
  - **Legal**: terms of service, privacy policy, legal notice and open-source licenses. The first three are served as static per-language HTML fragments via `LegalContentService` (`GET assets/legal/<lang>/<docId>.html`, falling back to `es` when the active language has no translation, 5s timeout, cancelled on language change), rendered with `[innerHTML]` and Angular's default sanitizer (no `bypassSecurityTrustHtml`). The doc-id catalogue is closed (`LEGAL_DOCUMENT_IDS`) and validated by `legalDocumentGuard` before the page is ever instantiated — path traversal is impossible by construction.
    - **Pending from Legal/DPO — paths where the 9 documents must be placed** (this Story ships the container ready to go; once the files land, no code changes are needed, just add them):
      ```
      src/assets/legal/es/terms-of-service.html
      src/assets/legal/es/privacy-policy.html
      src/assets/legal/es/legal-notice.html
      src/assets/legal/en/terms-of-service.html
      src/assets/legal/en/privacy-policy.html
      src/assets/legal/en/legal-notice.html
      src/assets/legal/ca/terms-of-service.html
      src/assets/legal/ca/privacy-policy.html
      src/assets/legal/ca/legal-notice.html
      ```
      HTML fragment (no `<html>`/`<head>`/`<body>`), no `<script>`, `<iframe>`, `<object>`, `<embed>`, `on*` attributes or inline `style` — the sanitizer would neutralize them anyway, but their presence is rejected in code review as a sign of unreviewed content. Until they arrive, those documents show the error state with retry (they do not break the section).
  - **OSS licenses**: `scripts/generate-oss-licenses.js` (via `license-checker-rseidelsohn`, new devDependency) generates `src/assets/legal/oss-licenses.json` on every build from the actual production dependencies — no hand-maintained list. Tolerant of failures (an unparsable license degrades to `'UNKNOWN'`, never breaks the build); if the artifact is missing, the page degrades to an empty state with a support contact.
  - **Support**: `SupportChannelService` resolves email/help-center/issue-tracker with tenant (`theme.json`) â†’ default-constant precedence, validating the schema (`https:`/email) before trusting the tenant value. `mailto:` prefilled with only version/build (no PII) plus a visible, copyable address (does not depend on detecting a `mailto:` failure). Reporting an issue shows a blocking warning ("the repository is public, do not include personal data") before redirecting to the issue tracker; cancelling opens nothing and makes no request.
  - Both generators (`gen:build-info`, `gen:oss-licenses`) chained into `prebuild`/`prestart`/`pretest`/`pretest:ci`.
- **Settings**: new "About" item (visible in both modes, never gated by `isServerMode`). The wallet-type + version panel is removed from this screen (moved to "About").

### Changed

- **OSS licenses (visual)**: list now lives inside a card with dividers and more breathing room per row (previously cramped/grid-like), license shown as a badge, dependency count in the header.

## [3.14.2] - 2026-08-07

### Fixed

- **EUDISTACK-548 — SSO session cookie never reached the browser on `POST /oid4vp/auth-response`**: the Verifier's `SsoSessionAuthenticationSuccessHandler` sets the SSO session cookie as a `Set-Cookie` header on this response, but the call is cross-origin (`wallet.<tenant>.*` â†’ `verifier.<tenant>.*`). A browser only stores a cross-origin `Set-Cookie` when both sides opt into credentials — `WalletService.postOid4vpAuthorizationResponse()` now sends `withCredentials: true` (paired with the matching `Access-Control-Allow-Credentials: true` fix in `eudistack-core-verifier`). Without it, every SSO establishment silently discarded the cookie, so every later `prompt=none` silent-reuse attempt saw zero cookies regardless of the server-side CORS config.

## [3.14.1] - 2026-07-28

### Changed

- **Camera permission denied is no longer shown as a red error modal**: `CameraService.alertCameraErrorsByErrorName()` routed every camera failure — including a routine, user-recoverable permission denial — through `AlertController` (`custom-alert-error`), a centered red modal that read as "something crashed" when the user just needed to grant a permission and retry. The `NotAllowedError` branch now shows a dismissible, top-anchored notice instead, reusing the existing `.credential-toast` plain-div pattern (`ToastServiceHandler.showInfoToastByTranslateLabel()`) with a new `info` (blue) variant — every other camera error (not-readable, not-found, overconstrained, etc.) keeps the blocking alert, since those still need the user's full attention. Copy is unchanged (`errors.camera.not-allowed`), only the presentation.

## [3.14.0] - 2026-07-24

### Added

- **EUD-141 US-06 — Retrieve and sync the activity history in server mode**: `ActivityService` becomes mode-aware (the `WalletService.isBrowserMode()` pattern), consuming the new EBW backend (`GET`/`POST /api/v1/activity`) in server mode while keeping IndexedDB as a cache — not as the source of truth. `findAll()` in server mode performs a `GET`, overwrites the local cache with the response (server = source of truth, AC-03) and returns it; on a network failure it falls back to the existing cache without throwing or clearing it (AD-4, ES-04). New `syncFromServer()` (no-op in browser mode, ES-05) triggered after login in `login.page.ts`, at the same point where credentials are already synced (`WalletService.syncCredentials()`, called from `syncCredentialsThenNavigate()`/`syncCredentialCache()`) — recovers the history after local deletion or on a new device (AC-01/AC-02). `log()` still always writes to the local cache and, in server mode, also makes a best-effort `append()` to the server (silent on failure — an unsynced event is picked up on the next `syncFromServer()`/`findAll()`, AD-1). New `ServerActivityGateway` gateway (`list()`/`append()` via `HttpClient` + `UrlResolverService.serverUrl() + SERVER_PATH.ACTIVITY`) with an explicit bidirectional mapper between the client model (`'issued' | 'presented' | 'deleted'`) and the EBW backend contract (`ActivityType {ISSUED, PRESENTED, DELETED}`, snake_case JSON `credential_name`/`shared_attributes`/`created_at` — no client-supplied timestamp, the server always assigns `created_at`). No behavior change in browser mode (US-01..US-05 intact, ES-05).
- **EUD-141 — test coverage**: `server-activity.gateway.spec.ts` (new — `GET`/`POST` HTTP contract + type/field mapping, empty history, idempotency). `activity.service.spec.ts` extended with mode branching: recovery/sync overwriting the cache, offline fallback without mutating the cache on error (ES-04), non-blocking `log()` on `append()` failure (AD-1), and browser-mode guards (no gateway calls, ES-05). `activity.page.spec.ts` extended — read-only view with no manual sync control exposed (AC-07) and correct empty state when the history retrieved from the server is empty (EC-04). `login.page.spec.ts` updated with the `ActivityService` mock, aligned with the `syncCredentialsThenNavigate()` flow (EUD-104/3.13.1).
## [3.13.2] - 2026-07-24

### Added

- **Calidalia tenant**: added `'calidalia'` to `KNOWN_TENANTS` (`tenants.constants.ts`) so the tenant guard resolves the hostname instead of redirecting to `/tenant-not-found`.

## [3.13.1] - 2026-07-23

### Added

- **EUD-104 — frontend test coverage for associating a second device**: the passkey-setup step (`needsPasskeySetup`, driven purely by local `hasPasskey()` state) already handled the second-device case as part of EUD-103's onboarding flow — the frontend has no way to distinguish a first vs. a second device, since that distinction is entirely server-side (find-or-create). `login.page.spec.ts` extended with an explicit assertion that no navigation happens right after `verifyCode()` detects the absence of a local passkey (EC-01); the editable/default device name (AC-03/EC-02) and the `registerPasskey()` failure path (ES-02) were already covered by EUD-103's own test suite and needed no changes.

### Fixed

- **Credentials tab empty after login + false "no credentials available to login" on VP**: two symptoms with one root cause — the credential list was never reactive and the login-time sync was a non-atomic, fire-and-forget clear-then-refill. `WalletService.syncCredentialsOnLogin()` did `clearAllCredentials()` â†’ fetch â†’ `saveCredential()` per item, so a read landing between the clear and the re-fill saw an empty/partial store; the credentials tab took a one-time IndexedDB snapshot on a lifecycle hook and never self-corrected (had to switch tabs and return), and the OID4VP flow read a `CredentialCacheService` that was only populated on the success path of the old `loadCredentials()`, so a transient load error or an in-flight sync surfaced `errors.no-credentials-available` even when the holder had credentials.
  - `CredentialCacheService` is now the single **reactive source of truth** built on a `signal<{ status, credentials }>` (`idle`/`loading`/`loaded`/`error`), with `credentials`/`status` derived signals, a synchronous `snapshot()`, and mutators `setLoading`/`setLoaded`/`setError`/`patchStatus`/`remove`. `setError()` deliberately keeps the current list so a transient network failure never blanks the wallet. Matchers and `extractSignedJwt` are unchanged; dead `findCredentialsByType`/`syncFromBackend` removed.
  - `LocalCredentialStorageService.replaceAllCredentials()` writes clear + all puts in a **single IndexedDB transaction** (atomic swap). `WalletService.syncCredentialsOnLogin()` now fetches from the server **before** touching local storage, then swaps atomically, so IndexedDB is never observed empty mid-sync. New `WalletService.refreshCredentials()` reads the local store, normalizes it, and pushes state to the cache; it always completes (even on error) so callers can gate on it.
  - `CredentialsPage` renders from the reactive signals (skeleton/empty/list driven by `status`), and `verifiablePresentationFlow` **gates on `refreshCredentials()`**: a load _error_ shows `errors.loading-VCs` while a genuinely empty result shows `errors.no-credentials-available`. The racy constructor trigger was removed; status changes flow through `cache.patchStatus()`.
  - `LoginPage` marks the store `loading` before navigating and **awaits the sync only when a protocol deep link is pending** (VP / credential offer), so IndexedDB holds the server data before the VP flow runs; a normal login stays non-blocking and the tab fills in reactively.
- **Test coverage**: new `credential-cache.service.spec.ts` (reactive state + matchers); `wallet.service.spec.ts` updated for the atomic sync and `refreshCredentials` transitions; `credentials.page.spec.ts` covers the VP gate distinguishing load-error from empty; `login.page.spec.ts` covers the deep-link await vs. non-blocking sync.

## [3.13.0] - 2026-07-21

### Added

- **EUD-140 US-05 — Exportar el historial de actividad a CSV**: nuevo `ActivityExportService` (`providedIn: 'root'`) con un serializador CSV puro y sin dependencias — `buildCsv(entries, labels)` mapea un allow-list explÃ­cito de 5 columnas (`type` localizado, `credencial`, `contraparte`, `timestamp` en ISO 8601, `detalle`), excluyendo el `id` interno y cualquier otro campo del modelo (minimizaciÃ³n, AC-04), sin reordenar columnas ni filas (AD-2/AD-4). Incluye escapado RFC 4180 (comillas dobladas para `,`/`"`/`\r`/`\n`) + BOM UTF-8 + separador `\r\n` (EC-01), neutralizaciÃ³n de inyecciÃ³n de fÃ³rmulas anteponiendo `'` a valores de `credentialName`/`counterparty`/`details` que empiecen por `=`, `+`, `-`, `@`, TAB o CR (EC-02), y serializaciÃ³n defensiva ante campos vacÃ­os/`type` desconocido o entradas malformadas, sin lanzar excepciÃ³n ni abortar el resto de filas (EC-04, ES-01). `triggerDownload()` (`Blob` + `URL.createObjectURL` + ancla `download`, con `revokeObjectURL` en `finally`) y `buildFileName()` completan la descarga. `ActivityPage.exportHistory()` consume `entries()` (historial completo, no `filteredEntries()` — AD-1) sin mutar ninguna seÃ±al ni el filtro activo (AC-05, AC-06), y ante un fallo de descarga muestra un aviso i18n (`activity.export-error`) sin dejar archivo parcial (ES-03). Nuevo botÃ³n "Exportar historial" junto a "Borrar" en `.activity-header`, visible solo con eventos (`entries().length > 0`, ES-02). Nuevas claves i18n (`activity.export`, `activity.csv-header-*`, `activity.export-error`) en `es`/`en`/`ca`.
- **EUD-140 US-05 — test coverage**: `activity-export.service.spec.ts` (nuevo, 30 tests) cubre el serializador de forma aislada — estructura/cabecera/orden (AC-02), aislamiento/mapeo 1:1 (AC-03), minimizaciÃ³n sin `id` (AC-04), RFC 4180 + BOM (EC-01), anti-inyecciÃ³n de fÃ³rmulas (EC-02), 200 filas en < 1 s (EC-03), campos opcionales vacÃ­os (EC-04) y eventos malformados/`type` desconocido (ES-01). `activity.page.spec.ts` extendido (+21 tests) con la integraciÃ³n de botÃ³n/descarga: invocaciÃ³n de `buildCsv`+`triggerDownload` con el historial completo (AC-01), independencia del filtro activo (AC-05), ausencia de mutaciÃ³n/llamadas a `log()`/`clear()` (AC-06), disponibilidad del botÃ³n segÃºn haya historial (ES-02), toast de error ante fallo de descarga o de serializaciÃ³n (ES-03) y export de 200 entradas mixtas sin bloquear la interacciÃ³n (EC-03, component-level).
- **EUD-139 US-04 — Ver el detalle de un evento de actividad**: `ActivityDetailComponent`, un modal Ionic read-only abierto desde `ActivityPage.openDetail(entry)` al pulsar (click o teclado, con `role="button"`/`aria-label`) cualquier `.activity-card`. Muestra credencial, contraparte (etiqueta segÃºn `issued`/`presented`, omitida si estÃ¡ ausente o el tipo no aplica), fecha absoluta y un resultado fijo "Completada". Para eventos `presented` aÃ±ade una secciÃ³n de atributos compartidos, con aviso explÃ­cito cuando no hay ninguno registrado. Sin controles de escritura — solo cerrar. Tipos de actividad desconocidos degradan a una etiqueta genÃ©rica en vez de lanzar excepciÃ³n. Abrir y cerrar el modal no recarga ni muta `entries()` ni el filtro activo de la lista.
- **EUD-139 — captura de atributos compartidos en la presentaciÃ³n OID4VP**: `Oid4vpEngineService` deriva los nombres de los claims divulgados de una presentaciÃ³n SD-JWT (`deriveSharedAttributeNames`, vÃ­a `SdJwtParserService.reconstructClaims()`), excluyendo los claims registrados (`iss`, `iat`, `exp`, `cnf`, `vct`, `_sd*`), y los adjunta al registro de actividad `'presented'` (`ActivityEntry.sharedAttributes?: string[]`, nuevo parÃ¡metro opcional en `ActivityService.log()`). Cambio aditivo y no bloqueante: un fallo de parseo o una credencial no-SD-JWT degradan a "sin atributos" en vez de interrumpir la presentaciÃ³n.
- ExtraÃ­dos `formatCounterparty`/`formatAbsoluteTime` de `ActivityPage` a `shared/utils/activity-format.util.ts`, reutilizados tanto por `ActivityPage` como por `ActivityDetailComponent`.

## [3.11.8] - 2026-07-17

### Added

- Accept legacy type "gx:LabelCredential" (added to the credential type list and its icon mapping) to allow displaying this type of credential.
- Show JWT and "copy" button for legacy "LEARCredentialMachine" and "gx:LabelCredential" credentials.

## [3.11.7] - 2026-07-16

### Fixed

- **Issuer metadata preload broken on custom domains**: after login, `RemoteAuthService` preloaded the OID4VCI issuer metadata from a hardcoded `${window.location.origin}/issuer`. On custom domains `/issuer` is not proxied same-origin (it returns the SPA's `index.html`), so the cache warm-up silently fetched the wrong resource. The issuer base URL is now resolved through `TenantService.resolveIssuerBaseUrl()`, which returns the same-origin `/issuer` on canonical domains and the issuer host declared in `custom-domain.json` on custom domains. The preload stays fire-and-forget and never breaks the login flow.

### Changed

- **Tenant resolution — environment moved to the second hostname segment**: the infrastructure no longer encodes the environment as a suffix of the first segment (`sandbox-stg.eudistack.net`); it now lives in a dedicated second segment (`sandbox.stg.eudistack.net`). `TenantService` no longer strips env suffixes — removed the `ENV_SUFFIXES` constant and the `stripEnvSuffix()` helper. `extractBaseTenantFromHostname()` now takes the first segment verbatim as the tenant id, and `buildFallbackUrl()` replaces only the first segment with the fallback tenant, preserving the environment segment automatically.

### Added - 2026-07-16

## [3.11.6] - 2026-07-16

- **EUD-144 US-02 — Self-revoke: reinforced confirmation, forced logout and re-onboarding**: `DevicesPage.deletePasskey()` now detects when the passkey being revoked belongs to the device currently in use (`isSelfRevoke`, matched against `PasskeyStoreService.getCredentialId()`) and shows a reinforced confirmation message (new i18n key `devices.delete-self-message`) instead of the standard one — a single conditional dialog per AD-1, not two separate flows. On a successful self-revoke, `PasskeyStoreService.clearCredentialId()` runs before `AuthService.forceLogout()`, so the forced logout routes the holder to re-onboarding (`/auth/register`) instead of login. Detection lives solely in the success (`next`) handler — a failed or timed-out revocation never forces a logout or clears local state. If the local credential id can't be resolved, the action fails safe to a regular (non-self) revoke.
- **EUD-144 US-02 — test coverage for device revocation**: `devices.page.spec.ts` extended with 20 new tests covering the full revoke flow — revoking another device (API call, dialog content, list update, session unaffected), self-revoke (reinforced message, `clearCredentialId` â†’ `forceLogout` order, unresolved credential id fails safe), and error/edge cases (409 last-passkey message, cancelling the dialog, 5xx/timeout leaving the list and session untouched).

## [3.11.5] - 2026-07-16

### Fixed - 2026-07-16

- **OID4VP — holder key not found after page reload in browser mode**: `Oid4vciEngineService` used `crypto.randomUUID()` as the holder-key ID (introduced in 3.11.3 for EUDISTACK-645). In `PasskeyPrfKeyStorageProvider`, `isEphemeral()` matches any bare UUID and routes to `generateEphemeralKey()`, which stores the key only in an in-memory `Map` — never in IndexedDB. On page reload (or next session), `resolveKeyIdByKid()` queries IndexedDB and returns `null` â†’ OID4VP throws `"No local key found for kid=<thumbprint>"`. Fixed by prefixing the holder-key ID with `holder-` so it does not match `UUID_PATTERN` and `generatePrfDerivedKey()` persists the key record to IndexedDB as intended.

## [3.11.4] - 2026-07-15

### Fixed

- **CGCOM — VCT rename `doctorid.sd.1` â†’ `urn:es.cgcom:doctorid:1`**: updated `CredentialType`, `CredentialTypeMap`, and `VerifiableCredentialSubjectDataNormalizer` to use the canonical URN-based VCT, aligning the Wallet with the DoctorID issuer configuration and the CGCOM verifier DCQL profiles.

## [3.11.3] - 2026-07-14

### Fixed

- **EUDISTACK-645 — holder key shared across credentials of the same type**: `Oid4vciEngineService` derived the holder-key id as `${credentialIssuer}:${credentialConfigurationId}` (per credential _type_), so a holder receiving a second credential of the same type collided on the same key — a hard 409 in hybrid mode, a silent shared-key reuse in DB mode. Both violated ADR-021 (one holder key per credential, never shared). Now a `crypto.randomUUID()` is minted once per `performOid4vciFlow` call and used as the key id, restoring 1:1 `credential`:`holder_key`.

## [3.11.2] - 2026-07-10

### Added

- **EUD-137 US-02 — Activity history tests**: `activity.service.spec.ts` and `activity.page.spec.ts`, covering all 13 AC/EC/ES cases (0% â†’ full coverage on both files), merged alongside EUD-138's filter test suite in the same spec file.

### Changed

- **EUD-137 US-02 — Verifier/Issuer legibility**: `formatCounterparty()` reduces URLs to hostname and truncates long `did:key` identifiers (e.g. `did:key:z6Mkâ€¦sdvktH`) instead of showing them raw. Wired into EUD-138's card subtitle (`activity.subtitle-issued`/`subtitle-presented`) so the normalized value, not the raw counterparty, is what gets interpolated into the translation.
- **EUD-137 US-02 — Activity UI polish**: "Clear" button enlarged and switched to the wallet's `color="danger"` convention.
- **EUD-137 — `ConfirmModalComponent` danger variant**: added `@Input() actionVariant: 'primary' | 'danger'` (`.btn-danger` style) so the "clear activity" confirmation renders its action button in red, matching the wallet's destructive-action convention; `ActivityPage.confirmClear()` passes `actionVariant: 'danger'`.

### Fixed

- **EUD-137 US-02 — Activity list not refreshing**: `ActivityPage` only loaded data on first tab entry; Ionic keeps tab pages alive, so events logged from other tabs (present/issue/delete) needed a manual page reload to show up. Added `ionViewWillEnter()` to reload on every re-entry.

## [3.11.1]

### Added

- **EUD-103 — editable device name during server-mode onboarding**: the passkey/device step of `LoginPage` now shows an editable `ion-input` prefilled with the auto-detected device name (e.g. "Windows PC", "iPhone"), with an associated `aria-label` (WCAG 2.1 AA). The value is trimmed, validated non-empty, and sent as `displayName` when the passkey is registered — before this, the name was fixed and never shown to the user (AC-05, EC-04).
- **EUD-103 — accessibility for `OtpInputComponent`**: added a translated `aria-label` per digit box ("Digit {i} of {n}") and an `aria-live="assertive"` region announcing verification errors (NFR-A-01).
- **EUD-103 — i18n**: added `auth.passkey.device-name-label`, `auth.passkey.device-name-placeholder` and `auth.errors.passkey-register-failed` to `en.json`, `es.json` and `ca.json`.
- **EUD-103 — test coverage for the server-mode onboarding flow**: `login.page.spec.ts` (new) covers the edited/default device name (AC-05/EC-04), resuming with a refresh token but no local passkey (EC-05), and recoverable errors on `register`/`verifyEmail`/passkey registration failures (ES-04/ES-05); `otp-input.component.spec.ts` (new) covers digit entry, paste, backspace/arrows, and the new accessibility attributes. This flow had no frontend test coverage before.

### Fixed

- **EUD-103 — `createPasskeyForDevice()` could leave a device with a local passkey but no server-side record**: it called `navigateHome()` and fired `registerPasskey(...)` in parallel, only logging (`console.warn`) if the server call failed — the user would land on the home screen believing the device was fully registered even when it was not. Reordered to register the passkey server-side first and navigate home only on success; on failure, an error is shown with the option to retry (AD-1, ES-05).

## [3.11.0] - 2026-07-10

### Added

- **EUD-138 US-03 — Activity filter control**: Added an `IonSegment`/`IonSegmentButton` control (scrollable) to `ActivityPage` with four options — "Todas" (default), "Recibidas", "Presentadas", "Eliminadas" — backed by the new `ActivityFilter` type and `ACTIVITY_FILTERS` constant in `activity.model.ts` (AC-01).
- **EUD-138 US-03 — Client-side filtering**: `ActivityPage` migrated to signals (`entries`, `loading`, `activeFilter`) with a `filteredEntries` computed that selects entries by `activeFilter()`, preserving the most-recent-first order returned by `ActivityService.findAll()`. Filtering is purely client-side and read-only: switching filters never calls `ActivityService.findAll()` again nor `clear()`/`confirmClear()`, and never mutates the `entries()` set (AC-02, AC-04).
- **EUD-138 US-03 — Contextual empty states**: Added a per-filter empty state (`activity.empty-issued` / `-presented` / `-deleted`) shown when the active filter has no matching events, reusing the existing `.state-container` pattern without error styling; the existing generic empty state (`activity.empty`) still shows when the whole history is empty under "Todas". The three render states (loading, generic empty, contextual empty, list) are mutually exclusive (AC-03, EC-01, EC-02).
- **EUD-138 US-03 — i18n**: Added `activity.filter-all`, `filter-issued`, `filter-presented`, `filter-deleted`, `empty-issued`, `empty-presented`, `empty-deleted` keys to `es.json`, `en.json`, `ca.json`.
- **EUD-138 US-03 — Tests**: Added component tests covering the filter control render and default ("Todas"), filtering/round-trip preserving order (AC-02, AC-03), read-only guarantees (AC-04), disjoint empty states (EC-01, EC-02), large datasets (200 entries / `MAX_ENTRIES`) and filter re-selection idempotence (EC-03, EC-04), and resilience to an unknown/missing entry `type` and to `findAll()` resolving `[]` (ES-01, ES-02).
- **EUD-138 US-03 — `ConfirmModalComponent`**: Replaced the native `AlertController` confirmation for "borrar historial" with a reusable custom modal (`src/app/shared/components/confirm-modal/`), parameterized via `@Input() icon`, `titleKey`, `descriptionKey`, `cancelKey`, `actionKey` so other features can present the same confirm/cancel pattern with their own copy — consumers pass those as `componentProps` to `ModalController.create()`, following the existing `TxCodeModalComponent` convention. Presented via `ModalController`, dismissing with role `confirm`/`cancel`; `ActivityPage.confirmClear()` now only calls `clearAll()` when the modal resolves with role `confirm`. Added `activity.clear-title`, `clear-description`, `clear-cancel`, `clear-action` i18n keys to `es.json`, `en.json`, `ca.json`, and matching styles in `theme/customAlert.scss` (`ion-modal.confirm-modal`).
- **EUD-138 US-03 — Activity list redesign**: `ActivityPage`'s history list migrated from `ion-list`/`ion-item` rows to a card-based layout (`activity-card` / `activity-card-content`), showing a contextual subtitle with the counterparty (`activity.subtitle-issued`, `subtitle-presented`) for received/presented entries. Added matching i18n keys to `es.json`, `en.json`, `ca.json`.

### Fixed

- **EUD-138 US-03 — `ActivityPage.setFilter` type safety**: `setFilter` now accepts `SegmentValue | undefined` (the type emitted by `IonSegment`'s `ionChange`) and only updates `activeFilter` when the value is a known member of `ACTIVITY_FILTERS`, avoiding an unsafe cast from an untyped segment change event.

## [3.10.2] - 2026-07-06

### Fixed

- **EUD-143 US-01 — Badge/icon invisible on tenants with a light `--primary-color`**: the "This device" badge and the device icon hardcoded `color: white` against a `background: var(--primary-color)`. `--primary-color` is tenant-themed by `ThemeService`; on tenants whose brand primary is white/near-white (e.g. `cgcom`), this rendered white text/icon on a white background. Found in production after merge (worked on `dome`, broken on `cgcom`). Replaced `white` with `var(--primary-contrast-color)`, the contrast token `ThemeService` already sets as a pair with `--primary-color` for every tenant.

## [3.10.1] - 2026-07-03

### Added

- **EUDISTACK-359 US-07:**
  - Added PRF support detection before starting hybrid onboarding.
  - Blocked onboarding when the authenticator does not support PRF.
  - Added onboarding block endpoint integration (`/block`) for unsupported PRF authenticators.
  - Prevented holder key generation and credential enrollment when PRF support is unavailable.
  - Added onboarding state handling and unit tests for PRF unsupported and inconclusive scenarios.

### Fixed

- **EUDISTACK-534 US-02 — hybrid key generation was never wired to the SPI**: `HybridKeyStorageProvider.generateKeyPair()` delegated to `ServerKeyStorageProvider` (the DB-only `/api/v1/keys/generate` endpoint), which always 403s for `key_manager=hybrid` tenants. Now delegates to the new `HybridKeyEnrollmentService`, orchestrating init â†’ single PRF ceremony â†’ key generation â†’ inline OID4VCI proof signing â†’ wrap â†’ commit â†’ zeroize, and returns `prebuiltJwsProof` so the OID4VCI engine never needs `sign()` for issuance.
- **EUDISTACK-534 US-02 — `holder_key_id` overflow**: `generateKeyPair()` returned the OID4VCI engine's `keyId` (`credentialIssuer:credentialConfigurationId`) as the SPI `keyId`, overflowing `wallet_credential.holder_key_id VARCHAR(36)` (`PostgresqlBadGrammarException` 22001). Now returns `context.credentialId` (still round-trips via `resolveKeyIdByKid`); backend column widened to `VARCHAR(512)` (see companion `eudistack-core-wallet-ebw` migration `V5`).
- **EUDISTACK-534 US-02 — `OnboardingHybridApi` used the wrong base URL**: read `environment.server_url` directly instead of `UrlResolverService`, producing a relative path missing the `/business-wallet` nginx prefix (404) in real deployments where `server_url` is empty by design. Fixed to match the existing `HybridAuditService` pattern. Same latent bug preventively fixed in `SignApi`.
- **EUDISTACK-534 US-02 — double PRF/WebAuthn prompt per credential**: `HybridKeyEnrollmentService.enroll()` ran `detectPrfSupport()` (a separate dummy-salt probe) before `evaluateForWrap()` (the real ceremony), forcing two passkey prompts. `evaluateForWrap()`'s own `hybrid.error.prfUnavailable` failure is an equally valid "unsupported" signal that still fires before any key material exists — merged into a single ceremony.
- **EUDISTACK-536 US-04 — `buildPresentationJws()` was never wired to the SPI**: threw `HybridAdapterError` unconditionally. Now delegates to `SignService.sign()`, driving the prepare/PRF-unwrap/sign/submit handshake for OID4VP presentations.
- **EUDISTACK-536 US-04 — `prepareSign` contract corrected** (architecture.md Â§6.2, 2026-07-03): `vp_challenge` â†’ `payload`, the full presentation payload assembled by the OID4VP engine, matching the corrected EBW contract. A KB-JWT built from `{nonce, iat}` alone (the old contract) is invalid per RFC 9901 Â§4.1.2 (missing `aud`/`sd_hash`).
- **Security (2026-07-06 audit) — signing oracle**: `SignService.sign()` signed the `signing_input` returned by the EBW without verifying it encoded the `payload` actually submitted; a compromised/malicious EBW could substitute different claims and get a valid holder signature over content it chose. Now verifies header (`alg`/`typ`) and payload (order-independent) match before ever running the PRF ceremony.
- **Security (2026-07-06 audit) — raw PRF output not zeroized**: `HybridKeyEnrollmentService.enroll()` never zeroed the raw PRF output (IKM) after deriving the wrap key. Now zeroed in `finally`, matching `SignService`.
- **Security (2026-07-06 audit) — PRF zeroize skipped on error path**: `SignService.sign()`'s cache-miss path only zeroed the raw PRF output on success. Now zeroed in `finally`.
- **Security (2026-07-06 audit) — AES-GCM `usages` cache-reuse bug**: `WrapService.deriveWrapKey()`/`UnwrapService.deriveUnwrapKey()` derived single-purpose keys (`['wrapKey']`/`['unwrapKey']`), but `MemoryService` caches the same key under `credentialId` across both the enrollment (write) and signing (read) flows — a cache-hit cross-use threw `InvalidAccessError`, mislabeled by `UnwrapService.unwrap()`'s catch-all as `wrap_unavailable_on_this_device` ("wrong device"), sending holders down the wrong recovery path for a WebCrypto API bug, not a passkey mismatch. Fixed: both derive with `['wrapKey', 'unwrapKey']`; `unwrap()`'s catch now only maps a genuine `OperationError` (bad GCM tag) to that error code, anything else to `prepare_sign_failed`.

### [3.8.11] - (2026-06-17)

### Added

- **EUDISTACK-534 US-02 — `hybrid-keymanager` feature module**: new `src/app/features/hybrid-keymanager/` module implementing client-side holder key generation, PRF-based wrap, and hybrid onboarding commit.
- **EUDISTACK-534 US-02 — `MemoryService`**: in-memory `Map<credentialId, CryptoKey>` cache for AES-256-GCM wrap keys. TTL=5 min via `setTimeout`; `SubtleCrypto.deleteKey` called on eviction and `beforeunload`. No write to `localStorage`/`sessionStorage`/IndexedDB (AC-02, EC-01, EC-02).
- **EUDISTACK-534 US-02 — `PrfClientService`**: thin wrapper over `PasskeyPrfService.getCredentialId()` that evaluates the WebAuthn PRF extension with a server-supplied salt. Returns raw 32-byte PRF output; throws `AppError` if no passkey is registered, assertion is cancelled, or PRF output is absent (AC-01, ES-04).
- **EUDISTACK-534 US-02 — `WrapService`**: `generateHolderKeyPair` (ECDSA P-256, extractable private key); `deriveWrapKey` (HKDF-SHA-256, `salt=credentialId`, `info="hybrid-wrap-v1"`, L=256); `wrapPrivateKey` (AES-256-GCM, random 12-byte IV, 16-byte tag split from output); `zeroize` (best-effort `deleteKey`). `cnf.jwk` never contains private parameter `d` (AC-02, AC-03, EC-03, NFR-05).
- **EUDISTACK-534 US-02 — `OnboardingHybridApi`**: typed HTTP client for `POST /api/v1/keys/hybrid/onboarding/init` and `POST /api/v1/keys/hybrid/onboarding/commit`. DTOs aligned with EBW backend contract (AC-03, AC-04).
- **EUDISTACK-534 US-02 — `OnboardingHybridComponent`**: orchestrates init â†’ PRF ceremony â†’ key generation â†’ HKDF derivation â†’ AES-GCM wrap â†’ commit â†’ zeroize. `try/finally` guarantees private key is always zeroized; wrap key cached on success, zeroized on error. Aborts before commit if PRF ceremony fails (AC-01, AC-02, AC-08, ES-04, ES-05).
- **EUDISTACK-534 US-02 — Unit tests**: `memory.service.spec` (TTL eviction, `beforeunload`, no-persistence); `prf-client.service.spec` (salt propagation, AppError paths); `wrap.service.spec` (ECDSA P-256, HKDF, AES-GCM, unique IVs, no `d` in JWK, zeroize); `onboarding-hybrid.component.spec` (full flow, commit body public-only, ES-04 abort, ES-05 zeroize invariants).

### Added

- **EUD-143 US-01 — List registered devices**: Added display of `lastUsedAt` (with explicit "Never used" fallback for null values) in the Devices page.
- **EUD-143 US-01 — Current device identification**: Added "This device" textual badge (WCAG 2.1 AA compliant) to the Devices list, mapping `currentCredentialId` with the passkey's `credentialId`.
- **EUD-143 US-01 — i18n**: Added `devices.last-used`, `devices.last-used-never` and `devices.this-device` keys to `en.json`, `es.json` and `ca.json`.

### Changed

- **EUD-143 US-01 — Devices list layout**: each device now renders as its own separate card (background, rounded corners, spacing between entries) instead of all devices sharing one continuous card with row separators.

### Fixed

- **EUD-143 US-01 — undefined `--action-primary` CSS variable**: the "This device" badge and the device icon on the Devices page referenced `var(--action-primary)`, a token that does not exist in `theme/variables.scss` (only `--primary-color` is defined). The undefined variable made `background` resolve to nothing, rendering the badge as invisible white text and the device icon as an empty circle. Found during manual QA of AC-03. Replaced both usages with `var(--primary-color)`.
- **EUD-143 US-01 — Devices page subtitle not centered**: `.devices-subtitle` had no `text-align`, so it rendered left-aligned while the empty/loading/error states below it are centered. Added `text-align: center` for visual consistency. Found during manual QA of AC-05.
- **EUD-143 US-01 — Duplicate page header leaving a blank bar**: `DevicesPage` was the only screen in the app defining its own `<ion-header>`/`<ion-toolbar>`, rendered as a second, empty bar below the app's shared header (no other page under `/tabs/*` defines one). Removed it; the page no longer shows a blank strip below the header.

## [3.9.2] - 2026-06-29

### Added

- **EUDISTACK-538 US-06 — `HybridOnboardingPage`**: multi-step acceptance wizard shown to holders on hybrid tenants before any key operation. Guard (`hybridOnboardingGuard`) intercepts `tabs` activation when `key_manager=hybrid` and the session flag is absent; inverse guard (`hybridOnboardingRouteGuard`) prevents direct access on non-hybrid tenants. Route: `/hybrid-onboarding`.
- **EUDISTACK-538 US-06 — `HybridAuditService`**: calls `POST /api/v1/keys/hybrid/constraint-accepted` after the holder taps "accept". Fire-and-forget with `catchError`; navigation to `/tabs` proceeds regardless of backend availability.
- **EUDISTACK-538 US-06 — `HybridOnboardingService`**: sessionStorage-backed flag (`hybrid-onboarding-accepted`) so the wizard is shown once per session.
- **EUDISTACK-538 US-06 — `HybridAdapterError`**: typed error class extending `AppError` with codes `wrap_unavailable_on_this_device` | `prepare_sign_failed`. `AppError` union type updated accordingly.
- **EUDISTACK-538 US-06 — `HybridKeyStorageProvider`**: Angular DI provider for hybrid mode. Key generation delegates to `ServerKeyStorageProvider`; `sign()` is a typed stub pending US-04 (EUDISTACK-536). `key-storage.provider.factory.ts` selects this provider when `mode=server` and `keyManager=hybrid`.
- **EUDISTACK-538 US-06 — `SignPromptComponent`**: error display component for `wrap_unavailable_on_this_device` failures — shown when the holder attempts to sign from a device that does not hold the PRF-bound key.
- **EUDISTACK-538 US-06 — i18n**: `hybrid-onboarding.*` and `hybrid-errors.*` keys added to `es.json`, `en.json`, `ca.json`.
- **`jest.config.js`**: extended `collectCoverageFrom` to include the new hybrid onboarding/signing components and related core services/guards in coverage reporting.

## [3.9.1] - (2026-06-23)

### Changed

- Updated custom-domain.json model.

## [3.9.0] - (2026-06-17)

### Added

- **EUDISTACK-534 US-02 — `hybrid-keymanager` feature module**: new `src/app/features/hybrid-keymanager/` module implementing client-side holder key generation, PRF-based wrap, and hybrid onboarding commit.
- **EUDISTACK-534 US-02 — `MemoryService`**: in-memory `Map<credentialId, CryptoKey>` cache for AES-256-GCM wrap keys. TTL=5 min via `setTimeout`; `SubtleCrypto.deleteKey` called on eviction and `beforeunload`. No write to `localStorage`/`sessionStorage`/IndexedDB (AC-02, EC-01, EC-02).
- **EUDISTACK-534 US-02 — `PrfClientService`**: thin wrapper over `PasskeyPrfService.getCredentialId()` that evaluates the WebAuthn PRF extension with a server-supplied salt. Returns raw 32-byte PRF output; throws `AppError` if no passkey is registered, assertion is cancelled, or PRF output is absent (AC-01, ES-04).
- **EUDISTACK-534 US-02 — `WrapService`**: `generateHolderKeyPair` (ECDSA P-256, extractable private key); `deriveWrapKey` (HKDF-SHA-256, `salt=credentialId`, `info="hybrid-wrap-v1"`, L=256); `wrapPrivateKey` (AES-256-GCM, random 12-byte IV, 16-byte tag split from output); `zeroize` (best-effort `deleteKey`). `cnf.jwk` never contains private parameter `d` (AC-02, AC-03, EC-03, NFR-05).
- **EUDISTACK-534 US-02 — `OnboardingHybridApi`**: typed HTTP client for `POST /api/v1/keys/hybrid/onboarding/init` and `POST /api/v1/keys/hybrid/onboarding/commit`. DTOs aligned with EBW backend contract (AC-03, AC-04).
- **EUDISTACK-534 US-02 — `OnboardingHybridComponent`**: orchestrates init â†’ PRF ceremony â†’ key generation â†’ HKDF derivation â†’ AES-GCM wrap â†’ commit â†’ zeroize. `try/finally` guarantees private key is always zeroized; wrap key cached on success, zeroized on error. Aborts before commit if PRF ceremony fails (AC-01, AC-02, AC-08, ES-04, ES-05).
- **EUDISTACK-534 US-02 — Unit tests**: `memory.service.spec` (TTL eviction, `beforeunload`, no-persistence); `prf-client.service.spec` (salt propagation, AppError paths); `wrap.service.spec` (ECDSA P-256, HKDF, AES-GCM, unique IVs, no `d` in JWK, zeroize); `onboarding-hybrid.component.spec` (full flow, commit body public-only, ES-04 abort, ES-05 zeroize invariants).

## [3.8.11] - 2026-06-19

### Added

- **`IssuerMetadataCacheService.fetchAndCacheIfMissing(issuerUrl)`**: preloads the OID4VCI metadata of the wallet's own issuer right after a successful token exchange in `RemoteAuthService.handleTokenResponse`. Guarantees that credentials presented via OID4VP (including legacy ones migrated from another wallet or restored from backup) can resolve their display metadata (Mandator, Mandateeâ€¦) even when they were never accepted through the standard OID4VCI flow.

### Changed

- **`CREDENTIAL_TYPES_ARRAY`**: added `LEARCredentialEmployee` and `LEARCredentialMachine` aliases so the wallet recognises real DOME legacy credentials (which carry the bare semantic type in `type[]` instead of the versioned `learcredential.<role>.w3c.<n>` identifier). Required for display, selection and presentation flows during the DOME sunset window.

### Fixed

- **OID4VP — Holder JWK fallback chain** (`Oid4vpEngineService.resolveHolderJwk`): when the selected credential lacks `cnf.jwk`, the engine now derives the holder public key from `cnf.kid` (legacy SD-JWT format with a `did:key` URI) or from `vc.credentialSubject.mandate.mandatee.id` (W3C VCDM) before bailing out. Aligns the wallet with the same fallback chain used by the verifier's `CryptographicBindingValidator`, enabling presentation of DOME legacy credentials that do not embed the holder JWK explicitly.

## [3.8.10] - 2026-06-18

### Fixed

- **OID4VCI authorization code flow — DOME cross-origin**: revert browser-navigation and popup workarounds (PR #126, #127). The root fix is in `eudistack-core-issuer`: `CorsWebFilter` now runs as a standalone bean at highest precedence, guaranteeing `Access-Control-Allow-Origin` on the 302 response from `/oid4vci/v1/authorize`. The wallet restores the original XHR-based approach (`HttpClient.get` + `response.url`), which works without browser navigation or popups.

## [3.8.7] - 2026-06-18

### Changed

- **URL resolution — removed canonical/non-canonical branching**: `UrlResolverService` no longer checks `isCanonicalDomain()` to pick between `/business-wallet/` and bare-origin paths. `serverUrl()` and `websocketUrl()` always apply the `/business-wallet` prefix (env override via `server_url` / `websocket_url` still wins). `walletDiscoveryPath()` method removed; its value is now the compile-time constant `WALLET_DISCOVERY_PATH` in `api.constants.ts`. All consumers (`authInterceptor`, `HttpErrorInterceptor`, `HttpWalletDiscoveryGateway`) updated accordingly.

## [3.8.5] - 2026-06-18

### Changed

- Remove cross-tenant offer validation

## [3.8.5] - 2026-06-17

### Fixed

- **OID4VP — W3C VC presentation**: `Oid4vpEngineService` now resolves the holder ID from both VCDM 1.1 (`payload.vc.credentialSubject.id`) and VCDM 2.0 (`payload.credentialSubject.id`) JWT structures before falling back to the `sub` claim. Previously, credentials issued in VCDM 2.0 format (no `vc` wrapper) always failed with "Missing holder id in selected credential".

## [3.8.4] - 2026-06-17

### Changed (2026-06-17)

- **Wallet API URL resolution** is resolved with the appropiate canonical or non-canonical URL.
- Updated custom-domain.json model.

## [3.8.3] - 2026-06-15

### Added (2026-06-15)

- Added `cgcom` to the list of known tenants.
- **Custom-domain tenant resolution (`TenantService`)**: the app now resolves the active tenant via a two-step lookup — first from the hostname subdomain (existing behaviour), then from `/assets/tenants/custom-domain.json` (a `{ "hostname": "tenantId" }` map) when the subdomain does not match a known tenant. The resolved tenant (or `null` for unknown origins) is stored in a `Signal<string | null>` initialised before theme loading and consumed by `ThemeService`, `tenantGuard` and `TenantNotFoundPage`.

### Changed (2026-06-15)

- **`tenants.constants.ts`**: reduced to data-only (`KNOWN_TENANTS`, `FALLBACK_TENANT`); resolution functions moved to `TenantService` as private methods.
- **`tenantGuard`**, **`tenantNotFound`**, **`credentialOfferService`**: read the resolved tenant signal from `TenantService` instead of re-deriving it from the hostname on every navigation.
- **Service Worker cache (`ngsw-config.json`)**: `/assets/tenants/custom-domain.json` added to the `config` freshness group (1 h TTL, maxSize increased to 10).

## [3.8.2] - 2026-06-08

### Fixed

- **Auth interceptor — token expiry**: `authInterceptor` now intercepts 401 responses from the own-backend and calls `forceLogout()`, redirecting the user to the login screen. Previously, an expired access token returned a raw 401 error with no session cleanup — the user saw an error but was never redirected.

## [3.8.1] - 2026-06-03

### Fixed

- **`WalletDiscoveryService`**: changed discovery endpoint from `/.well-known/wallet-config-metadata` to `/business-wallet/.well-known/wallet-config-metadata` to align with EBW base-path and eliminate the need for special nginx/CloudFront routing.
- **Auth — browser mode register**: `LoginPage` now shows "Create Passkey" button (`LocalAuthService.setupPasskey()`) on `/auth/register` when no passkey exists on the device, instead of incorrectly showing "Sign in with Passkey".
- **Auth — browser mode titles/subtitles**: corrected per-state titles and subtitles for both login and register states in browser mode.
- **Auth — server mode step 3b**: passkey setup on a new device (step 3b) now shows "Register your device" title instead of "Welcome back".

## [3.8.0] - 2026-06-02

### Added

- **Server-side wallet mode** (`wallet_mode=server`): `key-storage.provider.factory.ts` dynamically selects `ServerKeyStorageProvider` when the EBW reports server mode, keeping `PasskeyPrfKeyStorageProvider` for browser mode. No change to browser-mode behaviour.
- **`ServerKeyStorageProvider`**: full implementation — `generateKeyPair` sends OID4VCI context (`format`, `supported_algs`, `issuer_identifier`, `c_nonce`) to `POST /api/v1/keys/generate`; `buildPresentationJws` delegates KB-JWT and VP-envelope signing to `POST /api/v1/keys/{keyId}/sign`; `resolveKeyIdByKid` resolves key IDs from `GET /api/v1/credentials`.
- **OID4VCI issuance (server mode)**: `oid4vci.engine` passes `OID4VCIKeyGenContext` to `generateKeyPair` and uses the pre-built `jws_proof` returned by the EBW directly — no local signing step.
- **OID4VP presentation (server mode)**: `oid4vp.engine.signJwt` delegates full JWS construction to `buildPresentationJws` when available, keeping the existing browser-mode path intact.
- **`FinalizeIssuancePayload`**: new optional fields `holderKeyId` and `holderKid` propagate the EBW key reference through the issuance flow so the credential can be linked server-side.

### Changed

- **Unified auth UI**: both `/auth/login` and `/auth/register` routes now load `LoginPage` (single component). Entry screen title changed to "Register your device"; passkey step title is "Welcome back".
- **i18n** (`en.json`, `es.json`, `ca.json`): 10 unused `auth.register.*` keys removed; `auth.login.title-welcome` added for the passkey step.

### Fixed

- **`DpopService`**: always uses `PasskeyPrfKeyStorageProvider` for ephemeral DPoP keys regardless of `wallet_mode` — prevents accidental routing to the EBW's holder-key endpoint.

### Removed

- **`RegisterPage`** (`register.page.ts`, `register.page.scss`) — replaced by unified `LoginPage`. 693 lines removed.

## [3.7.4] - 2026-05-31

### Fixed

- **`dayjs` imports**: migrated from named to default import across `credential-verification.service.ts`, `credentials.page.ts` and `vc-view.component.ts` to align with the CommonJS module format of `dayjs`.
- **`tsconfig.json`**: enabled `esModuleInterop` and `allowSyntheticDefaultImports` to support default imports from CommonJS modules without compile errors.

## [3.7.3] - 2026-05-28

### Fixed

- **Wallet discovery URL** (`HttpWalletDiscoveryGateway`): use `window.location.origin` as base
  for the well-known endpoint instead of a hardcoded prefix that broke cross-origin deployments.
- **`WalletConfigMetadataDto`**: remove stale fields (`version`, `natural_persons_only`,
  `supported_credentials`) and align DTO to the current EBW contract
  `{ wallet_mode, key_manager }` (EUDISTACK-412 / EUDISTACK-119).

## [3.7.2] - 2026-05-28

### Changed

- Migrated Angular build target from the legacy `browser` builder to the `application` builder (`@angular-devkit/build-angular:application`), aligning with the Angular 19 default and producing the `browser/` output subfolder expected by CI/CD.

## [3.7.1] - 2026-05-19

### Changed

- Accept gx.labelcredential.w3c.2 instead of gx.labelcredential.w3c.1.

## [3.7.0] - 2026-05-18

### Added

- **Wallet mode discovery** (EUDISTACK-502, US-009): new `WalletDiscoveryService` resolves
  `wallet_mode` at runtime by calling `GET /business-wallet/.well-known/wallet-config-metadata`
  before any Angular route activates. Implemented as an `APP_INITIALIZER` (AD-1). Result is
  stored in a reactive signal, exposed via `mode()` for synchronous downstream reads (AC-009.5b).
- `HttpWalletDiscoveryGateway`: HTTP adapter for the EBW well-known endpoint with a 2 s defensive timeout (AC-009.4c)
  and shape validation (AC-009.2, AC-009.3).
- `walletDiscoveryInitializer`: `APP_INITIALIZER` factory — never rejects; falls back silently
  on any network or HTTP error (AC-009.4, AD-2).
- Silent fallback chain: well-known failure â†’ `environment.wallet_mode` â†’ default `'browser'`
  (AC-009.4aâ€“e, AD-5). Emits `console.warn` + telemetry on every fallback.
- Discovery result is memoized per session — exactly one HTTP request regardless of route
  navigation count (AC-009.5a, AD-3).

### Changed

- `AUTH_SERVICE_PROVIDER`: migrated `wallet_mode` read from static `environment.wallet_mode`
  to `WalletDiscoveryService.mode()` (AC-009.6).
- `WalletService.isBrowserMode`, `SettingsPage.isServerMode`, `DevicesPage.isServerMode`:
  same migration — all downstream consumers now read from the resolved signal (AC-009.6).
- Service Worker (`ngsw-config.json`): added `well-known-ebw` data group with freshness
  strategy to prevent the SW from serving a stale discovery response from cache (AC-009.1).

## [3.6.9] - 2026-05-18

### Fixed

- Fixed the Send Logs button flow on Safari and installed PWA contexts.

## [3.6.8] - 2026-05-18

### Fixed

- Ensure cards are visible and add `ionViewWillEnter` lifecycle method for loading credentials

## [3.6.7] - 2026-05-14

### Fixed

- Updated the credential selection message on the vc-selector page.
- Added a white background behind the logo when no dark-mode compatible RP Metadata logo is available, improving visibility in fallback scenarios.

## [3.6.6] - 2026-05-13

### Fixed

- Settings: "Wallet type" and "About" are now displayed as static text, not tappable rows.
- VC select: renamed screen title from "Credential Request" to "Select Credential" (en).

## [3.6.5] - 2026-05-13

### Fixed

- QR scanner frame now correctly matches the camera video size on desktop

## [3.6.4] - 2026-05-13

### Added

- **VC Selector**: Integrated verifier information display within the `vc-selector` view to improve transparency during credential selection.
- **Testing**: implemented new test suites for `vc-selector` page specifically targeting metadata rendering and edge cases.
- Added 5 new tests for single-instance service to cover the new logic for installed PWA and follower notification.

### Fixed

- **Single-instance:** Ensure installed PWA shows the duplicate-instance UI instead of silently closing; follower now notifies leader and renders a contextual message in standalone mode.

## [3.6.3] - 2026-04-30

### Fixed

- **iOS onboarding step 1 — corrected icon and copy to "three dots"** (EUDI-045 US-008).
  Step 1 of the install wizard previously described the Safari more-options control as a
  "down arrow" (`chevron-down-outline` icon). On modern iOS Safari, the actual control is
  a three-dots ellipsis button next to the address bar. Icon changed to `ellipsis-horizontal`
  and copy reworded in `en.json`, `es.json`, `ca.json` to match the real control name and
  position. Files: `ios-install-onboarding.page.ts`, `src/assets/i18n/{en,es,ca}.json`.

## [3.6.2] - 2026-04-30

### Fixed

- WCAG 2.1 AA compliance improvements (PRB-002 F-H08). Added missing ARIA attributes to icon-only buttons/images, hid decorative icons from screen readers, and fixed heading hierarchy in settings.

## [3.6.1] - 2026-04-30

### Changed

- **iOS PWA install onboarding wizard — refined steps for credential offer flow (EUDI-045 US-008)**.
  Wizard now guides the user end-to-end from "open the email link in Safari" all the way to the wallet
  receiving the credential. Step list reworked to:
  1. Tap the down arrow in Safari (open the options menu — replaces the previous "tap Share" first step,
     which was misleading on iOS layouts where Share is hidden inside the more-options menu)
  2. Tap the Share button
  3. Tap "Add to Home Screen"
  4. Tap "Add"
  5. Open Wallet from your home screen
  6. Scan the QR from inside Wallet
     Step 6 explicitly tells the user to use Wallet's `EscÃ¡ner QR` / `QR Scan` option — not the iPhone
     native camera — because scanning from the OS camera reopens Safari and loses the offer due to the
     Safari â†” standalone storage isolation. Title and subtitle updated to frame the wizard as the
     credential activation flow rather than a generic install prompt. i18n keys renumbered `step1`â€“`step6`
     in `en.json`, `es.json`, `ca.json`.

- **QR scan support for `authorization_request=` URLs (proximity verifier same-device flow)**
  (`credentials.page.ts`). `qrCodeEmit()` now extracts the inner `openid4vp://` URI from
  HTTPS callback URLs that carry it as the `authorization_request` query parameter (the format the
  proximity verifier puts in its QR codes). Previously these URLs were rejected by
  `isSupportedQrContent` because `request_uri=` was URL-encoded inside the query value, which made
  the literal-substring check miss. Pattern added: `qrCode.includes('authorization_request=')`.

## [3.6.0] - 2026-04-29

### Added

- **iOS PWA install onboarding wizard (EUDI-045 US-008)** — iOS Safari users in browser mode are now gated by a 4-step wizard before reaching the auth flow. The wizard explains how to add the wallet to the home screen via Safari's "Add to Home Screen" option, preventing data loss caused by iOS standalone PWA storage isolation (IndexedDB, localStorage, and cookies are fully isolated from the Safari browser context). Detection excludes Chrome iOS (`CriOS`), Firefox iOS (`FxiOS`), and Edge iOS (`EdgiOS`), since only Safari can install PWAs on iOS. Users who have already bootstrapped their wallet (`PasskeyStoreService.hasPasskey()`) see an adapted variant reminding them to reopen from the home screen icon. A "Continue anyway" escape hatch is available via confirmation dialog; dismissal is session-scoped (`sessionStorage`) so the wizard reappears on the next visit.
- **Telemetry stub** — anonymous telemetry events (`ios_onboarding_shown`, `ios_onboarding_dismissed`, `ios_pwa_installed`) logged in dev mode via `TelemetryService`; no-op in production until a backend endpoint is wired.
- **Standalone divergence banner** — in server mode, if the wallet is opened in standalone but has no passkey stored, a contextual warning banner is shown on the register page informing the user of the storage isolation risk (AC-008.8).
- **i18n** — new `ios-install.*` keys added to `en.json`, `es.json`, and `ca.json`.

## [3.5.0] - 2026-04-28

### Added

- Add tests for single-instance and auth service.
- Unit tests for `CredentialOfferService` tenant validation.

### Fixed

- **PasskeyPrf key storage** — wallet always uses `PasskeyPrf` key storage until EUDI-041 (key management) is ready, preventing fallback to weaker storage in server mode.
- **Passkey handling for device registration** — improved passkey flow and user-facing error states during device registration to avoid dead-ends when the authenticator interaction fails.
- **OTP input** — removed spurious `completed` event emission that triggered double-submit in some flows.
- **`settings.page.spec.ts`** — added `ThemeService` stub (null snapshot) to `TestBed`. The spec was failing in CI with `NullInjectorError: No provider for HttpClient` since commit 596f3a0 because `ThemeService` injects `HttpClient` and the spec did not provide it.
- **OID4VCI `redirect_uri` multi-tenant** — removed the build-time `OID4VCI_REDIRECT_URI` variable. The same bundle is deployed to all tenants and `redirect_uri` is now derived at runtime from `window.location.origin`. Root cause of the reported 504: the hardcoded host (`wallet-stg.altia.eudistack.net`) did not resolve in DNS after EUDI-094.
- **Multi-tab (Single Instance)** — fixed infinite login redirection loop in the main tab when a second Wallet tab was opened; secondary tab now correctly detects the leader and halts cleanly without corrupting session tokens.

### Changed

- **PRF handling streamlined** — refactored PRF key derivation path to consolidate biometric prompt triggers; duplicate prompts in multi-step flows eliminated.
- **Logout process** — streamlined logout to clear session state in a single pass; removed intermediate redirect steps that caused flicker on some devices.
- **Registration and login pages** — removed steps bar component; replaced with inline progress cues to reduce visual noise.
- **Button styles** — updated primary/secondary button styles for consistency across auth screens.
- **Wallet API URLs derived from `window.location`** — `server_url` and `websocket_url` are now derived from the origin at runtime. This allows the same bundle to serve all tenants, assuming CloudFront/nginx proxies `/business-wallet/*` to the corresponding tenant's EBW.
- **Multi-tab single-instance** — simplified single-instance handling: removed unreliable cross-tab focus attempts; duplicate tabs now show a clear "close this tab" UI; deep-links are processed by the already-open tab.

## [3.4.0] - 2026-04-28

### Added

- **Cross-tenant credential offer validation** — `CredentialOfferService` now validates that the credential offer belongs to the current tenant, rejecting cross-tenant offers with a dedicated error message and i18n keys.
- **Session master handling for PRF** — implements session master key derivation to reuse existing PRF material across operations, reducing the number of biometric prompts required per session.
- **Registration flow `mode` parameter** — registration route accepts a `mode` query param to distinguish device-passkey vs browser flows; UI text updated accordingly for clearer user guidance.
- **Settings â†’ Wallet type badge** — the Settings page now shows a wallet mode indicator (`EUDIW` when `wallet_mode === 'browser'`, `Business Wallet` when `wallet_mode === 'server'`). Allows the user to distinguish at a glance which type of wallet they are operating in, aligned with the public documentation (`docs.eudistack.net`).
  - `settings.page.{ts,html}` — nuevo `walletModeKey` y `<ion-badge>` justo encima del item _About_.
  - `i18n/{en,es,ca}.json` — claves `settings.wallet-mode-label`, `wallet-mode-eudiw`, `wallet-mode-business`.
- **Settings â†’ Knowledge base link** — item visible cuando el `theme.json` del tenant define `content.knowledgeBaseUrl`. Todos los tenants EUDIStack ahora apuntan a `https://docs.eudistack.net` (excepto DOME, que mantiene su KB propia).

### Fixed

- **`appVersion` hardcoded to 3.0.0** — `environment{,.production}.ts` and `package.json` had been out of sync for several releases; _About_ always showed `v3.0.0` regardless of the deployed bundle. Bumped to `3.4.0` in all three files (follow-up: derive `appVersion` from `package.json` at build-time to avoid future omissions).
- **`settings.page.spec.ts`** — added a `ThemeService` stub (null snapshot) to the `TestBed`. The spec was failing in CI with `NullInjectorError: No provider for HttpClient` since commit 596f3a0 (knowledge base link), because `ThemeService` injects `HttpClient` and the spec did not provide it.

### Changed (Wallet API URLs derived from window.location — multi-tenant)

- **`env.template.js`** / **`environment.production.ts`** — `server_url` and `websocket_url` are now derived from the origin at runtime (`${window.location.origin}/business-wallet` and `ws(s)://` variant for the WebSocket). Allows the same bundle to serve all tenants (`sandbox-stg`, `kpmg-stg`, `dome-stg`, â€¦) assuming CloudFront/nginx proxies `/business-wallet/*` to the corresponding tenant's EBW (EBW will expose `/business-wallet/api/v1/...` when it goes into production).
- **`.github/workflows/deploy.yml`** — removed `WALLET_API_EXTERNAL_URL` and `WALLET_API_WEBSOCKET_EXTERNAL_URL` from the `env.js` generation step. GitHub Variables deleted in the `stg` environment.
- **`src/assets/env.js`** — commented that in local dev the explicit override to `http://localhost:8083/wallet` is maintained.
- âš ï¸ EBW not active in sandbox-stg yet; when deployed it must respond under `/business-wallet/api/*` on the same origin as the SPA per tenant.

### Changed (Multi-tab single-instance)

- Simplified single-instance handling: removed unreliable cross-tab focus attempts and now duplicate tabs show a clear "close this tab" UI; deep-link routing was fixed so deep-links are processed by the already-open tab.

### Added

- Add tests for single-instance, and auth service.
- **Wallet Scanner**: Support for OID4VCI indirect flow. The wallet can now process HTTPS QR codes by extracting the `credential_offer_uri` parameter, ensuring interoperability with native device cameras and browser-based redirections.

### Fixed (OID4VCI redirect_uri multi-tenant)

- **`env.template.js`** / **`.github/workflows/deploy.yml`** — removed the build-time `OID4VCI_REDIRECT_URI` variable (GitHub Variable also deleted). The same bundle is published to all tenants (`sandbox-stg`, `kpmg-stg`, `dome-stg`, â€¦) and the `redirect_uri` is derived at runtime from `window.location.origin` via the existing fallback in `environment.production.ts`. Cause of the reported 504: the fixed host (`wallet-stg.altia.eudistack.net`) did not resolve in DNS after EUDI-094.
- **`environment.production.ts`** — documented the dynamic derivation by origin.
- **`src/assets/env.js`** — local fallback aligned with the new contract (empty string).
- Follow-up: [EUDISTACK-170](https://eudistack.atlassian.net/browse/EUDISTACK-170) — validar `redirect_uri` contra allowlist por tenant en el Issuer (hoy acepta cualquier valor enviado en el PAR).

### Fixed (Multi-tab single-instance)

- **Multi-tab (Single Instance):** Fixed a critical issue that caused an infinite login redirection loop in the main tab when the user opened a second Wallet tab. Now, the secondary tab correctly detects the leader and cleanly halts its execution (`dispose()`) without corrupting session tokens or emitting erroneous navigation events.

### Pending (EUDI-094 multi-tenant rollout)

- E2E OID4VCI flow against same-origin Issuer (`/issuer/*`) still to be
  validated on STG with real tenant (scheduled 2026-04-24). No code
  change anticipated; expected to be green post verifier redeploy.

## [3.3.0] - 2026-04-23

### Changed (EUDI-094 — runtime per-tenant theme from shared bucket)

- **`theme.service.ts`** — `load()` resolves the tenant from `window.location.hostname` with `resolveTenant()` and requests `/assets/tenants/<tenant>/theme.json` (absolute URL, shared bucket served by CloudFront). Legacy `assets/tenant/*` paths within the theme are rewritten to `/assets/tenants/<tenant>/*`. Helper `isRelativeAssetPath` renamed to `isSafeAssetPath`; new `toAbsoluteAssetUrl` helper for the PWA manifest.
- **`index.html`** and **`tenant-not-found.page.html`** — default favicon is now the product one (`assets/icons/pwa-192x192.png`) instead of referencing `assets/tenant/*`. `ThemeService` dynamically injects the tenant's favicon after resolving it.
- **`ngsw-config.json`** — `/assets/tenants/**` excluded from asset prefetch; the tenant theme is cached in dataGroup with freshness (1h).
- **`.github/workflows/deploy.yml`** — removed build-time injection of tenant assets and the `tenant` input. The build is now unique and published to `s3://.../wallet/`; all STG CloudFront distributions for the environment are invalidated.
- **`.github/workflows/release.yml`** — the release triggers `deploy.yml` automatically after the tag without parameterizing the tenant (a single deploy serves all tenants).

## [3.2.0] - 2026-04-23

### Changed (EUDI-094 — theme loaded from single deploy-time asset)

- **`theme.service.ts`** — `load()` now loads a single `assets/theme.json` and removes the runtime fallback (`isKnownTenant` + `resolveTenant`). Per-tenant customization is resolved in CI: `.github/workflows/deploy.yml` copies `eudistack-platform-assets/tenants/<TENANT>/theme.json` to `assets/theme.json` and `tenants/<TENANT>/*` to `assets/tenant/` before the S3 upload. `rewriteAssetPaths()` is simplified to normalize absolute `/assets/...` routes to relative (no tenant interpolation).
- **`index.html`** and **`tenant-not-found.page.html`** — default favicon migrated from `favicon.png` to `favicon.svg`, aligned with the `eudistack-platform-assets` structure (all tenants expose `favicon.svg`).

## [3.1.2] - 2026-04-23

### Fixed (EUDI-064 post-release — env suffix in tenant resolution)

- **`tenants.constants.ts`** — `resolveTenant()` now removes environment suffixes `-stg`, `-dev`, `-pre` before the `KNOWN_TENANTS` lookup. Motivation: on STG the host is `sandbox-stg.eudistack.net` and the `isKnownTenant` guard returned `false`, redirecting the user to `/tenant-not-found`. Replicates the logic already performed by `TenantDomainWebFilter` in the backend (core-issuer) and aligns with the same fix in the Credential Manager MFE.
- **`buildFallbackUrl()`** — preserves the environment suffix of the current host when reconstructing the fallback URL. Prevents a user in STG from jumping to PROD.
- **`theme.service.ts`** — replaced ad-hoc `hostname.split('.')[0]` with `resolveTenant()`.
- **`tenant-not-found.page`** — added a logo to the screen (previously there was only text).

## [3.1.1] - 2026-04-21

### Changed

- Credential schemas (`src/assets/schemas/*.json`) are now synced from `eudistack-platform-dev/dev-tools/schemas/` on every `prestart`/`prebuild` via `scripts/sync-schemas.js` (extracted from inline `package.json` one-liner). Platform-dev is the single source of truth; the directory is git-ignored.
- CI and Deploy workflows sparse-checkout `eudistack-platform-dev` as a sibling so the sync step has a real source on every build.

### Added

- Login and register with Wallet EBS in server mode

### Fixed

- `httpTranslateLoader` spec expected absolute `/assets/i18n/en.json` but the loader was changed to relative (`assets/i18n/`) in 11366b3 for `base-href=/wallet/` compatibility. Updated the spec assertion to match.
- `sync-schemas` script exits with error when canonical schemas are missing instead of falling back silently to stale bundled copies.
- Improved rear camera detection for iOS and now the rear camera is selected by default.

### Removed

- 8 legacy schemas absent from canonical source: `eu.europa.ec.eudi.{employee,pid,por}.1.{json,profile.json}` and orphan `learcredential.{employee,machine}.w3c.1.profile.json`.

## [3.0.2] - 2026-04-20

### Changed

- Standardize query parameter detection to `credential_offer_uri` to align with OIDC4VCI standards.
- Integrate `CredentialOfferService` to correctly parse and decode nested/double-encoded offer URIs.

## [3.0.1] - 2026-04-17

## [3.1.0] - 2026-04-20

### Added (Interaction tokens)

- Brand-independent CSS tokens `--ui-caret`, `--ui-focus-ring`, `--ui-focus-ring-rgb`, `--ui-selection-bg`, `--ui-selection-fg` in `variables.scss`. Guarantee WCAG AA contrast regardless of tenant branding.
- Global `::selection` rule in `globalDefault.scss` using the new interaction tokens.

### Fixed (Interaction tokens)

- Replace broken `caret-color: var(---primary-color)` (triple-dash typo) with `var(--ui-caret)` in `OtpInputComponent` and the register page.

### Added (EUDI-064: Tenant validation)

- **`tenantGuard`** — Angular route guard that validates tenant exists before rendering protected routes.
- **`TenantNotFoundPage`** — user-friendly error page for unknown tenant subdomains.
- **`tenants.constants`** — central registry of valid tenants.
- `error-handler.interceptor`: redirect to tenant-not-found on tenant 404.
- `theme.service`: handle tenant-not-found theme state.
- i18n keys for tenant-not-found page (ca/en/es).

### Added

- **RFC 9901 compliant SD-JWT parser** — Rewrite `SdJwtParserService` with digest-based disclosure resolution at any nesting depth. Synchronous pure-JS SHA-256. (EUDI-012)
- **Mandate wrapper SD-JWT schemas** — Updated `learcredential.employee.sd.1.json` and `learcredential.machine.sd.1.json` with nested mandate structure. (EUDI-012)
- **Single-instance PWA** — `SingleInstanceService` (BroadcastChannel leader election) + `launch_handler: navigate-existing` in manifest. Subsequent tab opens are absorbed by the existing tab; the user is always re-authenticated before any protocol flow.
- **SW auto-update** — `SwUpdateService` activates new Service Worker versions immediately on `VERSION_READY` to prevent zombie workers.
- **Nginx no-cache headers** — `index.html`, `manifest.webmanifest`, `ngsw.json` and `ngsw-worker.js` served with `Cache-Control: no-store` to prevent stale asset serving after deployments.

### Fixed

- **Credential card showing mandator instead of mandatee** — Aligned W3C credential type versions from `.w3c.4`/`.w3c.3` to `.w3c.1` matching the schema `credential_configuration_id`. Fixes schema registry lookup failure that caused `summary_claims` to be ignored.
- **PWA install race condition (EUDI-402)** — Deterministic `installDecision$` observable prevents the install screen from being skipped on first load in STG.
- **"Close tab" button non-functional** — Duplicate-tab UI close button now works; falls back to keyboard shortcut hint if the browser blocks `window.close()`.

### Changed

- **EUDI-013:** Rename credential type IDs: `learcredential.employee.w3c.1` â†’ `.w3c.4`, `learcredential.machine.w3c.1` â†’ `.w3c.3`
- **EUDI-013:** Update asset schema files to match new credential type IDs
- Update style files to apply tenant text color in platform-assets.
- Back the primary color for verify button (it changed the contrast color in the commit 46bfd21).
- Remove --action-primary CSS variable and its hue/lightness computation function, using --primary-color instead.
- Remove color variables from theme.service.ts that duplicated values already defined in variables.scss.
- Add brand-independent neutral color variables to variables.scss.

### Removed

- Removed several unused dependencies from the repository (cleaned up `package.json` and removed unused libraries):
  - `@simplewebauthn/browser`
  - `@zxing/browser`
  - `wallet-ui`
  - `@babel/plugin-proposal-decorators`
  - `jasmine-spec-reporter`
  - `ng-mocks`

### Fixed

- Clean up mixed/incorrect translations across EN/ES/CA.
- Fixed popup after vc delete.
- Fix credential detail modal and verification modal closing incorrectly when the browser back button is pressed.
- Dark theme.
- Translate revoke state URL from vc detail modal to verification detail modal.
- Fix minor spelling issues in es/ca/en.
- Remove unnecessary white bar from the `vc-selector`.
- Fix asymmetric spacing on credential card in the vc-view for mobile display.
- Don't open VC details when selecting one to login.
- Show error alert and navigate to credentials page when no valid credentials are available in vc-selector.
- Fix textarea highlight overflow and align padding with manual send button.
- Remove the revoke URL text and button from the verification modal.
- Use translation labels for verification text.
- Enable touch scroll in settings page.
- Fixed keyboard input and navigation logic to prevent character duplication and improved state synchronization for pasting.
- Fixed an issue causing double login prompts when submitting invalid credentials to the verifier by preventing unintended logout on error.
- Show error alert when scanning unsupported or invalid QR content, preventing processing of unrelated data.
- Improve language selector reliability: selecting a language now works consistently when clicking anywhere on the row, not only on the radio circle.

## [3.0.0] - 2026-03-24

### Added

- Add `tenantDomain` field to Theme interface and expose it as a public getter in ThemeService.
- Add per-context color tokens in ThemeService (header, card, button, auth overrides) for tenant-specific theming.
- Add DoctorID credential type support (`doctorid.sd.1`) with type registry, schema registry, normalizer, and type map.
- Add credential status propagation via `statusChanged` event in VcViewComponent.
- Add Dependabot configuration for npm security updates and GitHub Actions.
- Add PR template with EUDI closing tasks checklist.
- Align CI/CD workflows: build automatic (with Jest coverage), deploy and release manual.

### Changed

- Move branding configuration (colors, logo, favicon, default language) from env.js to theme.json for multi-tenant runtime theming.
- Remove branding variables from env.template.js, env.js, and global.d.ts Window type.
- Replace hardcoded `action-primary` and `rgba(37,99,235,...)` colors with CSS custom properties across auth, home, tabs, vc-selector, and vc-view SCSS files.
- Move privacy blur from entire card body to card fields only (card title remains visible).
- Improve revoked/expired credential card styling with per-element opacity instead of whole-card dimming.
- Fix SVG asset path to source from ionicons node_modules.
- Set default favicon path in index.html (`assets/tenant/favicon.png`).

### Fixed

### Security

- Add hex color validation in ThemeService to prevent CSS injection via theme.json.
- Add relative path validation for favicon and PWA icon URLs to prevent external URL hijacking.
- Type `updateCredentialStatus` chain with `LifeCycleStatus` instead of `string`, removing `as any` casts.
- Remove direct signal input mutation in VcViewComponent; parent now owns state changes.

## [2.1.1](https://github.com/in2workspace/in2-issuer-ui/releases/tag/v2.1.1)

### Changed

- The OID4VCI and OID4VP flows use the Web Crypto API and the Indexed DB for the signature.

## [2.1.0](https://github.com/in2workspace/in2-issuer-ui/releases/tag/v2.1.0)

### Added

- Enable optional OID4VCI flow which generates signature Web Crypto API and stores it in the browser (dev-mode).

## [2.0.10](https://github.com/in2workspace/in2-issuer-ui/releases/tag/v2.0.10)

### Changed

- Make the selected tab bar button color depend on the secondary custom color.

## [2.0.9](https://github.com/in2workspace/in2-issuer-ui/releases/tag/v2.0.9)

### Changed

- Make primary and secondary ionic color variables fully configurable.

## [2.0.8](https://github.com/in2workspace/in2-issuer-ui/releases/tag/v2.0.8)

### Changed

- Configure logo and favicon using the `ASSETS_BASE_URL` environment variable combined with asset-specific paths.

## [2.0.7](https://github.com/in2workspace/in2-issuer-ui/releases/tag/v2.0.7)

### Added

- Altia and ISBE favicons.

### Changed

- Rename DOME favicon.

## [v2.0.6](https://github.com/in2workspace/in2-wallet-ui/releases/tag/v2.0.6)

### Fixed

- Add missing translations.

## [v2.0.5](https://github.com/in2workspace/in2-wallet-ui/releases/tag/v2.0.5)

### Fixed

- Add missing translations.

## [v2.0.4](https://github.com/in2workspace/in2-wallet-ui/releases/tag/v2.0.4)

### Fixed

- Fix "product offering" power action translation.

## [v2.0.3](https://github.com/in2workspace/in2-wallet-ui/releases/tag/v2.0.3)

### Fixed

- Add missing translations.

## [v2.0.2](https://github.com/in2workspace/in2-wallet-ui/releases/tag/v2.0.2)

### Changed

- Get PIN code description from i18n files, not from API websocket message.

## [v2.0.1](https://github.com/in2workspace/in2-wallet-ui/releases/tag/v2.0.1)

### Added

- Get default language from environment.

### Fixed

- Add missing translations.

## [v2.0.0](https://github.com/in2workspace/in2-wallet-ui/releases/tag/v2.0.0)

### Changed

- Changed VC card view.
- Request signature by credential procedure id.
- Issuer field can be string or object.

### Added

- Credential Status
- Show LEARCredentialMachine mandatee details.

### Fixed

- Don't show "Credentials not found" message while loading credentials.
- Don't show error popup when credential signature request fails.
- Fix error message when trying to login without credentials.

### Removed

- Scan button in credentials page.

## [v1.9.9](https://github.com/in2workspace/in2-wallet-ui/releases/tag/v1.9.9)

### Added

- Added loading spinner for async operations.

### Changed

- Don't close PIN popup on backdrop click.
- Disable device selector while selected device is being switched.

### Fixed

- Don't show credentials tab after clicking on scan button.
- Avoid error when switching devices.
- Show credentials list when scanner is open and credentials tab button is clicked.

## [v1.9.8](https://github.com/in2workspace/in2-wallet-ui/releases/tag/v1.9.8)

### Fixed

- Don't redirect to home when navigating right after login.

## [v1.9.7](https://github.com/in2workspace/in2-wallet-ui/releases/tag/v1.9.7)

### Fixed

- Fix error handling for auth errors

## [v1.9.6](https://github.com/in2workspace/in2-wallet-ui/releases/tag/v1.9.6)

### Fixed

- Fix delete credential endpoint.

## [v1.9.5](https://github.com/in2workspace/in2-wallet-ui/releases/tag/v1.9.5)

### Fixed

- In the credentials selector page, show the updated credentials list

### Changed

- Enhance credentials selector page: show a text indicating to select a credential and show the list in the same order than in credentials page

## [v1.9.4](https://github.com/in2workspace/in2-wallet-ui/releases/tag/v1.9.4)

### Changed

- Changed env variable name: "WALLET_API_EXTERNAL_URL" > "WALLET_API_INTERNAL_URL"

## [v1.9.3](https://github.com/in2workspace/in2-wallet-ui/releases/tag/v1.9.3)

### Fixed

- Changed support URL from "-prd.org" to ".eu"

## [v1.9.2](https://github.com/in2workspace/in2-wallet-ui/releases/tag/v1.9.2)

### Fixed

- Don't show popup for "No internet connection" error

## [v1.9.1](https://github.com/in2workspace/in2-wallet-ui/releases/tag/v1.9.1)

### Modified

- Modify API env variables names

### Fixed

- Don't enable logs if LOGS_ENABLED env var is false

## [v1.9.0](https://github.com/in2workspace/in2-wallet-ui/releases/tag/v1.9.0)

### Modified

- Modify configurable variables names, make some of them constants
- Remove unused images and ebsi references

## [v1.8.0](https://github.com/in2workspace/in2-wallet-ui/releases/tag/v1.8.0)

### Changed

- Unsigned credentials are now automaticly updated if issuer has signed them
- Added info button when credential is unsigned
- Minor visual adjustments

### Fixed

- Minor Fixes

## [v1.7.0](https://github.com/in2workspace/in2-wallet-ui/releases/tag/v1.7.0)

### Added

- Compatibility for LEARCredentialEmployee V2

## [v1.6.3](https://github.com/in2workspace/in2-wallet-ui/releases/tag/v1.6.3)

### Fixed

- Load translations on initialization

## [v1.6.2](https://github.com/in2workspace/in2-wallet-ui/releases/tag/v1.6.2)

### Fixed

- Camera selector
- Deactivate camera when switching fast between tabs

## [v1.6.1](https://github.com/in2workspace/in2-wallet-ui/releases/tag/v1.6.1)

### Added

- Added customized colors for navbar and logo.

## [v1.5.0](https://github.com/in2workspace/in2-wallet-ui/releases/tag/v1.5.0)

### Added

- New route to execute same-device credential issuance workflow.
- Timeout counter added to "Enter PIN" popup
- More informative messages in case of error in the process of sending PIN to get credential

## [v1.4.0](https://github.com/in2workspace/in2-wallet-ui/releases/tag/v1.4.0)

### Changed

- Refactor architecture to standalone.
- Changed callback page design.

### Fixed

- Fixed the persistent callback page when state is invalid or other reasons.
- Fixed routing issues.
- Fixed some styles.

## [v1.3.7](https://github.com/in2workspace/in2-wallet-ui/releases/tag/v1.3.7)

### Fixed

- Added clean refresh to logout.

## [v1.3.6](https://github.com/in2workspace/in2-wallet-ui/releases/tag/v1.3.6)

### Fixed

- Add expired view for credentials when the credential is expired.

## [v1.3.5](https://github.com/in2workspace/in2-wallet-ui/releases/tag/v1.3.5)

### Fixed

- Successful login and Error messages style.

### Updated

- Credential added message slyle.

## [v1.3.4](https://github.com/in2workspace/in2-wallet-ui/releases/tag/v1.3.4)

### Fixed

- Refresh credentials list after deleting credential.

### Updated

- No credentials and Settings views slyle.

## [v1.3.3]

### Fixed

- The Error popup is shown when the user has no credentials.

## [v1.3.2] - ()

### Fixed

- The Error popup is shown when the user has no credentials.
- Expiration messages of credentials view are hidden

## [v1.3.1] - ()

### Fixed

- Error popup isn't shown when an already used login QR is used.

## [v1.3.0] - ()

### Added

- Pop up error message on unsuccessful login.

### Updated

- Update an Angular and scanner version.

### Fixed

- Translations
- Multiple Vcs send.
- Camera remains activated when leaving scanner page.

## [v1.2.0] - (https://github.com/in2workspace/in2-wallet-ui/releases/tag/v1.2.0)

### Added

- New endpoint for credential retrieval.
- User alerts for credential status.
- Pop-up dialogs for user interactions.
- Improved accessibility for QR components.

### Fixed

- Error handling for 202 and 204 status codes.
- Default camera selection issues.
- Text corrections for better translations.

### Updated

- Refined page refresh and redirection logic.
- Enhanced button behavior and UI components.

## [1.1.0] - (https://github.com/in2workspace/wallet-ui/releases/tag/v1.1.0)

### Added

- New oidc login connection config.
- Support for GitHub Actions for CI/CD.
- Added SonarCloud for code quality.
- Improved OIDC compatibility.
- Websocket connection.
- Ebsi implementation.
- CBOR presentation Credential support.

### Fixed

- UI/UX issues.
- SonarCloud issues.
- Error handling issues.
- Translation issues.
- SonarCloud issues.

### Updated

- Verifiable Credential Interface.

### Deleted

- Registration
- User DID management

## [1.0.0](https://github.com/in2workspace/wallet-ui/releases/tag/v1.0.0) - 2023-11-21

### Added

- User registration
- User login
- User logout
- User QR Scanning
- User DID management
- User Verifiable Credentials management
- User Preferred Language management
- User preferred Scanning Camera management
