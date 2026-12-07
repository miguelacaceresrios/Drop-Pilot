<p align="center">
  <img src="docs/banner.svg" alt="DropPilot" width="100%">
</p>

# DropPilot

Monitor de escritorio para **Twitch Drops de Brawlhalla** con estética de OSD de dron FPV.

DropPilot abre Twitch en un navegador dedicado (Chrome o Edge), elige un directo de Brawlhalla con Drops activos y vigila que se siga reproduciendo, todo en segundo plano desde la bandeja del sistema.

> DropPilot no simula espectadores ni reclama recompensas automáticamente. El directo se reproduce de verdad en un navegador normal con tu sesión; tú inicias sesión manualmente y DropPilot no guarda contraseñas, cookies ni tokens.

## Características

- **Elige el canal solo:** busca en el directorio público de Brawlhalla un directo con la etiqueta *DropsActivados/DropsEnabled* (prioriza español, descarta repeticiones).
- **Cambia de canal** cuando el actual termina o Twitch pasa a mostrar clips.
- **Reanuda** el directo si se queda pausado.
- **Segundo plano:** vive en la bandeja del sistema; el navegador de Twitch se queda minimizado.
- **Avisos solo cuando hace falta** (sesión cerrada o error del reproductor).
- **Interfaz OSD:** `ARMED` / `NO SIGNAL` / `FAILSAFE`, tiempo de vuelo (tiempo viendo directos), canal y animación de arranque.
- Registro local de eventos en `%APPDATA%\droppilot\droppilot.log`.

## Requisitos

- Windows 10/11
- Node.js 20 o superior
- Google Chrome o Microsoft Edge

## Uso

```bash
npm install
npm run dev       # desarrollo
npm run build     # compilar
npx electron .    # ejecutar la versión compilada
npm run package   # generar instalador
npm test          # pruebas del monitor
```

La primera vez, inicia sesión en Twitch en la ventana del navegador que abre DropPilot. La sesión queda guardada en un perfil exclusivo de DropPilot, separado de tu navegador personal.

Cerrar la ventana la envía a la bandeja. Para salir del todo: icono de la bandeja → **Salir**.

## Configuración

En [`src/shared/config.ts`](src/shared/config.ts):

| Opción | Qué hace |
| --- | --- |
| `CATEGORY_URL` | Directorio de donde se eligen canales |
| `PREFERRED_TAG` | Etiqueta preferida al elegir canal (por defecto `Español`) |
| `AUTO_START` | Abre un canal y empieza a vigilar al iniciar |
| `AUTO_SWITCH_CHANNEL` | Cambia de canal cuando el actual se apaga |
| `AUTO_RESUME` | Reanuda el directo si se pausa |
| `MINIMIZE_BROWSER` | Mantiene el navegador de Twitch minimizado |
| `MONITOR_INTERVAL_MS` | Frecuencia de comprobación |

El icono se genera desde `public/icon.svg` con `npm run icons`.

## Límites

- La etiqueta de Drops la pone cada streamer; revisa tu [inventario de Drops](https://www.twitch.tv/drops/inventory) para confirmar el progreso.
- Si Twitch cambia su web, la detección puede necesitar ajustes.
- Mientras el navegador de DropPilot está abierto, escucha un puerto de depuración solo en `127.0.0.1`; otros programas de tu propio equipo podrían usarlo. Úsalo solo para Twitch.
