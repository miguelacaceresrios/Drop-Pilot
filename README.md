<p align="center">
  <img src="docs/banner.svg" alt="DropPilot" width="100%">
</p>

# DropPilot

App de escritorio para seguir tus **Twitch Drops de Brawlhalla**: muestra el progreso de cada Drop, cuánto falta y cuáles están listos para reclamar. Mientras tanto, mantiene abierto un directo participante en segundo plano.

## Qué hace

- Lee tu inventario de Drops de Twitch y muestra el progreso de cada campaña.
- Elige un canal en directo que participe en la campaña y cambia de canal si se apaga.
- Funciona desde la bandeja del sistema, con el navegador de Twitch minimizado.
- Avisa cuando un Drop está listo. Reclamarlo es manual, desde Twitch.

No guarda contraseñas ni cookies: inicias sesión en Twitch tú mismo, en un perfil de navegador exclusivo de DropPilot.

## Uso

Requiere Windows 10/11, Node.js 20+ y Chrome o Edge.

```bash
npm install
npm run build
npx electron .
```

La primera vez, inicia sesión en Twitch en la ventana que se abre.

Otros comandos: `npm run dev` (desarrollo), `npm test` (pruebas) y `npm run package` (instalador).

La configuración está en [`src/shared/config.ts`](src/shared/config.ts).
