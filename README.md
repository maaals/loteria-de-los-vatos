# 🎟️ La Lotería de los Vatos

PWA para el grupo: un billete con hasta 10 décimos del Sorteo de Navidad, cada uno sube el suyo
(nombre + número) y el 22 de diciembre la app comprueba sola si ha tocado algo y cuánto.

## Qué hace

- **Billete**: la hoja con los 10 décimos, cuenta atrás hasta el sorteo y marcador con lo ganado.
- **Subir**: nombre, número, serie/fracción y foto opcional del décimo real, con vista previa en vivo.
- **Sorteo**: comprobación automática cada 3 minutos el día del sorteo (con la app abierta),
  botón «Comprobar ahora», ensayo general para probarla y formulario para meter los premios a mano
  si fallase la fuente automática.
- Instalable en el móvil y funciona sin conexión con los últimos datos.

## 1. Publicarla (GitHub Pages)

En el repositorio: **Settings → Pages → Source: Deploy from a branch → `main` / `(root)`**.
La app queda en `https://TU-USUARIO.github.io/NOMBRE-DEL-REPO/`.
En el móvil: abrir el enlace → «Añadir a pantalla de inicio».

## 2. Que los 8 veáis los mismos décimos (5 minutos, gratis)

Sin este paso la app funciona en *modo local*: cada móvil solo ve lo que se ha subido desde él.

1. Entra en <https://console.firebase.google.com> y crea un proyecto (sin Analytics).
2. Menú **Compilación → Realtime Database → Crear base de datos** (ubicación Europa, *modo de prueba*).
3. Pestaña **Reglas**, pega esto y publica:
   ```json
   { "rules": { "vatos": { ".read": true, ".write": true } } }
   ```
4. Copia la URL de la base de datos (pestaña **Datos**, algo como
   `https://xxxx-default-rtdb.europe-west1.firebasedatabase.app`) y pégala en `config.js`
   en `FIREBASE_URL`. Sube el cambio.

> Con esas reglas, cualquiera que conozca la URL puede leer y escribir. Para un grupo de amigos
> vale; no compartáis el enlace fuera del grupo.

## Sobre la comprobación de premios

- Los resultados se consultan en la API JSON pública de
  [pclemente/NumerosLoteriaNavidad](https://github.com/pclemente/NumerosLoteriaNavidad)
  (datos de RTVE, actualizados cada 5 minutos durante el sorteo). Es un servicio de terceros no
  oficial: si no respondiera, usad **«Introducir los premios a mano»**.
- Los importes son **por décimo (20 €)** y orientativos. El resultado válido es siempre el de la
  lista oficial de Loterías y Apuestas del Estado.
- A mano, la app calcula Gordo, 2º, 3º, cuartos, quintos, aproximaciones, centenas, dos últimas
  cifras y reintegro; la pedrea hay que indicarla en su casilla.
