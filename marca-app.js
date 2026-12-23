// ─────────────────────────────────────────────────────────────────────────
// MARCA DE LA APP EN EL CRM · íconos
//
// El menú y las tarjetas del inicio usaban emojis (💬 📥 🥗 🧬 📚 🏋️ ⚙ 🤖 👥 💰
// ⏳ ⚠️). Aquí se cambian por íconos de línea del mismo set que usa la app del
// cliente (Phosphor), sin tocar los módulos que crean esos botones: se mira el
// menú y, cada vez que aparece o cambia un botón, se le pone su ícono.
// Solo visual: no cambia ids, clases ni lo que hace cada botón.
// ─────────────────────────────────────────────────────────────────────────
(function () {
  const ICONOS = {
 "hoy": "<svg width=\"20\" height=\"20\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" viewBox=\"0 0 24 24\"><circle cx=\"12\" cy=\"12\" r=\"9\"/><circle cx=\"12\" cy=\"12\" r=\"4.5\"/><circle cx=\"12\" cy=\"12\" r=\"1\" fill=\"currentColor\"/></svg>",
 "cartera": "<svg width=\"20\" height=\"20\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" viewBox=\"0 0 24 24\"><rect x=\"3\" y=\"4\" width=\"18\" height=\"16\" rx=\"2.5\"/><path d=\"M3 9.5h18M3 15h18M9 4v16\"/></svg>",
 "toques": "<svg width=\"20\" height=\"20\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" viewBox=\"0 0 24 24\"><path d=\"M21 11.5a8.4 8.4 0 0 1-12.2 7.5L3 21l2-5.6A8.5 8.5 0 1 1 21 11.5z\"/><path d=\"M8.5 11.5l2.3 2.3 4.7-4.6\"/></svg>",
 "dashboard": "<svg width=\"20\" height=\"20\" fill=\"currentColor\" viewBox=\"0 0 256 256\"><path d=\"M219.31,108.68l-80-80a16,16,0,0,0-22.62,0l-80,80A15.87,15.87,0,0,0,32,120v96a8,8,0,0,0,8,8h64a8,8,0,0,0,8-8V160h32v56a8,8,0,0,0,8,8h64a8,8,0,0,0,8-8V120A15.87,15.87,0,0,0,219.31,108.68ZM208,208H160V152a8,8,0,0,0-8-8H104a8,8,0,0,0-8,8v56H48V120l80-80,80,80Z\"></path></svg>",
 "asistente": "<svg width=\"20\" height=\"20\" fill=\"currentColor\" viewBox=\"0 0 256 256\"><path d=\"M168,112a8,8,0,0,1-8,8H96a8,8,0,0,1,0-16h64A8,8,0,0,1,168,112Zm-8,24H96a8,8,0,0,0,0,16h64a8,8,0,0,0,0-16Zm72-8A104,104,0,0,1,79.12,219.82L45.07,231.17a16,16,0,0,1-20.24-20.24l11.35-34.05A104,104,0,1,1,232,128Zm-16,0A88,88,0,1,0,51.81,172.06a8,8,0,0,1,.66,6.54L40,216,77.4,203.53a7.85,7.85,0,0,1,2.53-.42,8,8,0,0,1,4,1.08A88,88,0,0,0,216,128Z\"></path></svg>",
 "comunidad": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"20\" height=\"20\" fill=\"currentColor\" viewBox=\"0 0 256 256\"><path d=\"M244.8,150.4a8,8,0,0,1-11.2-1.6A51.6,51.6,0,0,0,192,128a8,8,0,0,1-7.37-4.89,8,8,0,0,1,0-6.22A8,8,0,0,1,192,112a24,24,0,1,0-23.24-30,8,8,0,1,1-15.5-4A40,40,0,1,1,219,117.51a67.94,67.94,0,0,1,27.43,21.68A8,8,0,0,1,244.8,150.4ZM190.92,212a8,8,0,1,1-13.84,8,57,57,0,0,0-98.16,0,8,8,0,1,1-13.84-8,72.06,72.06,0,0,1,33.74-29.92,48,48,0,1,1,58.36,0A72.06,72.06,0,0,1,190.92,212ZM128,176a32,32,0,1,0-32-32A32,32,0,0,0,128,176ZM72,120a8,8,0,0,0-8-8A24,24,0,1,1,87.24,82a8,8,0,1,0,15.5-4A40,40,0,1,0,37,117.51,67.94,67.94,0,0,0,9.6,139.19a8,8,0,1,0,12.8,9.61A51.6,51.6,0,0,1,64,128,8,8,0,0,0,72,120Z\"></path></svg>",
 "bandeja": "<svg width=\"20\" height=\"20\" fill=\"currentColor\" viewBox=\"0 0 256 256\"><path d=\"M208,32H48A16,16,0,0,0,32,48V208a16,16,0,0,0,16,16H208a16,16,0,0,0,16-16V48A16,16,0,0,0,208,32Zm0,16V152h-28.7A15.86,15.86,0,0,0,168,156.69L148.69,176H107.31L88,156.69A15.86,15.86,0,0,0,76.69,152H48V48Zm0,160H48V168H76.69L96,187.31A15.86,15.86,0,0,0,107.31,192h41.38A15.86,15.86,0,0,0,160,187.31L179.31,168H208v40Z\"></path></svg>",
 "seguimiento": "<svg width=\"20\" height=\"20\" fill=\"currentColor\" viewBox=\"0 0 256 256\"><path d=\"M232,208a8,8,0,0,1-8,8H32a8,8,0,0,1-8-8V48a8,8,0,0,1,16,0V156.69l50.34-50.35a8,8,0,0,1,11.32,0L128,132.69,180.69,80H160a8,8,0,0,1,0-16h40a8,8,0,0,1,8,8v40a8,8,0,0,1-16,0V91.31l-58.34,58.35a8,8,0,0,1-11.32,0L96,123.31l-56,56V200H224A8,8,0,0,1,232,208Z\"></path></svg>",
 "dialogos": "<svg width=\"20\" height=\"20\" fill=\"currentColor\" viewBox=\"0 0 256 256\"><path d=\"M216,80H184V48a16,16,0,0,0-16-16H40A16,16,0,0,0,24,48V176a8,8,0,0,0,13,6.22L72,154V184a16,16,0,0,0,16,16h93.59L219,230.22a8,8,0,0,0,5,1.78,8,8,0,0,0,8-8V96A16,16,0,0,0,216,80ZM66.55,137.78,40,159.25V48H168v88H71.58A8,8,0,0,0,66.55,137.78ZM216,207.25l-26.55-21.47a8,8,0,0,0-5-1.78H88V152h80a16,16,0,0,0,16-16V96h32Z\"></path></svg>",
 "enganche": "<svg width=\"20\" height=\"20\" fill=\"currentColor\" viewBox=\"0 0 256 256\"><path d=\"M240,128a8,8,0,0,1-8,8H204.94l-37.78,75.58A8,8,0,0,1,160,216h-.4a8,8,0,0,1-7.08-5.14L95.35,60.76,63.28,131.31A8,8,0,0,1,56,136H24a8,8,0,0,1,0-16H50.85L88.72,36.69a8,8,0,0,1,14.76.46l57.51,151,31.85-63.71A8,8,0,0,1,200,120h32A8,8,0,0,1,240,128Z\"></path></svg>",
 "listado": "<svg width=\"20\" height=\"20\" fill=\"currentColor\" viewBox=\"0 0 256 256\"><path d=\"M224,128a8,8,0,0,1-8,8H104a8,8,0,0,1,0-16H216A8,8,0,0,1,224,128ZM104,72H216a8,8,0,0,0,0-16H104a8,8,0,0,0,0,16ZM216,184H104a8,8,0,0,0,0,16H216a8,8,0,0,0,0-16ZM56,116a12,12,0,1,0,12,12A12,12,0,0,0,56,116Zm0-64A12,12,0,1,0,68,64,12,12,0,0,0,56,52Zm0,128a12,12,0,1,0,12,12A12,12,0,0,0,56,180Z\"></path></svg>",
 "equipo": "<svg width=\"20\" height=\"20\" fill=\"currentColor\" viewBox=\"0 0 256 256\"><path d=\"M224,128a8,8,0,0,1-8,8H104a8,8,0,0,1,0-16H216A8,8,0,0,1,224,128ZM104,72H216a8,8,0,0,0,0-16H104a8,8,0,0,0,0,16ZM216,184H104a8,8,0,0,0,0,16H216a8,8,0,0,0,0-16ZM56,116a12,12,0,1,0,12,12A12,12,0,0,0,56,116Zm0-64A12,12,0,1,0,68,64,12,12,0,0,0,56,52Zm0,128a12,12,0,1,0,12,12A12,12,0,0,0,56,180Z\"></path></svg>",
 "pagos": "<svg width=\"20\" height=\"20\" fill=\"currentColor\" viewBox=\"0 0 256 256\"><path d=\"M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm0,192a88,88,0,1,1,88-88A88.1,88.1,0,0,1,128,216Zm40-68a28,28,0,0,1-28,28h-4v8a8,8,0,0,1-16,0v-8H104a8,8,0,0,1,0-16h36a12,12,0,0,0,0-24H116a28,28,0,0,1,0-56h4V72a8,8,0,0,1,16,0v8h16a8,8,0,0,1,0,16H116a12,12,0,0,0,0,24h24A28,28,0,0,1,168,148Z\"></path></svg>",
 "pendientes": "<svg width=\"20\" height=\"20\" fill=\"currentColor\" viewBox=\"0 0 256 256\"><path d=\"M224,48V208a16,16,0,0,1-16,16H136a8,8,0,0,1,0-16h72V48H48v96a8,8,0,0,1-16,0V48A16,16,0,0,1,48,32H208A16,16,0,0,1,224,48ZM125.66,154.34a8,8,0,0,0-11.32,0L64,204.69,45.66,186.34a8,8,0,0,0-11.32,11.32l24,24a8,8,0,0,0,11.32,0l56-56A8,8,0,0,0,125.66,154.34Z\"></path></svg>",
 "clientes": "<svg width=\"20\" height=\"20\" fill=\"currentColor\" viewBox=\"0 0 256 256\"><path d=\"M117.25,157.92a60,60,0,1,0-66.5,0A95.83,95.83,0,0,0,3.53,195.63a8,8,0,1,0,13.4,8.74,80,80,0,0,1,134.14,0,8,8,0,0,0,13.4-8.74A95.83,95.83,0,0,0,117.25,157.92ZM40,108a44,44,0,1,1,44,44A44.05,44.05,0,0,1,40,108Zm210.14,98.7a8,8,0,0,1-11.07-2.33A79.83,79.83,0,0,0,172,168a8,8,0,0,1,0-16,44,44,0,1,0-16.34-84.87,8,8,0,1,1-5.94-14.85,60,60,0,0,1,55.53,105.64,95.83,95.83,0,0,1,47.22,37.71A8,8,0,0,1,250.14,206.7Z\"></path></svg>",
 "nutricion": "<svg width=\"20\" height=\"20\" fill=\"currentColor\" viewBox=\"0 0 256 256\"><path d=\"M72,88V40a8,8,0,0,1,16,0V88a8,8,0,0,1-16,0ZM216,40V224a8,8,0,0,1-16,0V176H152a8,8,0,0,1-8-8,268.75,268.75,0,0,1,7.22-56.88c9.78-40.49,28.32-67.63,53.63-78.47A8,8,0,0,1,216,40ZM200,53.9c-32.17,24.57-38.47,84.42-39.7,106.1H200ZM119.89,38.69a8,8,0,1,0-15.78,2.63L112,88.63a32,32,0,0,1-64,0l7.88-47.31a8,8,0,1,0-15.78-2.63l-8,48A8.17,8.17,0,0,0,32,88a48.07,48.07,0,0,0,40,47.32V224a8,8,0,0,0,16,0V135.32A48.07,48.07,0,0,0,128,88a8.17,8.17,0,0,0-.11-1.31Z\"></path></svg>",
 "composicion": "<svg width=\"20\" height=\"20\" fill=\"currentColor\" viewBox=\"0 0 256 256\"><path d=\"M235.32,73.37,182.63,20.69a16,16,0,0,0-22.63,0L20.68,160a16,16,0,0,0,0,22.63l52.69,52.68a16,16,0,0,0,22.63,0L235.32,96A16,16,0,0,0,235.32,73.37ZM84.68,224,32,171.31l32-32,26.34,26.35a8,8,0,0,0,11.32-11.32L75.31,128,96,107.31l26.34,26.35a8,8,0,0,0,11.32-11.32L107.31,96,128,75.31l26.34,26.35a8,8,0,0,0,11.32-11.32L139.31,64l32-32L224,84.69Z\"></path></svg>",
 "aprendizaje": "<svg width=\"20\" height=\"20\" fill=\"currentColor\" viewBox=\"0 0 256 256\"><path d=\"M251.76,88.94l-120-64a8,8,0,0,0-7.52,0l-120,64a8,8,0,0,0,0,14.12L32,117.87v48.42a15.91,15.91,0,0,0,4.06,10.65C49.16,191.53,78.51,216,128,216a130,130,0,0,0,48-8.76V240a8,8,0,0,0,16,0V199.51a115.63,115.63,0,0,0,27.94-22.57A15.91,15.91,0,0,0,224,166.29V117.87l27.76-14.81a8,8,0,0,0,0-14.12ZM128,200c-43.27,0-68.72-21.14-80-33.71V126.4l76.24,40.66a8,8,0,0,0,7.52,0L176,143.47v46.34C163.4,195.69,147.52,200,128,200Zm80-33.75a97.83,97.83,0,0,1-16,14.25V134.93l16-8.53ZM188,118.94l-.22-.13-56-29.87a8,8,0,0,0-7.52,14.12L171,128l-43,22.93L25,96,128,41.07,231,96Z\"></path></svg>",
 "entrenamiento": "<svg width=\"20\" height=\"20\" fill=\"currentColor\" viewBox=\"0 0 256 256\"><path d=\"M248,120h-8V88a16,16,0,0,0-16-16H208V64a16,16,0,0,0-16-16H168a16,16,0,0,0-16,16v56H104V64A16,16,0,0,0,88,48H64A16,16,0,0,0,48,64v8H32A16,16,0,0,0,16,88v32H8a8,8,0,0,0,0,16h8v32a16,16,0,0,0,16,16H48v8a16,16,0,0,0,16,16H88a16,16,0,0,0,16-16V136h48v56a16,16,0,0,0,16,16h24a16,16,0,0,0,16-16v-8h16a16,16,0,0,0,16-16V136h8a8,8,0,0,0,0-16ZM32,168V88H48v80Zm56,24H64V64H88V192Zm104,0H168V64h24V175.82c0,.06,0,.12,0,.18s0,.12,0,.18V192Zm32-24H208V88h16Z\"></path></svg>",
 "negocio": "<svg width=\"20\" height=\"20\" fill=\"currentColor\" viewBox=\"0 0 256 256\"><path d=\"M216,56H176V48a24,24,0,0,0-24-24H104A24,24,0,0,0,80,48v8H40A16,16,0,0,0,24,72V200a16,16,0,0,0,16,16H216a16,16,0,0,0,16-16V72A16,16,0,0,0,216,56ZM96,48a8,8,0,0,1,8-8h48a8,8,0,0,1,8,8v8H96ZM216,72v41.61A184,184,0,0,1,128,136a184.07,184.07,0,0,1-88-22.38V72Zm0,128H40V131.64A200.19,200.19,0,0,0,128,152a200.25,200.25,0,0,0,88-20.37V200ZM104,112a8,8,0,0,1,8-8h32a8,8,0,0,1,0,16H112A8,8,0,0,1,104,112Z\"></path></svg>",
 "ajustes": "<svg width=\"20\" height=\"20\" fill=\"currentColor\" viewBox=\"0 0 256 256\"><path d=\"M128,80a48,48,0,1,0,48,48A48.05,48.05,0,0,0,128,80Zm0,80a32,32,0,1,1,32-32A32,32,0,0,1,128,160Zm109.94-52.79a8,8,0,0,0-3.89-5.4l-29.83-17-.12-33.62a8,8,0,0,0-2.83-6.08,111.91,111.91,0,0,0-36.72-20.67,8,8,0,0,0-6.46.59L128,41.85,97.88,25a8,8,0,0,0-6.47-.6A112.1,112.1,0,0,0,54.73,45.15a8,8,0,0,0-2.83,6.07l-.15,33.65-29.83,17a8,8,0,0,0-3.89,5.4,106.47,106.47,0,0,0,0,41.56,8,8,0,0,0,3.89,5.4l29.83,17,.12,33.62a8,8,0,0,0,2.83,6.08,111.91,111.91,0,0,0,36.72,20.67,8,8,0,0,0,6.46-.59L128,214.15,158.12,231a7.91,7.91,0,0,0,3.9,1,8.09,8.09,0,0,0,2.57-.42,112.1,112.1,0,0,0,36.68-20.73,8,8,0,0,0,2.83-6.07l.15-33.65,29.83-17a8,8,0,0,0,3.89-5.4A106.47,106.47,0,0,0,237.94,107.21Zm-15,34.91-28.57,16.25a8,8,0,0,0-3,3c-.58,1-1.19,2.06-1.81,3.06a7.94,7.94,0,0,0-1.22,4.21l-.15,32.25a95.89,95.89,0,0,1-25.37,14.3L134,199.13a8,8,0,0,0-3.91-1h-.19c-1.21,0-2.43,0-3.64,0a8.08,8.08,0,0,0-4.1,1l-28.84,16.1A96,96,0,0,1,67.88,201l-.11-32.2a8,8,0,0,0-1.22-4.22c-.62-1-1.23-2-1.8-3.06a8.09,8.09,0,0,0-3-3.06l-28.6-16.29a90.49,90.49,0,0,1,0-28.26L61.67,97.63a8,8,0,0,0,3-3c.58-1,1.19-2.06,1.81-3.06a7.94,7.94,0,0,0,1.22-4.21l.15-32.25a95.89,95.89,0,0,1,25.37-14.3L122,56.87a8,8,0,0,0,4.1,1c1.21,0,2.43,0,3.64,0a8.08,8.08,0,0,0,4.1-1l28.84-16.1A96,96,0,0,1,188.12,55l.11,32.2a8,8,0,0,0,1.22,4.22c.62,1,1.23,2,1.8,3.06a8.09,8.09,0,0,0,3,3.06l28.6,16.29A90.49,90.49,0,0,1,222.9,142.12Z\"></path></svg>",
 "ia": "<svg width=\"20\" height=\"20\" fill=\"currentColor\" viewBox=\"0 0 256 256\"><path d=\"M176,232a8,8,0,0,1-8,8H88a8,8,0,0,1,0-16h80A8,8,0,0,1,176,232Zm40-128a87.55,87.55,0,0,1-33.64,69.21A16.24,16.24,0,0,0,176,186v6a16,16,0,0,1-16,16H96a16,16,0,0,1-16-16v-6a16,16,0,0,0-6.23-12.66A87.59,87.59,0,0,1,40,104.49C39.74,56.83,78.26,17.14,125.88,16A88,88,0,0,1,216,104Zm-16,0a72,72,0,0,0-73.74-72c-39,.92-70.47,33.39-70.26,72.39a71.65,71.65,0,0,0,27.64,56.3A32,32,0,0,1,96,186v6h64v-6a32.15,32.15,0,0,1,12.47-25.35A71.65,71.65,0,0,0,200,104Zm-16.11-9.34a57.6,57.6,0,0,0-46.56-46.55,8,8,0,0,0-2.66,15.78c16.57,2.79,30.63,16.85,33.44,33.45A8,8,0,0,0,176,104a9,9,0,0,0,1.35-.11A8,8,0,0,0,183.89,94.66Z\"></path></svg>",
 "comunidad": "<svg width=\"20\" height=\"20\" fill=\"currentColor\" viewBox=\"0 0 256 256\"><path d=\"M248,120a48.05,48.05,0,0,0-48-48H160.2c-2.91-.17-53.62-3.74-101.91-44.24A16,16,0,0,0,32,40V200a16,16,0,0,0,26.29,12.25c37.77-31.68,77-40.76,93.71-43.3v31.72A16,16,0,0,0,159.12,214l11,7.33A16,16,0,0,0,194.5,212l11.77-44.36A48.07,48.07,0,0,0,248,120ZM48,199.93V40h0c42.81,35.91,86.63,45,104,47.24v65.48C134.65,155,90.84,164.07,48,199.93Zm131,8,0,.11-11-7.33V168h21.6ZM200,152H168V88h32a32,32,0,1,1,0,64Z\"></path></svg>",
 "k_activos": "<svg width=\"20\" height=\"20\" fill=\"currentColor\" viewBox=\"0 0 256 256\"><path d=\"M117.25,157.92a60,60,0,1,0-66.5,0A95.83,95.83,0,0,0,3.53,195.63a8,8,0,1,0,13.4,8.74,80,80,0,0,1,134.14,0,8,8,0,0,0,13.4-8.74A95.83,95.83,0,0,0,117.25,157.92ZM40,108a44,44,0,1,1,44,44A44.05,44.05,0,0,1,40,108Zm210.14,98.7a8,8,0,0,1-11.07-2.33A79.83,79.83,0,0,0,172,168a8,8,0,0,1,0-16,44,44,0,1,0-16.34-84.87,8,8,0,1,1-5.94-14.85,60,60,0,0,1,55.53,105.64,95.83,95.83,0,0,1,47.22,37.71A8,8,0,0,1,250.14,206.7Z\"></path></svg>",
 "k_cobrado": "<svg width=\"20\" height=\"20\" fill=\"currentColor\" viewBox=\"0 0 256 256\"><path d=\"M184,89.57V84c0-25.08-37.83-44-88-44S8,58.92,8,84v40c0,20.89,26.25,37.49,64,42.46V172c0,25.08,37.83,44,88,44s88-18.92,88-44V132C248,111.3,222.58,94.68,184,89.57ZM232,132c0,13.22-30.79,28-72,28-3.73,0-7.43-.13-11.08-.37C170.49,151.77,184,139,184,124V105.74C213.87,110.19,232,122.27,232,132ZM72,150.25V126.46A183.74,183.74,0,0,0,96,128a183.74,183.74,0,0,0,24-1.54v23.79A163,163,0,0,1,96,152,163,163,0,0,1,72,150.25Zm96-40.32V124c0,8.39-12.41,17.4-32,22.87V123.5C148.91,120.37,159.84,115.71,168,109.93ZM96,56c41.21,0,72,14.78,72,28s-30.79,28-72,28S24,97.22,24,84,54.79,56,96,56ZM24,124V109.93c8.16,5.78,19.09,10.44,32,13.57v23.37C36.41,141.4,24,132.39,24,124Zm64,48v-4.17c2.63.1,5.29.17,8,.17,3.88,0,7.67-.13,11.39-.35A121.92,121.92,0,0,0,120,171.41v23.46C100.41,189.4,88,180.39,88,172Zm48,26.25V174.4a179.48,179.48,0,0,0,24,1.6,183.74,183.74,0,0,0,24-1.54v23.79a165.45,165.45,0,0,1-48,0Zm64-3.38V171.5c12.91-3.13,23.84-7.79,32-13.57V172C232,180.39,219.59,189.4,200,194.87Z\"></path></svg>",
 "k_porcobrar": "<svg width=\"20\" height=\"20\" fill=\"currentColor\" viewBox=\"0 0 256 256\"><path d=\"M200,75.64V40a16,16,0,0,0-16-16H72A16,16,0,0,0,56,40V76a16.07,16.07,0,0,0,6.4,12.8L114.67,128,62.4,167.2A16.07,16.07,0,0,0,56,180v36a16,16,0,0,0,16,16H184a16,16,0,0,0,16-16V180.36a16.09,16.09,0,0,0-6.35-12.77L141.27,128l52.38-39.6A16.05,16.05,0,0,0,200,75.64ZM72,40H184V75.64L178.23,80H77.33L72,76Zm56,78L98.67,96h58.4Zm56,98H72V180l48-36v24a8,8,0,0,0,16,0V144.08l48,36.28Z\"></path></svg>",
 "k_riesgo": "<svg width=\"20\" height=\"20\" fill=\"currentColor\" viewBox=\"0 0 256 256\"><path d=\"M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm0,192a88,88,0,1,1,88-88A88.1,88.1,0,0,1,128,216Zm-8-80V80a8,8,0,0,1,16,0v56a8,8,0,0,1-16,0Zm20,36a12,12,0,1,1-12-12A12,12,0,0,1,140,172Z\"></path></svg>"
};
  ICONOS["tablero-entreno"] = ICONOS["entrenamiento"];
  ICONOS["journey"] = "<svg width=\"20\" height=\"20\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" viewBox=\"0 0 24 24\"><circle cx=\"5\" cy=\"19\" r=\"2.500\"/><circle cx=\"19\" cy=\"5\" r=\"2.500\"/><path d=\"M7.500 19H16a3.500 3.500 0 0 0 0-7H8a3.500 3.500 0 0 1 0-7h8.500\"/></svg>";
  // Un emoji (con su variante y su piel) al comienzo del texto.
  const EMOJI_INICIAL = /^[\s\u200d\ufe0f]*(?:\p{Extended_Pictographic}[\u200d\ufe0f\u{1F3FB}-\u{1F3FF}]*)+\s*/u;

  function iconoNav(btn) {
    const k = btn.dataset.view;
    if (!ICONOS[k]) return;
    // El texto: sin el emoji del comienzo (el resto, como un contador, se queda).
    for (const n of btn.childNodes) {
      if (n.nodeType === 3 && EMOJI_INICIAL.test(n.textContent)) { n.textContent = n.textContent.replace(EMOJI_INICIAL, ''); break; }
      if (n.nodeType === 3 && n.textContent.trim()) break;
    }
    if (!btn.querySelector(':scope > .em-ico')) {
      const s = document.createElement('span');
      s.className = 'em-ico'; s.setAttribute('aria-hidden', 'true'); s.innerHTML = ICONOS[k];
      btn.insertBefore(s, btn.firstChild);
    }
  }
  // El menú en grupos: lo de hoy, lo de cada cliente y lo del negocio, con
  // Ajustes al final. Los módulos añaden sus botones cuando cargan; aquí solo
  // se ordenan y se les pone el título del grupo (no cambia lo que hacen).
  // Dic 2026: por lo que de verdad se usa. Arriba lo de todos los días
  // (Toques primero: es donde se entra); luego los tableros y tablas globales
  // (la vista de todos, y desde ahí uno a uno); y lo demás.
  const GRUPOS = [
    ['Principal', ['toques', 'seguimiento', 'journey', 'bandeja', 'entrenamiento', 'pagos']],
    ['Tableros y tablas', ['equipo', 'clientes', 'nutricion', 'tablero-entreno', 'composicion', 'aprendizaje', 'dashboard', 'cartera', 'listado', 'enganche']],
    ['Más', ['hoy', 'asistente', 'dialogos', 'pendientes', 'negocio', 'comunidad']],
    ['', ['ajustes']],
  ];
  // Nombres en el menú (la pantalla conserva su título).
  const NOMBRE_MENU = { nutricion: 'Alimentación', entrenamiento: 'Rutinas', ia: 'IA' };
  let ordenando = false;
  function agruparMenu() {
    const nav = document.getElementById('main-nav');
    if (!nav || ordenando) return;
    // Inicio ya no va en el menú (5 nov): «Hoy» es la lista de pendientes; los
    // cobros están en Pagos y el equipo y la encuesta en Mi negocio. El botón
    // sigue en el HTML (los módulos lo clonan para crear los suyos), oculto.
    // Cartera, Listado y Enganche quedaron dentro de «Equipo» (equipo.js),
    // como vistas: sus botones también se ocultan.
    // Dic 2026: «Hoy», «Diálogos», «Actividades» y «Asistente» (ahora es el
    // botón «Agente», en todas las pantallas) salen del menú (no se pierde
    // nada: Diálogos sigue en la ficha y en Seguimiento; las tareas, en
    // Seguimiento y en «Lo clave»; Hoy lo cubre Toques).
    ['dashboard', 'cartera', 'listado', 'enganche', 'hoy', 'dialogos', 'pendientes', 'asistente', 'ia'].forEach(v => {
      const b = nav.querySelector(`:scope > .nav-item[data-view="${v}"]`);
      if (b && b.style.display !== 'none') b.style.setProperty('display', 'none', 'important');
    });
    const botones = [...nav.querySelectorAll(':scope > .nav-item[data-view]')];
    const conocidos = new Set(GRUPOS.flatMap(g => g[1]));
    const orden = [];
    GRUPOS.forEach(([titulo, vistas], i) => {
      const deEste = vistas.map(v => botones.find(b => b.dataset.view === v)).filter(Boolean);
      if (i === 2) botones.filter(b => !conocidos.has(b.dataset.view)).forEach(b => deEste.push(b));
      // «Más» se pliega (lo que casi no se usa no ocupa el menú).
      deEste.forEach(b => { if (i === 2) b.dataset.navMas = '1'; else delete b.dataset.navMas; });
      if (!deEste.length) return;
      // Lo que se despliega debajo de un botón (la lista de clientes de
      // Seguimiento) va pegado a su botón.
      const conSub = deEste.flatMap(b => { const sub = nav.querySelector(`:scope > [data-nav-sub="${b.dataset.view}"]`); return sub ? [b, sub] : [b]; });
      orden.push({ titulo, fin: !titulo }, ...conSub);
    });
    // ¿Ya está así? Entonces no se toca (evita bucles con el observador).
    const clave = (n) => n.dataset.view || (n.dataset.navSub ? 'sub:' + n.dataset.navSub : 'g:' + (n.dataset.grupo || ''));
    const actual = [...nav.children].map(clave).join(',');
    const quiero = orden.map(o => (o.dataset ? clave(o) : 'g:' + (o.titulo || 'fin'))).join(',');
    if (actual === quiero) return;
    ordenando = true;
    nav.querySelectorAll(':scope > .em-nav-grupo').forEach(g => g.remove());
    orden.forEach(o => {
      if (o.dataset) { nav.appendChild(o); return; }
      const g = document.createElement('div');
      g.className = 'em-nav-grupo' + (o.fin ? ' em-nav-fin' : '');
      g.dataset.grupo = o.titulo || 'fin';
      g.textContent = o.titulo;
      if (o.titulo === 'Más') {
        g.setAttribute('role', 'button'); g.tabIndex = 0; g.dataset.navMasBoton = '1';
        g.title = 'Mostrar u ocultar';
        const alternar = () => { const cerrado = !nav.classList.contains('nav-mas-cerrado'); nav.classList.toggle('nav-mas-cerrado', cerrado); try { localStorage.setItem('crm:navMas', cerrado ? '0' : '1'); } catch (e) { /* nada */ } };
        g.addEventListener('click', alternar);
        g.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); alternar(); } });
      }
      nav.appendChild(g);
    });
    ordenando = false;
  }
  function nombreMenu(btn) {
    const n = NOMBRE_MENU[btn.dataset.view]; if (!n) return;
    for (const t of btn.childNodes) {
      if (t.nodeType === 3 && t.textContent.trim()) { if (t.textContent.trim() !== n) t.textContent = n; return; }
    }
  }
  function revisarMenu() { document.querySelectorAll('#main-nav .nav-item[data-view]').forEach(b => { iconoNav(b); nombreMenu(b); }); agruparMenu(); }

  // Los botones de las pantallas sin emoji al comienzo (📅 Generar mes →
  // Generar mes): se lee más limpio y se distingue mejor botón de etiqueta.
  function limpiarBotones(raiz) {
    (raiz || document).querySelectorAll('#view .btn, #view .toggle-btn').forEach(b => {
      for (const n of b.childNodes) {
        if (n.nodeType === 3 && n.textContent.trim()) { if (EMOJI_INICIAL.test(n.textContent)) n.textContent = n.textContent.replace(EMOJI_INICIAL, ''); break; }
        if (n.nodeType === 1) break;
      }
    });
  }

  // Tarjetas del inicio: el emoji grande de la esquina por su ícono.
  const KPI = { '👥': 'k_activos', '💰': 'k_cobrado', '⏳': 'k_porcobrar', '⚠️': 'k_riesgo', '⚠': 'k_riesgo' };
  function revisarKpis() {
    document.querySelectorAll('#view span.text-lg').forEach(s => {
      const k = KPI[s.textContent.trim()];
      if (k && !s.dataset.emIco) { s.dataset.emIco = '1'; s.innerHTML = ICONOS[k]; s.classList.add('em-kpi-ico'); }
    });
  }

  function empezar() {
    document.body.classList.add('crm-orden');
    { const nav = document.getElementById('main-nav'); let abierto = false; try { abierto = localStorage.getItem('crm:navMas') === '1'; } catch (e) { /* nada */ } if (nav && !abierto) nav.classList.add('nav-mas-cerrado'); }
    revisarMenu(); revisarKpis(); limpiarBotones();
    const nav = document.getElementById('main-nav');
    if (nav) new MutationObserver(revisarMenu).observe(nav, { childList: true, subtree: true, characterData: true });
    const vista = document.getElementById('view');
    if (vista) new MutationObserver(() => { revisarKpis(); limpiarBotones(); }).observe(vista, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', empezar); else empezar();
})();
