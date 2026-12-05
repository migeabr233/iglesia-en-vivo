# ⛪ IGLESIA EN VIVO

Juego interactivo para TikTok LIVE: una iglesia evangélica virtual donde
quien comenta entra, se sienta y alaba. La gente entra **caminando** por la
puerta y el pasillo central hasta su asiento, con su nombre y su foto de
perfil estilo TikTok encima.

No es una demo: es el programa completo, con servidor, simulador, panel
del host y conexión real a TikTok.

## Lo que tiene

- **Iglesia tipo cine/anfiteatro:** 12 filas x 14 asientos = **168 asientos**,
  tarima con púlpito y pastor, vitral con cruz, letrero "JESÚS ES EL SEÑOR",
  pancartas "CRISTO VIVE" / "ALELUYA".
- **La gente:** hombres de azul, negro y blanco; mujeres de morado y rosado
  con vestido largo y pelo largo. Cada uno con su nombre y su foto (círculo
  con inicial) encima. Entran caminando, nunca volando.
- **5 modos del culto:** Prédica, Alabanza, Gozo, Lectura de la Biblia y
  Oración. En Alabanza los brazos van al frente/arriba y suena la banda
  (tecladista y baterista en la tarima); en Gozo bailan y saltan; en Prédica
  escuchan atentos; en Lectura todos sacan su Bibliita; en Oración se bajan
  las luces y se inclinan las cabezas. Los modos los cambia el host a mano
  desde el panel (la rotación automática está apagada).
- **Pantallas laterales** con el versículo del momento (rotan en la Prédica;
  incluye Salmo 23:1 "Jehová es mi pastor; nada me faltará").
- **El pastor habla:** burbuja con frases del sermón, y el **sermón con voz
  de IA** (`public/audio/sermon-pastor-prueba.mp3`) se pone desde el panel
  mientras el pastor gesticula.
- **Reacciones:** "amén" y "aleluya" salen como burbuja encima de la persona.
  Los likes suben con corazones flotantes y contador. Avisos al llegar a
  25, 50, 75, 100, 125 y 150 personas en la iglesia.
- **Regalos (solo honra, nunca premios ni azar):** Rosa (rosa + campana),
  Corazón (primera fila por 5 minutos), Corona (lluvia dorada + aplausos +
  campanas). Siempre con agradecimiento en pantalla con el nombre.
- **Chat:** comentar te sienta en la iglesia; "me voy" te saca; "canta"
  pide Alabanza; "ora" pide Oración. Seguir te hace hermano frecuente;
  compartir trae un "Hermano de Fulano".
- **5 cámaras:** general, desde atrás, frente al púlpito, lateral y desde
  el púlpito. En la escena: `?cam=general|atras|frente|lateral|pulpito`
  o teclas 1-5.
- **Moderación obligatoria:** groserías con ***, links, @menciones,
  teléfonos y nombres de otras plataformas bloqueados; anti-spam (1 globito
  por usuario cada 6 s); lista negra desde el panel (saca y bloquea para
  este live y los próximos).
- **Persistencia:** si se recarga la fuente de OBS a mitad del live, la
  iglesia vuelve con la misma gente, los mismos likes y el mismo modo
  (`data/state.json`).

## Cómo correrlo

```bash
cd ~/workspace/iglesia-live
npm install
npm start
```

El servidor corre en el puerto **8091** (la guagua usa el 8090, para que no
choquen):

- Escena para OBS: http://localhost:8091/
- Escena con simulador: http://localhost:8091/?sim=1
- Panel del host: http://localhost:8091/panel

Para probar sin TikTok:

```bash
npm run sim
```

o abre la escena con `?sim=1`, o enciende el simulador desde el panel.
El simulador mete gente falsa, comentarios, likes, regalos y cambios de
modo. Para parar el servidor: `Ctrl+C`.

## Publicarlo gratis en Render (para abrirlo desde el celular)

`localhost` solo abre en la PC donde corre el juego. Para abrir la
escena y el panel desde tu celular o tu Chromebook, el juego tiene que
estar en internet. Con Render (plan gratis) se publica sin pagar nada,
con los archivos ya preparados en esta carpeta (`render.yaml`).

### Paso 1: Subir el juego a GitHub (una sola vez)

