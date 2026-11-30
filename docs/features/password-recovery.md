# Feature `password-recovery` (recuperar contraseña)

Ruta de código: `src/app/features/auth/` (`forgot-password.component.ts`, `reset-password.component.ts`, `auth-card.component.ts`; specs junto a cada uno). Datos: `domain/models/password-reset.ts`, `domain/repositories/password-reset.repositories.ts`, `infrastructure/repositories/http-password-reset.repository.ts`.

La plataforma no guarda contraseñas: el backend genera un código de un solo uso, lo envía por correo y cambia la contraseña en el login corporativo de LOGYCA con su cuenta de servicio. El frontend solo presenta y envía.

## 1. Flujo

1. **Login** → «¿Olvidaste tu contraseña?» (`routerLink` a `/recuperar-contrasena`, siempre visible).
2. **`/recuperar-contrasena`** (`ForgotPasswordComponent`): correo (obligatorio, formato) → botón «Enviando…». Al aceptar (202) muestra el panel de confirmación: «Si el correo corresponde a una cuenta, recibirás un mensaje con un enlace válido por 30 minutos», qué hacer si no llega (revisar spam, esperar un minuto), «Pedir otro enlace» y «Volver a iniciar sesión». **Anti-enumeración**: el mensaje no repite el correo ni insinúa si existe; el backend responde siempre 202.
3. **Correo** → `/restablecer-contrasena#codigo=<código>`.
4. **`/restablecer-contrasena`** (`ResetPasswordComponent`): lee el fragmento, lo borra de la barra con `Location.replaceState` y valida el código. Fases: `checking` («Validando tu enlace…») · `rejected` (inválido, vencido o usado: explicación + «Pedir un enlace nuevo») · `failed` (red/5xx al validar: mensaje + «Reintentar») · `form` · `done`.
5. **Formulario**: correo enmascarado (`email_hint`), «Nueva contraseña» y «Confirmar contraseña» (`autocomplete="new-password"`, un botón mostrar/ocultar compartido, aviso de Bloq Mayús, reglas visibles: mínimo 8 caracteres y política de seguridad de LOGYCA, coincidencia). Botón «Cambiar contraseña» / «Cambiando…».
6. **Éxito**: «Tu contraseña fue cambiada. Ya puedes iniciar sesión.», aviso de que es la contraseña corporativa de LOGYCA (también la de otros servicios) y botón al login.

## 2. Endpoints (prefijo `/api/v1`, `Cache-Control: no-store`)

| Acción | Método y ruta | Respuesta |
|---|---|---|
| Pedir enlace | `POST /auth/password-reset/request` `{email}` | 202 `{data:{accepted:true}}`; 429; 503 `PASSWORD_RESET_DISABLED` |
| Validar | `POST /auth/password-reset/validate` `{code}` | 200 `{data:{valid, email_hint}}`; 404 `RESET_CODE_INVALID`; 410 `RESET_CODE_EXPIRED`; 409 `RESET_CODE_USED` |
| Confirmar | `POST /auth/password-reset/confirm` `{code, new_password}` | 204 (`ApiClient.postNoContent`); 422 `PASSWORD_POLICY_VIOLATION`/`PASSWORD_INVALID`; 404/410/409 de código; 502 `AUTH_PROVIDER_ERROR`; 503 |

## 3. Errores (todos visibles dentro de la pantalla)

Los textos salen del catálogo (`core/errors/error-catalog.ts`): `RESET_CODE_INVALID`, `RESET_CODE_EXPIRED`, `RESET_CODE_USED`, `PASSWORD_POLICY_VIOLATION`, `PASSWORD_INVALID`, `PASSWORD_RESET_DISABLED`; `AUTH_PROVIDER_ERROR` y el error de red ya existían. En la pantalla de pedir el enlace, cualquier 429 (`kind === 'rate-limited'`) se muestra como «Demasiados intentos, espera unos minutos antes de volver a pedir el enlace.» (el backend no define un código propio para el 429).
- Códigos rechazados al **confirmar** llevan a `rejected` (el formulario se descarta); los demás errores se muestran en una alerta dentro del formulario, que sigue disponible.

## 4. Seguridad y decisiones

- La contraseña vive solo en el formulario: no va a la URL (el código y la contraseña viajan en el cuerpo POST), ni a `localStorage`/`sessionStorage`, ni a logs; el formulario se resetea al terminar o al rechazar el enlace.
- El código se lee del fragmento y se borra de la URL al cargar; un fragmento ausente se trata como enlace inválido sin llamar al backend.
- **Rutas sin `guestGuard`** (decisión): con sesión abierta la persona también puede usar el enlace del correo (p. ej. cambiar la contraseña desde otro dispositivo o cuenta); un guard la redirigiría a su inicio y se perdería el código del fragmento. «Iniciar sesión» enlaza a `/login`, donde `guestGuard` ya lleva a quien tiene sesión a su inicio.
- Marco visual: `AuthCardComponent` (fondo punteado, tarjeta, logo, tokens `--c-*`, tema claro/oscuro) sin el panel de marca animado del login.

## 5. Abiertos [?]

- Contrato acordado con el backend, aún en construcción: falta probar contra la API real y en navegador (no hubo sesión de navegador al construir).
- La sesión abierta no se cierra al cambiar la contraseña (lo decide el backend).
