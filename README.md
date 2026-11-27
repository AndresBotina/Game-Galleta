# Desparche

Puntos y cajas (el juego de la galleta) para jugar en red: de 2 a 4 jugadores, cada quien desde su celular con sus datos o su wifi.

No usa base de datos: las partidas viven en la memoria del servidor.

## Estructura

```
public/            lo que ve el navegador
  index.html       solo el HTML
  css/styles.css   estilos
  js/app.js        arranque, botones y consulta al servidor
  js/api.js        llamadas a /api/room y sesión guardada en el celular
  js/board.js      tablero SVG
  js/screens.js    sala de espera, marcador y mensajes
  js/toast.js      avisos cortos
api/room.js        la API: crear, unirse, jugar, revancha, salir
lib/game.js        reglas del juego (el servidor decide todo, nadie hace trampa)
lib/store.js       guarda las salas en memoria
server.js          el servidor
```

## Probar en tu compu

```bash
npm run dev
```

Muestra una dirección tipo `http://192.168.x.x:3000`: ábrela en los celulares conectados al mismo wifi.

## Subir a Render (gratis)

1. Sube la carpeta a un repositorio de GitHub.
2. En render.com: **New → Web Service** y elige el repositorio.
3. Configura:
   - **Runtime:** Node
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance Type:** Free
4. Dale a **Deploy**. Render te da una dirección `https://nombre-del-servicio.onrender.com` para compartir.

También funciona igual en Railway: detecta `npm start` solo.

## Bueno saber

- En el plan gratis, si nadie entra en 15 minutos el servidor se duerme. La primera persona que abra la página espera unos 30 segundos a que despierte; después va normal.
- Si el servidor se reinicia (al subir cambios o al dormirse), las salas abiertas se pierden y hay que crear otra.
- Cada celular le pregunta al servidor cada 1,2 segundos cómo va la partida; en un juego por turnos se siente inmediato.
- Si recargas la página o se te cae el internet, vuelves a la misma sala y al mismo puesto.
- Si a quien le toca lleva 45 segundos desconectado, se salta su turno.
- Si el anfitrión se va, el siguiente jugador pasa a ser anfitrión.