1. Crea una cuenta en [github.com](https://github.com) si no tienes.
2. Crea un repositorio nuevo (botón **New**, nombre `iglesia-en-vivo`,
   público) y **no** le agregues README ni nada: vacío.
3. En la PC donde está esta carpeta, corre estos comandos en la terminal
   (en el orden, desde la carpeta `iglesia-live`):

```bash
git init
git add .
git commit -m "Iglesia en Vivo lista para desplegar en Render"
git branch -M main
git remote add origin https://github.com/TU_USUARIO/iglesia-en-vivo.git
git push -u origin main
```

Cambia `TU_USUARIO` por tu usuario de GitHub. GitHub te pedirá tu
contraseña o un token: sigue lo que te pida en pantalla. (El repositorio
git local ya está creado con el primer commit hecho; solo falta el
`remote` y el `push` de arriba.)

### Paso 2: Crear el servicio en Render

1. Crea una cuenta en [render.com](https://render.com) (con tu correo o
   con GitHub).
2. **New +** → **Web Service** → **Build and deploy from a Git repository**
   → elige el repositorio `iglesia-en-vivo` y dale a **Connect**.
3. Render lee solo el archivo `render.yaml` de este proyecto: nombre
   `iglesia-en-vivo`, plan **Free**, `npm install` para instalar y
   `npm start` para arrancar. No toques nada más y dale a
   **Create Web Service**.
4. Espera a que diga **Live** (la primera vez tarda unos 2-3 minutos).
   Render te da una dirección pública, algo así:
   `https://iglesia-en-vivo.onrender.com`

### Paso 3: Abrir la iglesia con la dirección pública

- Escena (para OBS o para verla): `https://iglesia-en-vivo.onrender.com/`
- Escena con simulador: `https://iglesia-en-vivo.onrender.com/?sim=1`
- Panel del host: `https://iglesia-en-vivo.onrender.com/panel`

En OBS, la fuente de navegador usa esa dirección pública en vez de
`http://localhost:8091/`. El panel se abre aparte en tu navegador, no
sale en el stream.

### Paso 4 (recomendado): ponerle clave al panel y tu usuario de TikTok

Como la dirección es pública, cualquiera podría abrir tu panel. En
Render: abre tu servicio → **Environment** → **Add Environment
Variable** y agrega:

- `PANEL_TOKEN` = una clave que solo tú sepas (por ejemplo
  `iglesia-2026-secreta`). Después el panel se abre así:
  `https://iglesia-en-vivo.onrender.com/panel?token=TU_CLAVE`
- `TIKTOK_USERNAME` = tu usuario de TikTok **sin la @**, para que se
  conecte solo al arrancar. Si lo dejas vacío, lo escribes en el panel
  cuando quieras.

Después de agregar variables, Render reinicia el servicio solo. Sin
`PANEL_TOKEN`, el panel abre sin clave (así viene por defecto en local).

### Cosas del plan gratis que tienes que saber

- **Se duerme:** si nadie abre la página en ~15 minutos, Render apaga
  el servicio. Al abrirlo de nuevo tarda ~1 minuto en despertar. Para
  el live, abre la escena unos minutos antes de empezar.
- **La iglesia arranca vacía cada vez que despierta:** el plan gratis
  no guarda archivos. La gente, los likes y el modo se guardan en
  `data/state.json`, que se borra al dormir o reiniciar. En local eso
  no pasa (ahí sí se guarda todo entre sesiones).
- **No pide tarjeta** para el plan Free de Web Service. Si al crear la
  cuenta Render te pide una tarjeta, no la pongas para este plan: el
  Free no la exige. Si te la pide igual, avísame y lo revisamos antes
  de poner nada.
- Cada vez que subas cambios a GitHub (`git push`), Render actualiza
  solo el juego. En local nada cambia: `npm start` sigue usando
  `127.0.0.1:8091` como siempre.

## Gente simulada (la controlas tú desde el panel)

En el panel hay una sección **"🤖 Gente simulada"** con los conteos en
vivo: simulada, real y total / 168. Los controles:

- **Llenar hasta** + número (por defecto 50): deja el total de gente
  simulada en ese número — mete si falta, saca si sobra.
- **+10** / **+25**: mete esa cantidad de gente simulada.
- **Llenar iglesia (168)**: llena todos los asientos con gente simulada.
- **Sacar simulados**: saca a toda la gente simulada; la gente real se
  queda sentada.

La gente simulada entra caminando por la puerta y se sienta de a pocas
por segundo (no aparece de golpe), y al sacarla sale caminando. En la
lista de personas se distingue con 🤖. Estos botones **nunca** sacan a
la gente real. Si TikTok está conectado, el panel avisa que la gente
simulada se mezcla con la gente real en la pantalla (el simulador
automático de chat/likes sí sigue bloqueado mientras TikTok está
conectado). El número por defecto del campo se cambia en `config.json`
(`simulator.defaultFill`).

Pruebas (sintaxis, datos, moderación, arranque y simulador):

```bash
npm test
```

## OBS Studio (para el live de verdad)

1. En OBS, agrega una fuente **Browser Source** (Fuente de navegador).
2. URL: `http://localhost:8091/` — tamaño 1080 x 1920.
3. Esa fuente es lo que ve TikTok. El panel (`/panel`) se abre aparte en
   el navegador, **no** sale en el stream.

## TikTok LIVE de verdad

1. Escribe tu usuario de TikTok **sin la @** en `config.json`
   (`tiktok.username`) o en el panel, y dale a "Conectar TikTok".
2. Requisitos de TikTok para salir en vivo: **1.000 seguidores**, cuenta
   mayor de 18 años y en buen estado. La clave de transmisión (RTMP) se
   saca en TikTok: app → botón + → LIVE, o en TikTok Studio en la PC.
3. El juego lee los comentarios del live con la librería
   `tiktok-live-connector` (se instala con `npm install tiktok-live-connector`;
   es opcional: sin ella el simulador sigue funcionando).
4. Si TikTok se desconecta, el servidor reintenta solo y avisa en el panel.

## Configuración (`config.json`)

Todo se edita ahí y se reinicia con `npm start`:

- `server.port` (8091), `tiktok.username`, `church.rows` / `seatsPerRow`
  (capacidad), `modes.durations` (cuánto dura cada modo),
  `modes.autoRotate` (false = el modo queda fijo), `people.milestones`
  (avisos de cantidad de gente), `likes.goals` (metas de likes),
  `sermon.file` (el MP3 del sermón), `audio` (volúmenes).
- Versículos: `data/versiculos.json` (agrega los tuyos).
- Frases del pastor: `data/frases-pastor.json`.
- Groserías: `data/badwords.txt`.
- Bloqueados: `data/blacklist.json` (se llena desde el panel).

## Archivos

```
iglesia-live/
  package.json            npm start / npm run sim / npm test
  config.json             toda la configuración editable
  README.md               este archivo
  render.yaml             despliegue gratis en Render (plan Free)
  .gitignore              no sube node_modules ni el estado del live
  server/
    index.js              Express + WebSocket
    game.js               lógica del culto (fuente de verdad)
    director.js           rotación de los 5 modos
    config.js             carga de config.json y datos
    moderation.js         filtro de groserías/links/spam/comandos
    gifts.js              niveles de regalo (Rosa/Corazón/Corona)
    state.js              persistencia en data/state.json
    sources/tiktok.js     adaptador TikTok LIVE
    sources/simulator.js  live falso para probar
    sources/generic.js    entrada WebSocket /ingest
  public/
    index.html            escena OBS 1080x1920
    panel.html            panel del host
    audio/sermon-pastor-prueba.mp3   sermón con voz de IA
    js/scene.js           dibujo de la iglesia (canvas)
    js/avatar.js          muñequitos (hombres/mujeres)
    js/background.js      tarima, vitral, púlpito, banda
    js/audio.js           órgano, campana, tambor, aplausos
    js/effects.js         confeti, corazones, notas, lluvia dorada
    js/net.js             WebSocket con reconexión
  data/
    versiculos.json       10 versículos
    frases-pastor.json    frases del pastor por modo
    badwords.txt          groserías a filtrar
    state.json            estado guardado (se crea solo)
  test/run-tests.js       npm test
```

## Reglas de TikTok (importante)

- Los regalos **nunca** dan premios ni sorteos: solo honra y efectos
  visuales. No hay ruletas, rifas ni cajas sorpresa.
- Nunca hay texto en pantalla que pida o presione por regalos.
- El juego nunca se congela: si algo falla, se anota y el culto sigue.
