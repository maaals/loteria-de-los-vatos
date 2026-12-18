// ───────────────────────────────────────────────────────────────
//  CONFIGURACIÓN DE "LA LOTERÍA DE LOS VATOS"
// ───────────────────────────────────────────────────────────────
// Para que los 8 veáis los mismos décimos, pega aquí la URL de una
// Firebase Realtime Database (gratis). Pasos en el README.
// Ejemplo: 'https://loteria-vatos-default-rtdb.europe-west1.firebasedatabase.app'
//
// Si lo dejas vacío, la app funciona en "modo local": cada móvil
// solo ve los décimos que se han subido desde ese mismo móvil.
window.VATOS_CONFIG = {
  FIREBASE_URL: 'https://loteria-vatos-default-rtdb.europe-west1.firebasedatabase.app',

  // Datos del sorteo
  FECHA_SORTEO: '2026-12-22T09:00:00+01:00',
  ANIO: 2026,
  MAX_DECIMOS: 10,
};
