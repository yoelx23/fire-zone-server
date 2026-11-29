# FIRE ZONE WebSocket server

Servidor de salas y presencia compatible con el protocolo `join` / `p` que usa el HTML de FIRE ZONE.

## Despliegue en Render

- Crear un servicio **Web Service** desde este repositorio.
- Runtime: Node.
- Build command: `npm install`
- Start command: `npm start`
- Render asigna `PORT` automáticamente.
- Health check path: `/health`

Después del despliegue, la URL HTTPS del servicio debe convertirse a `wss://TU-SERVICIO.onrender.com` y configurarse en el HTML en la constante `SRV`.

## Importante

Este servicio administra salas y presencia; no valida cuentas Supabase ni hace autoridad anti-trampas para el estado de la partida. No poner secretos en este repositorio.
