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
  js/reactions.js  reacciones con emojis que suben flotando
  js/effects.js    animaciones y sonidos según lo que pasó en la partida
  js/sound.js      sonidos hechos con Web Audio (sin archivos) y botón de silencio
api/room.js        la API: crear, unirse, jugar, reaccionar, revancha, salir
lib/game.js        reglas del juego (el servidor decide todo, nadie hace trampa)
lib/store.js       guarda las salas en memoria y avisa a quien espera novedades
test/              pruebas (npm test)
server.js          el servidor
```

## Probar en tu compu

```bash
npm run dev
```

Muestra una dirección tipo `http://192.168.x.x:3000`: ábrela en los celulares conectados al mismo wifi.

## Pruebas

```bash
npm test
```

Usa el probador que ya trae Node (`node --test`), sin instalar nada. Revisa las reglas del juego (`test/game.test.js`) que las novedades lleguen al instante (`test/longpoll.test.js`) las reacciones (`test/reactions.test.js`) y qué animaciones disparar (`test/effects.test.js`).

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
- Cada celular deja una consulta abierta y el servidor le responde apenas pasa algo (una raya, alguien entra o sale), o a los 8 segundos si no pasó nada. Así la jugada del otro llega al instante y casi no hay tráfico mientras nadie juega.
- Si una consulta se queda colgada (cambio de wifi a datos, pantalla apagada), se corta sola a los 10 segundos o apenas vuelves a la app, y se pregunta de nuevo.
- Si recargas la página o se te cae el internet, vuelves a la misma sala y al mismo puesto.
- Si a quien le toca lleva 45 segundos desconectado, se salta su turno.
- Si el anfitrión se va, el siguiente jugador pasa a ser anfitrión.
- Debajo del tablero y en la sala de espera hay 6 reacciones (😂 🔥 😱 👏 😤 🐢): el emoji sube flotando en la pantalla de todos, con el nombre de quien lo mandó. Si alguien manda varias muy seguidas (menos de 0,7 s), las de más se ignoran.
- El botón 🔊/🔇 de arriba prende o apaga los sonidos; cada celular lo recuerda. Los sonidos arrancan después del primer toque en la pantalla (así lo exigen los celulares) y no suenan con la app en segundo plano. Si el celular tiene activado "reducir movimiento", no hay confeti ni saltos: solo cambian los colores.
