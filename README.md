<p align="center">
  <img src="docs/banner.svg" alt="DropPilot" width="100%">
</p>

# DropPilot

App de escritorio para Windows que sigue tus **Twitch Drops de Brawlhalla**: cuánto llevas de cada Drop, cuánto falta y cuáles están listos para reclamar. Mientras tanto, mantiene abierto en segundo plano un directo que participa en la campaña.

## Qué hace

- **Progreso de Drops:** lee tu inventario de Twitch y muestra cada campaña de Brawlhalla con el porcentaje y el tiempo restante de cada Drop.
- **Avisos:** te notifica cuando un Drop está listo. Reclamarlo es manual: el botón **Reclamar** abre tu inventario en Twitch.
- **Canal automático:** elige un directo participante de la campaña, lo reanuda si se pausa y cambia a otro si se apaga.
- **Segundo plano:** vive en la bandeja del sistema y mantiene el navegador de Twitch minimizado.

## Instalación

Requiere Windows 10/11, Chrome o Edge y Node.js 20+ (solo para generar el instalador).

1. Genera el instalador:

   ```bash
   npm install
   npm run package
   ```

2. Abre `release/DropPilot Setup <versión>.exe`. Se instala con un clic, sin permisos de administrador, crea el acceso directo en el escritorio y abre DropPilot.
3. La primera vez, inicia sesión en Twitch en la ventana del navegador que se abre.

El instalador no está firmado: si Windows muestra «Windows protegió tu PC», pulsa **Más información → Ejecutar de todas formas**.

Para desinstalar: **Configuración → Aplicaciones → DropPilot**.

## Uso

- **Iniciar / Detener** activa o pausa la supervisión del directo.
- **Abrir Twitch** muestra la ventana del navegador.
- Cerrar la ventana deja DropPilot en la bandeja. Para salir del todo: icono de la bandeja → **Salir**.

## Privacidad

DropPilot nunca ve tu contraseña: inicias sesión en Twitch tú mismo. La sesión se guarda en un perfil de navegador exclusivo de DropPilot (`%APPDATA%\droppilot`), separado de tu navegador personal. No usa servidores propios ni envía datos a terceros.

## Desarrollo

```bash
npm run dev    # modo desarrollo
npm test       # pruebas
```

La configuración está en [`src/shared/config.ts`](src/shared/config.ts) y el registro de eventos en `%APPDATA%\droppilot\droppilot.log`.

## Límites

- Depende de la web de Twitch: si cambia su diseño, la lectura del inventario o del reproductor puede necesitar ajustes.
- Solo funciona en Windows.
